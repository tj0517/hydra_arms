---
id: HA-3.19
title: Konto klienta — rejestracja, logowanie, reset hasła, zamówienia i maile konta w stylu sklepu
status: done
difficulty: L
model: claude-opus-5-5
model_approved: null
effort: high
branch: feat/ha-3.19-customer-account
due: null
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: false
pipe: C
conflicts_with: [HA-3.17]
pr: 91
---

## Cel
Audyt HA-3.13 nie sprawdził konta klienta (`/konto`), bo nie wolno było założyć konta. Seed nie ma kont testowych (project.md: `test_accounts: []`), a maile rejestracji i resetu hasła idą przez domyślny SMTP Supabase: mają wygląd Supabase i limit kilku na godzinę (deferred 2026-09-22 HA-1.03). Sukces: cała ścieżka konta działa i jest przypięta testami na lokalnej bazie, maile konta mają wygląd sklepu, a przełączenie na własną skrzynkę nadawczą jest gotowe i czeka tylko na domenę w Resend.

## Jak to ma wyglądać
Uzgodnione z tj 2026-12-21. Wygląd: istniejące ekrany konta, podgląd u tj.
- **Rejestracja:** klient zakłada konto, dostaje mail potwierdzający w stylu maili zamówień (HA-3.12), klika link i jest zalogowany.
- **Logowanie i wylogowanie:** błędne hasło daje polski komunikat; po zalogowaniu nagłówek pokazuje konto.
- **Reset hasła:** „Nie pamiętam hasła” → mail w stylu sklepu → ustawienie nowego hasła → logowanie.
- **Moje zamówienia i profil:** lista zamówień z właściwymi statusami (także „czeka na płatność”, oś z HA-3.17), edycja danych profilu.
- **Stany:** wygasły lub zużyty link z maila daje czytelny komunikat i drogę do ponownego wysłania; niezalogowany na `/konto/*` trafia na logowanie i wraca tam, skąd przyszedł.
- **Nadawca maili:** do czasu weryfikacji domeny w Resend maile konta idą dalej z domyślnego nadawcy Supabase (tj 2026-12-21). Przełączenie na nadawcę Hydry to gotowa instrukcja dla tj.

**Czego nie będzie:** logowania przez Google i inne zewnętrzne konta, weryfikacji wieku, usuwania konta przez klienta, zmiany adresu e-mail konta.

**Moje założenia (zatwierdzone razem z planem):** reset hasła ma być dostępny dla klienta. Jeśli dziś go nie ma, agent go dodaje w istniejącym stylu.

## Zakres
- [ ] odczyt stanu bieżącego: każdy krok ścieżki konta na lokalnej bazie (zrzut „przed”), czy istnieje reset hasła, jakie szablony i ustawienia Auth ma `supabase/config.toml`
- [ ] konta testowe w seedzie (bez prawdziwych danych) i wpis w project.md `test_accounts` jako zmiana do zaproponowania tj
- [ ] poprawki usterek znalezionych w ścieżce konta
- [ ] szablony maili Auth (potwierdzenie, reset, magic link, jeśli używany) w stylu HA-3.12, w repo i w lokalnym `config.toml`
- [ ] instrukcja przełączenia SMTP na Resend w `docs/ops/` (kroki dla tj w panelu Supabase, po weryfikacji domeny)
- [ ] testy Playwright ścieżki konta na lokalnym stacku (maile przez lokalny Inbucket/Mailpit)

## Gotowe, gdy
- **Ścieżka konta:** testy: rejestracja → link z maila → zalogowany; błędne hasło → polski komunikat; reset hasła → nowe hasło działa; niezalogowany na `/konto/zamowienia` → logowanie → powrót — **jak sprawdzić:** nazwy testów + wynik na torze
- **Stany linków:** test: wygasły lub zużyty link → komunikat i ponowne wysłanie — **jak sprawdzić:** test + zrzut; red proof, jeśli dziś daje błąd albo pustą stronę
- **Zamówienia i profil:** test: konto testowe widzi tylko swoje zamówienia (zamówienie innego konta → brak danych, API 401/404) i zapisuje zmianę profilu — **jak sprawdzić:** test + wynik; red proof dla cudzego zamówienia
- **Maile:** szablony wyrenderowane lokalnie (zrzuty z Inbucket/Mailpit) w stylu maili zamówień — **jak sprawdzić:** zrzuty w `.playwright-mcp/` + podgląd u tj
- **Przełączenie:** `docs/ops/` zawiera instrukcję SMTP i wklejania szablonów do panelu Supabase, z krokiem weryfikacji (mail testowy) — **jak sprawdzić:** ścieżka pliku; tj czyta
- **Całość:** CI zielone, podgląd u tj — **jak sprawdzić:** link CI, „widziałem” tj

