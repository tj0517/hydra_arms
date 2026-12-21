import type { Metadata } from "next";
import CornerCTA from "@/components/ui/CornerCTA";

// Polish 404 inside the (main) layout — menu, footer and cart stay (HA-3.18, audit 8).
// Rendered for notFound() from any (main) page and, through the [...notFound] catch-all,
// for every unknown URL.
export const metadata: Metadata = {
  title: "Nie znaleziono strony",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <main className="min-h-[80vh] flex items-center px-[clamp(32px,5vw,64px)] pt-40 pb-24">
      <div className="max-w-[720px]" data-testid="not-found">
        <p className="font-[var(--font-mono)] text-[14px] text-accent tracking-[0.15em] uppercase mb-6">
          [ BŁĄD 404 ]
        </p>
        <h1 className="text-[clamp(32px,5vw,56px)] font-medium text-white leading-[1.1] mb-6">
          Nie znaleziono strony
        </h1>
        <p className="text-[16px] text-text-dim leading-relaxed mb-10">
          Strona, której szukasz, nie istnieje albo została przeniesiona. Sprawdź adres lub przejdź
          dalej poniżej.
        </p>
        <div className="flex flex-wrap gap-6">
          <CornerCTA href="/" label="STRONA GŁÓWNA" linkClassName="text-accent hover:text-white transition-colors" />
          <CornerCTA href="/sklep" label="PRZEJDŹ DO SKLEPU" linkClassName="text-accent hover:text-white transition-colors" />
        </div>
      </div>
    </main>
  );
}
