'use client';

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import SearchSuggest from './SearchSuggest';
import { LISTING_RESULTS_ID } from './listingFilters';

/**
 * Shop search in the site header (HA-2.32). Mounted by Nav only on /sklep*.
 * Submitting navigates to /sklep?q=<phrase> — the same parameter the listing
 * reads (HA-2.30); the phrase goes into the URL only, via URLSearchParams.
 * From the `shopnav` width up (same switch as Nav, HA-3.11): an inline field. Below: a magnifier that expands a field under the bar.
 * On /sklep itself the submit is a full page load (decision tj 2026-10-20, A2): the
 * listing reads ?q= only when it mounts, and keying it by q made the toolbar search
 * remount the grid on every keystroke — so no listing files are touched.
 * Both forms carry action="/sklep#wyniki" method="get": a submit before hydration (or
 * without JS) still lands on /sklep?q=<phrase> with the same encoding.
 * HA-2.44: both fields suggest products while typing (SearchSuggest, whole catalogue);
 * "Zobacz wszystkie wyniki" is the same submit → /sklep?q=<phrase>.
 * HA-3.16: the submit lands on the results (#wyniki, the listing toolbar) instead of the top of
 * the page, and on /sklep both fields show the phrase from the URL — they follow it when it
 * changes (chip ×, clear, back). The fields themselves are never inside a Suspense boundary:
 * a boundary would swap the input for a new one while the page loads and lose what a quick
 * customer has already typed. Only the renderless reader of ?q= below sits in one.
 */

/**
 * Where the forms go when the browser submits them itself (Enter before the scripts are ready):
 * a GET form keeps the fragment of its action, so that path lands on the results too.
 */
const RESULTS_ACTION = `/sklep#${LISTING_RESULTS_ID}`;

/** Reports the listing's phrase (?q= on /sklep, '' elsewhere). Renders nothing. */
function UrlPhrase({ onChange }: { onChange: (phrase: string) => void }) {
  const pathname = usePathname();
  const q = useSearchParams().get('q') ?? '';
  const phrase = pathname === '/sklep' ? q : '';
  useEffect(() => { onChange(phrase); }, [phrase, onChange]);
  return null;
}

/**
 * A field that follows the phrase in the URL — unless the customer has typed something else
 * into it in the meantime: their unsent text is never replaced.
 */
function usePhrase(urlPhrase: string) {
  const [value, setValue] = useState(urlPhrase);
  const [seen, setSeen] = useState(urlPhrase);
  if (urlPhrase !== seen) {
    setSeen(urlPhrase);
    if (value === seen) setValue(urlPhrase);
  }
  return [value, setValue] as const;
}

export default function HeaderSearch() {
  const [urlPhrase, setUrlPhrase] = useState('');
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const mobileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) mobileInput.current?.focus();
  }, [open]);

  const [desktopValue, setDesktopValue] = usePhrase(urlPhrase);
  const [mobileValue, setMobileValue] = usePhrase(urlPhrase);

  function go(phrase: string) {
    if (!phrase) return;
    const params = new URLSearchParams({ q: phrase });
    const url = `/sklep?${params.toString()}#${LISTING_RESULTS_ID}`;
    setOpen(false);
    if (pathname === '/sklep') window.location.assign(url);
    else router.push(url);
  }

  // Pre-hydration / no-JS path is the native GET; after hydration SearchSuggest handles Enter.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    go((new FormData(e.currentTarget).get('q') as string | null)?.trim() ?? '');
  }

  const input =
    'w-full bg-transparent border-b border-white/15 focus:border-accent/60 outline-none font-[var(--font-mono)] text-xs tracking-[0.15em] uppercase text-white placeholder:text-text-dim/60 py-1.5 transition-colors duration-300';

  return (
    <>
      {/* useSearchParams needs a Suspense boundary on a statically rendered page */}
      <Suspense fallback={null}>
        <UrlPhrase onChange={setUrlPhrase} />
      </Suspense>

      {/* Desktop field */}
      <form role="search" action={RESULTS_ACTION} method="get" onSubmit={submit} className="hidden shopnav:block w-[200px] xl:w-[240px] min-w-0 ml-auto mr-9" data-testid="header-search">
        <SearchSuggest
          id="header-search-q"
          name="q"
          label="Szukaj w sklepie"
          placeholder="Szukaj w sklepie"
          value={desktopValue}
          onValueChange={setDesktopValue}
          onSubmit={go}
          inputClassName={input}
          listClassName="right-0 w-[400px]"
        />
      </form>

      {/* Mobile toggle — sits beside the burger */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="shopnav:hidden z-[101] ml-auto mr-5 text-accent hover:text-white transition-colors duration-300"
        aria-label={open ? 'Zamknij wyszukiwarkę' : 'Szukaj'}
        aria-expanded={open}
        aria-controls="header-search-mobile"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
        </svg>
      </button>

      {/* Mobile field — full-width row under the bar */}
      <form
        id="header-search-mobile"
        role="search"
        action={RESULTS_ACTION}
        method="get"
        onSubmit={submit}
        className={`shopnav:hidden absolute left-0 right-0 top-full px-[clamp(32px,5vw,64px)] pb-4 bg-bg/95 backdrop-blur-sm border-b border-white/[0.06] transition-all duration-300 ${
          open ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
        data-testid="header-search-mobile"
      >
        <SearchSuggest
          id="header-search-q-mobile"
          name="q"
          label="Szukaj w sklepie"
          placeholder="Szukaj w sklepie"
          value={mobileValue}
          onValueChange={setMobileValue}
          onSubmit={go}
          inputClassName={input}
          inputRef={mobileInput}
          tabIndex={open ? 0 : -1}
          listClassName="left-0 right-0"
        />
      </form>
    </>
  );
}
