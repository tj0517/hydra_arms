# Maile konta (Supabase Auth) — przełączenie na nadawcę Hydry

Zadanie: `docs/tasks/HA-3.19.md`. Dotyczy maili **konta**: potwierdzenie rejestracji i reset hasła.
Maile zamówień (HA-2.07/HA-3.12) idą osobno, przez Resend z aplikacji — tu się nie zmieniają.

**Kiedy:** dopiero po weryfikacji domeny nadawcy w Resend (odłożone decyzją tj 2026-12-21).
Wszystkie kroki w panelu Supabase i na żywym sklepie wykonuje tj. Agent nie zmienia ustawień
Auth na prod.

**Dlaczego to pilne przed startem sprzedaży:** do czasu przełączenia projekt wysyła maile konta
domyślnym nadawcą Supabase, który — według dokumentacji Supabase („Send emails with custom SMTP”)
— **dostarcza tylko na adresy członków zespołu organizacji** i limituje liczbę maili na godzinę.
Klient spoza zespołu nie dostanie ani linku aktywacyjnego, ani linku do nowego hasła (ekran mówi
„Wysłaliśmy link…”, mail nie przychodzi). Przełączenie naprawia oba naraz.

Kolejność: 0 odczyt → 1 SMTP → 2 limit maili → 3 szablony → 4 adresy → 5 ustawienia logowania →
6 sprawdzenie neutralności → 7 mail testowy → 8 porządki. Krok 1 **przed** krokiem 5: najpierw
nadawca, który dostarcza do każdego, potem wymaganie potwierdzenia — inaczej klient utknie.

## Zasady

- **Sekrety.** Hasło SMTP to klucz API Resend. Wpisujesz go tylko w polu panelu Supabase — nigdy
  do repo, czatu, raportu ani zrzutu ekranu. Przed wklejeniem zrzutu z SMTP Settings zasłoń pole
  hasła.
- **STOP** w tekście znaczy: wklej wynik (tabelę, zrzut) i poczekaj na odpowiedź, zanim pójdziesz dalej.
- **Wycofanie** każdego kroku jest w sekcji „Wycofanie” na końcu.
- Pliki szablonów bierz z gałęzi `main` po merge'u HA-3.19 (nie z lokalnej kopii sprzed zmian).

## 0. Odczyt stanu (nic nie zmieniaj)

Panel: projekt Hydra → **Authentication**. Spisz do tabeli i wklej:

| Gdzie w panelu | Co odczytać |
|---|---|
| Sign In / Providers → **Email** | czy „Enable Email provider” włączone; **Confirm email** (wł./wył.); „Secure email change”; **Minimum password length**; **Email OTP Expiration** (sekundy) |
| Sign In / Providers → **Phone** | czy provider włączony; **Confirm phone** (wł./wył.) — patrz krok 6 |
| Notifications → Email → **SMTP Settings** | czy „Enable Custom SMTP” włączone; jeśli tak — host, port, nadawca (bez hasła) |
| Notifications → Email → **Templates** | tematy „Confirm signup” i „Reset password” (czy domyślne angielskie) |
| **URL Configuration** | **Site URL**; lista **Redirect URLs** |
| **Rate Limits** | „Rate limit for sending emails” (na godzinę) |

**STOP** — wklej tabelę. Jeśli „Confirm email” jest dziś **wyłączone**, napisz to wyraźnie: wtedy
każdy może dziś założyć konto na cudzy adres, a logowanie przypisuje do konta zamówienia gości
złożone na ten adres (`/api/shop/orders/claim`) — kroki 1 i 5 trzeba zrobić bez zwłoki.

## 1. SMTP Resend

Wartości z dokumentacji Resend „Send emails using Supabase with SMTP” (odczyt 2026-12-21):

1. Resend → Domains: domena nadawcy ma status **Verified**. Resend → API Keys: utwórz klucz
   z uprawnieniem **Sending access**, ograniczony do tej domeny, o nazwie np. `supabase-auth`.
2. Supabase → Authentication → Notifications → Email → **SMTP Settings** → włącz **Enable Custom SMTP**:

   | Pole | Wartość |
   |---|---|
   | Sender email | adres z zweryfikowanej domeny (ten sam co nadawca maili zamówień, `RESEND_FROM_EMAIL` na Vercelu) |
   | Sender name | `Hydra Arms` |
   | Host | `smtp.resend.com` |
   | Port number | `465` |
   | Username | `resend` |
   | Password | klucz API z punktu 1 |

3. **Save**.

## 2. Limit maili

Po włączeniu własnego SMTP Supabase ustawia niski limit (30 maili/h na cały projekt).
Authentication → **Rate Limits** → „Rate limit for sending emails”: ustaw wartość dopasowaną do
ruchu (decyzja tj; przy starcie sprzedaży np. 100/h). Limit dotyczy wszystkich maili konta razem.

## 3. Szablony

Authentication → Notifications → Email → **Templates**. Zmieniasz tylko dwa szablony; pozostałe
(Magic Link, Invite user, Change email, Reauthentication) zostają — sklep ich nie używa.

| Szablon w panelu | Subject (wklej dokładnie) | Treść (Source) — cała zawartość pliku |
|---|---|---|
| **Confirm signup** | `[ HYDRA ARMS ] Potwierdź adres e-mail` | `supabase/templates/confirmation.html` |
| **Reset password** | `[ HYDRA ARMS ] Ustaw nowe hasło` | `supabase/templates/recovery.html` |

- Otwórz plik w GitHubie na `main` → **Raw** → zaznacz wszystko → wklej w pole treści (zakładka
  Source), zastępując całą starą treść. **Save** przy każdym szablonie osobno.
