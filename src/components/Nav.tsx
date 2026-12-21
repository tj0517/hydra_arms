"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import HeaderSearch from "@/components/shop/HeaderSearch";

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*!?";

const FLAT_LINKS = [
  { href: "/uslugi", label: "Usługi" },
  { href: "/o-nas", label: "O nas" },
  { href: "/wspolpraca", label: "Współpraca" },
  { href: "/kontakt", label: "Kontakt" },
];

function useScramble(text: string) {
  const [display, setDisplay] = useState(text);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const scramble = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    let iteration = 0;
    intervalRef.current = setInterval(() => {
      setDisplay(
        text
          .split("")
          .map((char, i) => {
            if (char === " ") return char;
            if (i < iteration) return text[i];
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join("")
      );
      iteration += 1;
      if (iteration >= text.length) {
        clearInterval(intervalRef.current!);
        setDisplay(text);
      }
    }, 75);
  }, [text]);

  const reset = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setDisplay(text);
  }, [text]);

  return { display, scramble, reset };
}

function ScrambleNavLink({ href, label, active }: { href: string; label: string; active: boolean }) {
  const { display, scramble, reset } = useScramble(label);
  return (
    <li>
      <Link
        href={href}
        className={`draw-line-hover font-[var(--font-mono)] text-xs uppercase tracking-[0.15em] relative transition-colors duration-300 ${
          active ? "text-accent" : "text-text-dim hover:text-white"
        }`}
        onMouseEnter={scramble}
        onMouseLeave={reset}
      >
        {display}
      </Link>
    </li>
  );
}

function ScrambleButton({ href, label }: { href: string; label: string }) {
  const { display, scramble, reset } = useScramble(label);
  return (
    <Link
      href={href}
      className="draw-line-hover font-[var(--font-mono)] text-xs uppercase tracking-[0.15em] transition-colors duration-300 hover:text-white"
      onMouseEnter={scramble}
      onMouseLeave={reset}
    >
      <span className="text-text-dim">[</span> <span className="text-accent">{display}</span> <span className="text-text-dim">]</span>
    </Link>
  );
}