## Poza zakresem
- weryfikacja domeny w Resend i włączenie SMTP na prod → odłożone (tj 2026-12-21)
- oś statusu „czeka na płatność” → HA-3.17 (tu tylko sprawdzenie, że lista ją pokazuje po HA-3.17)
- mObywatel i weryfikacja wieku → deferred O-12

## Bramki STOP
- zmiana ustawień Auth, szablonów lub SMTP na prod → robi tj według instrukcji z `docs/ops/`
- nowa migracja (np. polityki RLS dla profilu): SQL na prod dla tj, „prod migration first, merge after”
- STOP, podgląd: ekrany konta i maile na działającym serwerze u tj

## Kontekst
- `src/app/(main)/konto/`, `src/app/auth/callback/route.ts`, `src/lib/apiAuth.ts`, `src/middleware.ts`
- `supabase/config.toml`, `supabase/seed.sql`
- maile zamówień z HA-3.12 (`docs/tasks/HA-3.12.md`, gałąź `feat/ha-3.12-readable-emails`) — wzorzec wyglądu
- `docs/deferred-tasks.md` — wpis 2026-09-22 HA-1.03 (SMTP Supabase)

## Decyzje techniczne
- 2026-12-21 · pipeline C, równolegle z A i B · blokada z HA-3.17 (oba zmieniają strony `/konto/zamowienia`); które skończy drugie, robi rebase na pierwsze
- 2026-12-21 · lokalna skrzynka: `mailpit` wyjęty z wykluczeń `db:start` (i w CI: obraz w cache, fallback docker.io `axllent/mailpit`) · jeden kontener (~43 MB obrazu), mieści się w Macu 8 GB; testy czytają maile przez API Mailpit (port API + 3) · odrzucone: osobny profil startu tylko dla testów konta (dwie ścieżki startu do utrzymania)
- 2026-12-21 · linki w mailach: własne szablony prowadzą do `/auth/callback?token_hash=…&type=…` (weryfikacja `verifyOtp` w sklepie), callback dalej przyjmuje też `code` · działa na innym urządzeniu niż rejestracja (bez ciasteczka PKCE) i daje przewidywalny błąd dla zużytego/zmienionego linku · odrzucone: `{{ .ConfirmationURL }}` (błąd wraca we fragmencie URL, PKCE wymaga tej samej przeglądarki)
- 2026-12-21 · `next` tylko z listy: `/konto` i `/konto/…` z liter, cyfr, `-`, `_` (`src/lib/auth/safeNext.ts`), wspólne dla middleware, callbacku i logowania · odrzucone: dowolna ścieżka od `/` (`@host`, `/\host`, `..` wychodzą poza sklep)
- 2026-12-21 · komunikaty Auth po polsku przez jedną mapę kodów (`src/lib/auth/authMessages.ts`); ekrany nigdy nie pokazują `error.message` · przy resecie i „wyślij ponownie” osobny komunikat ma tylko rate limit (dotyczy IP/projektu, nie konta)
- 2026-12-21 · `user_already_exists` przy rejestracji = ten sam ekran co sukces; lokalnie `[auth.sms] enable_confirmations = true`, bo `false` (autopotwierdzanie telefonu) sprawia, że Auth zdradza istniejący adres kodem 422 (sprawdzone na torze C: 422 → po zmianie neutralna odpowiedź, 0 identities) · krok 6 instrukcji ops dla prod
- 2026-12-21 · strona zamówienia: własność sprawdzana w kodzie (`.eq('user_id', user.id)`, też dla zamówienia siostrzanego) obok RLS; `GET /api/shop/orders/{id}`: zalogowany nie-właściciel dostaje 404 zamiast 403 (nie potwierdza, że id istnieje) — tylko w tej trasie; `getOrderAccess` i trasa P24 bez zmian
- 2026-12-21 · profil: zapis imienia/nazwiska akcją serwera z walidacją (≤ 60 znaków, bez znaków sterujących i `<>`) zamiast `updateUser` z przeglądarki · odrzucone: sama walidacja w formularzu
- 2026-12-21 · jedna mapa statusów `src/lib/shop/orderStatus.ts` dla `/konto`, listy i szczegółów (pulpit `/konto` pokazywał surowe `pending_payment`); wszędzie „Czeka na płatność” (szczegóły miały „Oczekuje na płatność”)
- 2026-12-21 · konta testowe w seedzie wstawiane do `auth.users` + `auth.identities` (kolumny tokenów jako '' — Auth nie czyta NULL); zamówienia `is_test = TRUE`, opłacone z `baselinker_order_id`, żeby nie rezerwowały stanu (listing) i nie szły do synchronizacji z BL
- 2026-12-21 · stopka w szablonach maili wpisana na stałe (dane domyślne z `company.ts`), bo szablon w panelu Supabase nie czyta Sanity
- 2026-12-21 · testy: link z maila przenoszony na serwer testowy (ścieżka i zapytanie bez zmian), bo `site_url` w configu (CI :3000) ≠ port testów (:3001); osobny test sprawdza, że szablon buduje link z `{{ .SiteURL }}`
- 2026-12-21 · `supabase/.temp/cli-latest` na torze C: `skip-worktree` w indeksie worktree (obejście z wpisu deferred HA-3.15), żeby `wf-pipe take` przeszedł