- Szablony same budują przycisk: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}…`.
  Nie zamieniaj tego na `{{ .ConfirmationURL }}` — sklep weryfikuje link u siebie (działa też, gdy
  klient otworzy maila na innym urządzeniu niż to, na którym się rejestrował).
- Stopka z danymi firmy jest wpisana na stałe (te same dane co domyślne w `src/lib/email/company.ts`).
  Jeśli dane firmy w Sanity się zmienią, trzeba poprawić oba pliki i wkleić je ponownie.

## 4. Adresy (URL Configuration)

- **Site URL** = adres produkcyjny sklepu, dokładnie ten, pod którym klient ma wylądować, np.
  `https://<domena sklepu>` (bez ukośnika na końcu). Z niego powstaje przycisk w obu mailach.
  Musi być ten sam co `SITE_URL` w env Vercela.
- **Redirect URLs** — dodaj (jeśli ich nie ma): `https://<domena sklepu>/auth/callback`,
  `https://<domena sklepu>/konto/nowe-haslo` (strona ustawiania nowego hasła). Adresy preview
  Vercela nie są potrzebne.

## 5. Ustawienia logowania

Sign In / Providers → **Email**:

- **Confirm email** → **włączone** (dopiero teraz, po kroku 1).
- **Email OTP Expiration** → `3600` (mail mówi „Link jest jednorazowy i ważny przez godzinę”).
- **Minimum password length** → `8` (formularze sklepu wymagają 8 znaków).

Konta założone wcześniej przy wyłączonym potwierdzeniu są już oznaczone jako potwierdzone —
nic się dla nich nie zmienia.

## 6. Sprawdzenie neutralności (nikt nie pozna, czy adres ma konto)

Decyzja tj 2026-12-21: rejestracja na adres z kontem i reset dla adresu bez konta pokazują to samo
co zwykle. Ekran sklepu to robi zawsze. Ale samo API Auth zdradza istniejący adres (odpowiedź
`user_already_exists`, 422), jeśli włączone jest **automatyczne potwierdzanie telefonu** —
sprawdzone lokalnie 2026-12-21: przy `[auth.sms] enable_confirmations = false` (autopotwierdzanie
telefonu) rejestracja na istniejący adres zwraca 422, przy `true` — neutralną odpowiedź.

1. Sign In / Providers → **Phone**: jeśli provider jest włączony, **Confirm phone** ma być
   **włączone**. Jeśli provider jest wyłączony, a test w punkcie 2 i tak zwraca 422 — **STOP**.
2. Test (Mac, terminal). `ANON` to publiczny klucz anon projektu (Settings → API), `REF` — id
   projektu. Adres: Twoje własne konto w sklepie (już istniejące); hasło generuje polecenie:

   ```bash
   EMAIL='<Twój adres z kontem>'
   PW="$(openssl rand -base64 18)"   # losowe, jednorazowe — przy istniejącym koncie nic nie zmienia
   curl -s -X POST "https://$REF.supabase.co/auth/v1/signup" \
     -H "apikey: $ANON" -H "Content-Type: application/json" \
     -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}" \
     | python3 -c 'import json,sys; d=json.load(sys.stdin); print("error_code:", d.get("error_code") or d.get("code"), "| identities:", len(d.get("identities") or []))'
   ```

   Oczekiwane: `error_code: None | identities: 0`. Wynik `error_code: user_already_exists` → **STOP**.
   Na istniejący adres nie przychodzi przy tym żaden mail.

## 7. Mail testowy (weryfikacja)

Na żywym sklepie, w oknie prywatnym, na adres **spoza zespołu Supabase** (np. prywatna skrzynka),
żeby sprawdzić, że dostarcza własny SMTP, a nie domyślny:

1. `/konto/rejestracja` → załóż konto. Mail przychodzi w ciągu minuty. Sprawdź:
   - **Od:** `Hydra Arms <adres z kroku 1>` (nie `Supabase Auth`),
   - temat `[ HYDRA ARMS ] Potwierdź adres e-mail`,
   - wygląd jak maile zamówień: ciemny panel, zielony przycisk „Aktywuj konto”, stopka z danymi firmy,
   - nie trafił do spamu (jeśli trafił — sprawdź SPF/DKIM domeny w Resend).
2. Kliknij „Aktywuj konto” → jesteś na `/konto`, zalogowany.
3. Wyloguj → `/konto/login` → „Nie pamiętam hasła” → ten sam adres → mail `[ HYDRA ARMS ] Ustaw
   nowe hasło` → przycisk → „Ustaw nowe hasło” → zapisz → `/konto` z „Hasło zostało zmienione”.
4. Kliknij ten sam przycisk z maila drugi raz → strona „Link wygasł lub został już użyty”.
5. Resend → **Emails**: oba maile widoczne jako Delivered.

**STOP** — wklej: zrzuty obu maili (z widocznym nadawcą i tematem), wynik z kroku 6 i status z
Resend. Konto testowe usuń w Supabase → Authentication → Users (sklep nie ma usuwania konta).

## 8. Porządki

- `docs/deferred-tasks.md`: wpis 2026-09-22 HA-1.03 (domyślny SMTP) oznacz jako zamknięty z datą.
- Workflow `project.md`: `test_accounts` — konta lokalne z seeda (linia z raportu HA-3.19).

## Wycofanie

- SMTP: wyłącz „Enable Custom SMTP” → wracają domyślny nadawca i jego ograniczenia (krok 1 cofnięty).
- Szablony: w panelu można przywrócić domyślne treści; własne pliki zostają w repo.
- Confirm email: wyłączenie przywraca rejestrację bez maila — **nie rób tego** bez decyzji tj
  (każdy mógłby założyć konto na cudzy adres; patrz krok 0).
