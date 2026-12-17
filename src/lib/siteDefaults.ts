// Fallbacks used when Sanity has no value. Shared so the footer, homepage, /kontakt and /llms.txt
// can never show different data.

/** O-09: still to be confirmed by the client. */
export const DEFAULT_TELEFON = "511 307 179";

export const DEFAULT_COMPANY_NAME = "HYDRA ARMS SP. Z O.O.";
export const DEFAULT_ADRES_SIEDZIBY = "ul. Cechowa 44B\n30-614 Kraków";
export const DEFAULT_ADRES_SKLEP = "ul. Gdańska 22\n31-411 Kraków";

/** Page texts shown when Sanity has none — used by the page components and by /llms.txt (HA-3.10). */
export const DEFAULT_HOME_ABOUT_TEXT = "Realizujemy krytyczne projekty z zakresu wytwarzania uzbrojenia oraz technologii dual-use. Łączymy rygorystyczne standardy NATO z precyzją nowoczesnych technologii tworząc innowacje. Prowadzimy również działalność handlową na rynku cywilnym i specjalnym.";
export const DEFAULT_O_NAS_INTRO_TEXT = "Powstaliśmy z połączenia ekspertów zaawansowanej inżynierii i sektora strzelecko-obronnego. Ta synergia pozwala nam wytwarzać uzbrojenie, które odpowiada na realne potrzeby użytkownika.";
export const DEFAULT_USLUGI_INTRO_TEXT = "W HYDRA ARMS proces twórczy zaczyna się od precyzyjnej definicji potrzeb operacyjnych. Nasz zespół inżynierski, wspierany przez praktyków z sektora obronnego, projektuje systemy uzbrojenia i komponenty zorientowane na ekstremalną trwałość i niezawodność.";
export const DEFAULT_WSPOLPRACA_INTRO_TEXT = "Jesteśmy interdyscyplinarnym ośrodkiem inżynieryjnym specjalizującym się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego i służb porządku publicznego.";

/** Contact addresses shown when siteSettings has none (footer, homepage, JSON-LD). */
export const DEFAULT_EMAILS = {
  rd: "research@hydra-arms.com",
  b2g: "gov@hydra-arms.com",
  handel: "sprzedaz@hydra-arms.com",
  biuro: "office@hydra-arms.com",
} as const;

export type SiteEmails = { rd: string; b2g: string; handel: string; biuro: string };

/** The four contact addresses from siteSettings (field names as in the Sanity schema), with fallbacks. */
export function siteEmails(
  s?: { emailRD?: string; emailB2G?: string; emailHandel?: string; emailBiuro?: string } | null,
): SiteEmails {
  return {
    rd: s?.emailRD || DEFAULT_EMAILS.rd,
    b2g: s?.emailB2G || DEFAULT_EMAILS.b2g,
    handel: s?.emailHandel || DEFAULT_EMAILS.handel,
    biuro: s?.emailBiuro || DEFAULT_EMAILS.biuro,
  };
}
