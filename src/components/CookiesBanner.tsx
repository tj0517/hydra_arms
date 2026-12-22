"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";

type CookiePrefs = {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
};

const STORAGE_KEY = "hydra_cookie_consent";
const OPEN_EVENT = "hydra:cookie-settings";

/** Opens the window again on the current page (footer button "Ustawienia cookies", HA-3.20). */
export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** The visitor's saved choice; anything missing or unreadable counts as "off". */
function savedPrefs(): CookiePrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return { necessary: true, analytics: saved?.analytics === true, marketing: saved?.marketing === true };
  } catch {
    return { necessary: true, analytics: false, marketing: false };
  }
}

function hasConsent(): boolean {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

export default function CookiesBanner() {
  // Don't render on the server — keeps the hero poster as the LCP element
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // Delay banner so the hero poster is measured as LCP first (poster paints ~50ms
    // after CSS loads; banner should appear well after that, not race for LCP).
    // Consent is read here, not only from the <html data-cookies-ok> attribute the inline script
    // sets before paint: a client re-render after a hydration error (React #418 on /o-nas) drops
    // that attribute, and the banner came back on every full load despite consent (HA-3.18).
    if (hasConsent()) return;
    const t = setTimeout(() => setMounted(true), 800);
    return () => clearTimeout(t);
  }, []);

  const [prefs, setPrefs] = useState<CookiePrefs>({
    necessary: true,
    analytics: false,
    marketing: false,
  });

  const windowRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const open = () => {
      openerRef.current = document.activeElement as HTMLElement | null;
      setPrefs(savedPrefs());
      // globals.css hides the window while this attribute is set; saving sets it again
      document.documentElement.removeAttribute("data-cookies-ok");
      setMounted(true);
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);
  useEffect(() => {
    // Reopened from the footer: the keyboard continues in the window, and goes back to the footer after
    if (mounted && openerRef.current) windowRef.current?.focus({ preventScroll: true });
  }, [mounted]);

  const save = (p: CookiePrefs) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    } catch {}
    document.documentElement.setAttribute("data-cookies-ok", "1");
    setMounted(false);
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  };

  const acceptAll = () => save({ necessary: true, analytics: true, marketing: true });
  const saveSelected = () => save(prefs);
  const rejectAll = () => save({ necessary: true, analytics: false, marketing: false });

  const toggleRow = (key: keyof CookiePrefs) => {
    if (key === "necessary") return;
    setPrefs((p) => ({ ...p, [key]: !p[key] }));
  };

  const categories: { key: keyof CookiePrefs; label: string; desc: string; required?: boolean }[] = [
    {
      key: "necessary",
      label: "NIEZBĘDNE",
      desc: "Sesja, bezpieczeństwo, preferencje. Wymagane do działania serwisu.",
      required: true,
    },
    {
      key: "analytics",
      label: "ANALITYCZNE",
      desc: "Pomiar ruchu i zachowania użytkowników (Google Analytics / Plausible).",
    },
    {
      key: "marketing",
      label: "MARKETINGOWE",
      desc: "Reklamy dostosowane do profilu. Dane mogą być udostępniane partnerom.",
    },
  ];

  if (!mounted) return null;

  return (
    /* Backdrop */
    // Scrolls when the window is taller than the screen; m-auto centres it otherwise and never cuts its top
    <div data-lenis-prevent className="cookies-banner fixed inset-0 z-[9999] flex overflow-y-auto overscroll-contain px-4">
      {/* dim overlay */}
      <div className="fixed inset-0 bg-black/[0.55]" />

      {/* Terminal window */}
      <div ref={windowRef} tabIndex={-1} className="relative m-auto w-full max-w-[640px] outline-none border border-accent/20 bg-[#060806] shadow-[0_0_80px_color-mix(in_srgb,var(--color-accent)_4%,transparent)] overflow-hidden">

        {/* Scanlines */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.03] z-[1]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 2px, color-mix(in srgb, var(--color-accent) 15%, transparent) 2px, color-mix(in srgb, var(--color-accent) 15%, transparent) 4px)",
          }}
        />
        {/* CRT inner glow */}
        <div
          className="absolute inset-0 pointer-events-none z-[1]"
          style={{ boxShadow: "inset 0 0 100px color-mix(in srgb, var(--color-accent) 3%, transparent)" }}
        />

        {/* Title bar */}
        <div className="relative z-[2] flex items-center gap-3 px-5 py-2.5 border-b border-accent/15 bg-accent/[0.04]">
          <div className="flex gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-accent/40" />
            <span className="w-2.5 h-2.5 rounded-full bg-accent/20" />
            <span className="w-2.5 h-2.5 rounded-full bg-accent/20" />
          </div>
          <span className="font-mono text-[12px] text-accent/50 tracking-[0.15em] uppercase">
            hydra-arms@terminal:~/cookies — POLITYKA PLIKÓW COOKIE
          </span>
        </div>

        {/* Body */}
        <div className="relative z-[2] p-6 space-y-5">

          {/* Boot lines */}
          <div className="font-mono text-[12px] text-accent/40 leading-[1.8] space-y-0">
            <div>HYDRA ARMS — ZARZĄDZANIE PRYWATNOŚCIĄ v1.0</div>
            <div>Ładowanie modułu cookies... <span className="text-accent/70">OK</span></div>
            <div>Protokół RODO/DSGVO aktywny. <span className="text-accent/70">EU-COMPLIANT</span></div>
          </div>

          <div className="border-t border-accent/10" />

          {/* Intro text */}
          <p className="font-mono text-[12px] text-accent/60 leading-[1.8] text-justify">
            Używamy plików cookie, by zapewnić prawidłowe działanie serwisu oraz — za Twoją zgodą — analizować ruch i wyświetlać spersonalizowane treści. Szczegóły w{" "}
            <Link href="/polityka-cookies" className="text-accent hover:text-white transition-colors">
              Polityce Cookies
            </Link>
            {" "}i{" "}
            <Link href="/polityka-prywatnosci" className="text-accent hover:text-white transition-colors">
              Polityce Prywatności
            </Link>
            .
          </p>

          {/* Category toggles */}
          <div className="space-y-3">
            {categories.map(({ key, label, desc, required }) => (
              <div key={key} className="flex items-start gap-3">
                {/* Toggle */}
                <button
                  type="button"
                  onClick={() => toggleRow(key)}
                  disabled={required}
                  aria-label={`Przełącz ${label}`}
                  className="mt-0.5 shrink-0 w-8 h-4 relative"
                >
                  <span
                    className={`absolute inset-0 border transition-colors duration-200 ${
                      prefs[key] ? "border-accent bg-accent/10" : "border-accent/25 bg-transparent"
                    } ${required ? "opacity-50" : ""}`}
                  />
                  <span
                    className={`absolute top-[3px] w-[10px] h-[10px] bg-accent transition-all duration-200 ${
                      prefs[key] ? "left-[18px]" : "left-[3px]"
                    } ${required ? "opacity-50" : ""}`}
                  />
                </button>

                <div>
                  <div className="font-mono text-[12px] text-accent tracking-[0.1em]">
                    {label}
                    {required && (
                      <span className="text-accent/30 ml-2">[WYMAGANE]</span>
                    )}
                  </div>
                  <div className="font-mono text-[12px] text-accent/40 leading-[1.6] mt-0.5">
                    {desc}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-accent/10" />

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Accept all — primary */}
            <div className="relative px-6 py-2 inline-flex items-center">
              <span className="absolute top-0 left-0 w-3 h-3 border-t border-l border-accent/50" />
              <span className="absolute top-0 right-0 w-3 h-3 border-t border-r border-accent/50" />
              <span className="absolute bottom-0 left-0 w-3 h-3 border-b border-l border-accent/50" />
              <span className="absolute bottom-0 right-0 w-3 h-3 border-b border-r border-accent/50" />
              <button
                onClick={acceptAll}
                className="font-mono text-[12px] tracking-[1px] text-accent hover:text-white transition-colors duration-200"
              >
                AKCEPTUJ WSZYSTKIE
              </button>
            </div>

            {/* Save selection */}
            <button
              onClick={saveSelected}
              className="font-mono text-[12px] tracking-[1px] text-accent/60 hover:text-accent border border-accent/20 px-5 py-2 transition-colors duration-200"
            >
              ZAPISZ WYBÓR
            </button>

            {/* Reject optional */}
            <button
              onClick={rejectAll}
              className="font-mono text-[12px] tracking-[1px] text-accent/35 hover:text-accent/60 transition-colors duration-200 ml-auto"
            >
              TYLKO NIEZBĘDNE
            </button>
          </div>

          {/* Footer note */}
          <div className="font-mono text-[12px] text-accent/20 leading-[1.6]">
            $ Możesz zmienić preferencje w każdej chwili w ustawieniach strony.
          </div>
        </div>
      </div>
    </div>
  );
}