export default function Nav({ navLinks, logo }: { navLinks?: { href: string; label: string }[]; logo?: string } = {}) {
  const links = navLinks?.length ? navLinks : FLAT_LINKS;
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const isShop = pathname.startsWith('/sklep');
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => setLoggedIn(!!session?.user));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setLoggedIn(!!s?.user));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    // Read the position once on mount too: a visitor who scrolled before the scripts loaded
    // otherwise kept the tall header (covering "Filtry · Sortuj") until the next scroll (HA-3.18).
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing, fixed in HA-1.10
    setMenuOpen(false);
  }, [pathname]);

  return (
    <>
      <nav
        className={`fixed top-0 left-0 right-0 z-[1000] transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          scrolled
            ? "py-4 bg-bg/95 backdrop-blur-sm border-b border-white/[0.06]"
            : "py-6 bg-gradient-to-b from-bg/70 to-transparent"
        }`}
      >
        <div className="px-[clamp(32px,5vw,64px)] flex justify-between items-center">
          <Link href="/" className={`z-[101] hover:opacity-80 transition-opacity duration-300 ${isShop ? "shrink-0" : ""}`}>
            <Image
              src={logo ?? "/logo-footer.png"}
              alt="Hydra Arms"
              width={200}
              height={67}
              className="h-11 w-auto object-contain brightness-0 invert"
              priority
              draggable={false}
            />
          </Link>

          {/* Shop search — only on /sklep* (HA-2.32) */}
          {isShop && <HeaderSearch />}

          {/* Desktop links */}
          <ul className={`hidden list-none items-center ${isShop ? "shopnav:flex gap-9 shrink-0 whitespace-nowrap" : "lg:flex gap-5 lg:gap-9"}`}>
            {links.map((item) => (
              <ScrambleNavLink key={item.href} href={item.href} label={item.label} active={pathname === item.href} />
            ))}
            <li><ScrambleButton href="/sklep" label="Sklep" /></li>
            {isShop && (
              loggedIn ? (
                <li>
                  <Link
                    href="/konto"
                    className="font-[var(--font-mono)] text-xs uppercase tracking-[0.15em] text-text-dim hover:text-white transition-colors duration-300"
                  >
                    <span className="text-text-dim">[</span>{' '}
                    <span className="text-accent">Konto</span>{' '}
                    <span className="text-text-dim">]</span>
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link
                      href="/konto/login"
                      className="font-[var(--font-mono)] text-xs uppercase tracking-[0.15em] text-text-dim hover:text-white transition-colors duration-300"
                    >
                      <span className="text-text-dim">[</span>{' '}
                      <span className="text-accent">Zaloguj</span>{' '}
                      <span className="text-text-dim">]</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/konto/rejestracja"
                      className="font-[var(--font-mono)] text-xs uppercase tracking-[0.15em] text-text-dim hover:text-white transition-colors duration-300"
                    >
                      <span className="text-text-dim">[</span>{' '}
                      <span className="text-accent">Zarejestruj</span>{' '}
                      <span className="text-text-dim">]</span>
                    </Link>
                  </li>
                </>
              )
            )}
          </ul>

          {/* Mobile burger */}
          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            className={`flex flex-col gap-1.5 z-[101] ${isShop ? "shopnav:hidden" : "lg:hidden"}`}
            aria-label={menuOpen ? "Zamknij menu" : "Otwórz menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            <span
              className={`w-6 h-px bg-accent transition-all duration-300 ${
                menuOpen ? "rotate-45 translate-y-[3.5px]" : ""
              }`}
            />
            <span
              className={`w-6 h-px bg-accent transition-all duration-300 ${
                menuOpen ? "-rotate-45 -translate-y-[3.5px]" : ""
              }`}
            />
          </button>
        </div>
      </nav>

      {/* Mobile menu — inert while closed, so its links take no focus (HA-3.18) */}
      <div
        id="mobile-menu"
        inert={!menuOpen}
        className={`fixed inset-0 bg-bg z-[999] flex flex-col items-center justify-center gap-8 transition-all duration-500 ${isShop ? "shopnav:hidden" : "lg:hidden"} ${
          menuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <Image
          src={logo ?? "/logo-footer.png"}
          alt="Hydra Arms"
          width={200}
          height={67}
          className="h-12 w-auto object-contain brightness-0 invert mb-4"
          draggable={false}
        />
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`font-[var(--font-mono)] text-2xl uppercase tracking-[0.2em] transition-colors duration-300 ${
              pathname === link.href ? "text-accent" : "text-text-dim hover:text-white"
            }`}
          >
            {link.label}
          </Link>
        ))}
        <Link
          href="/sklep"
          className="font-[var(--font-mono)] text-2xl uppercase tracking-[0.2em] transition-colors duration-300 text-text-dim hover:text-white"
        >
          <span className="text-text-dim">[</span> <span className="text-accent">Sklep</span> <span className="text-text-dim">]</span>
        </Link>
        {isShop && (
          loggedIn ? (
            <Link
              href="/konto"
              className="font-[var(--font-mono)] text-2xl uppercase tracking-[0.2em] transition-colors duration-300 text-text-dim hover:text-white"
            >
              <span className="text-text-dim">[</span> <span className="text-accent">Konto</span> <span className="text-text-dim">]</span>
            </Link>
          ) : (
            <>
              <Link
                href="/konto/login"
                className="font-[var(--font-mono)] text-2xl uppercase tracking-[0.2em] transition-colors duration-300 text-text-dim hover:text-white"
              >
                <span className="text-text-dim">[</span> <span className="text-accent">Zaloguj</span> <span className="text-text-dim">]</span>
              </Link>
              <Link
                href="/konto/rejestracja"
                className="font-[var(--font-mono)] text-2xl uppercase tracking-[0.2em] transition-colors duration-300 text-text-dim hover:text-white"
              >
                <span className="text-text-dim">[</span> <span className="text-accent">Zarejestruj</span> <span className="text-text-dim">]</span>
              </Link>
            </>
          )
        )}
      </div>
    </>
  );
}