## Notatki z realizacji
- 2026-12-21 tj: maile konta przygotowane teraz, przełączenie na nadawcę Hydry po weryfikacji domeny w Resend
- 2026-12-21 tj (AskUserQuestion): przed weryfikacją Resend reset hasła idzie na prod od razu po merge'u (do przełączenia SMTP klient spoza zespołu nie dostanie maila — domyślny nadawca Supabase dostarcza tylko do adresów zespołu); przełączenie naprawia rejestrację i reset jednocześnie
- 2026-12-21 tj: treść maili jak w propozycji — POTWIERDZENIE: temat „[ HYDRA ARMS ] Potwierdź adres e-mail”, tag „> AKTYWACJA KONTA”, nagłówek „Potwierdź adres e-mail”, tekst „Kliknij przycisk, aby aktywować konto w sklepie Hydra Arms. Link jest jednorazowy i ważny przez godzinę.”, przycisk „Aktywuj konto”, dopisek „Jeśli to nie Ty zakładasz konto, zignoruj tę wiadomość.”; RESET: temat „[ HYDRA ARMS ] Ustaw nowe hasło”, tag „> RESET HASŁA”, nagłówek „Ustaw nowe hasło”, tekst „Otrzymaliśmy prośbę o nowe hasło do konta w sklepie Hydra Arms. Link jest jednorazowy i ważny przez godzinę.”, przycisk „Ustaw nowe hasło”, dopisek „Jeśli to nie Ty, zignoruj tę wiadomość — hasło się nie zmieni.”
- 2026-12-21 tj: ekran po rejestracji bez zmian („Wysłaliśmy link aktywacyjny na adres X”), także dla adresu z istniejącym kontem; reset: „Wysłaliśmy link do ustawienia nowego hasła na adres X” dla każdego adresu
- 2026-12-21 tj: po ustawieniu nowego hasła klient zostaje zalogowany i trafia na `/konto` z komunikatem „Hasło zostało zmienione”
- 2026-12-21 tj: odebrane (PR #91) — 26 testów konta na torze C i w CI, red proofy: cudze zamówienie (API i strona), open redirect, zużyty/podrobiony link; podgląd obejrzany bez uwag; merge przed przełączeniem SMTP — do czasu Resend maile konta docierają tylko do zespołu (decyzja tj)
