---
id: HA-3.19
title: Konto klienta — rejestracja, logowanie, reset hasła, zamówienia i maile konta w stylu sklepu
status: in_progress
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
pr: null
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

## Notatki z realizacji
- 2026-12-21 tj: maile konta przygotowane teraz, przełączenie na nadawcę Hydry po weryfikacji domeny w Resend
