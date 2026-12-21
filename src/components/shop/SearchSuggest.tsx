'use client';

/**
 * Search field with product suggestions (HA-2.44) — the header search and the field above
 * the product list both use it.
 *
 * From 2 characters, ~200 ms after the last keystroke, asks /api/shop/suggest (optionally
 * scoped by listing parameters) and shows up to 6 products: thumbnail, name, price.
 * Keyboard: ↓/↑ move through the products and "Zobacz wszystkie wyniki", Enter opens the
 * highlighted product (or submits the phrase when none is), Esc closes the list.
 * Typing never changes the product grid — only a submit does (decision tj 2026-12-01).
 * HA-3.16: text typed before the page scripts were ready is in the field but not in React
 * state — the component takes it over when it mounts, and Enter always sends what the field
 * shows. Without that, Enter after a quick start did nothing.
 */
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { ImageOff } from 'lucide-react';
import type { SuggestResponse } from '@/lib/shop/suggest';

const DEBOUNCE_MS = 200;
const MIN_CHARS = 2;
const MAX_CHARS = 100;

const formatPrice = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

interface Result extends SuggestResponse {
  key: string;
}

/** Debounced fetch of suggestions for `phrase` within `scope`. A result is shown only for its own key. */
function useSuggestions(phrase: string, scope: string, enabled: boolean) {
  const key = `${phrase}\u0000${scope}`;
  const [result, setResult] = useState<Result | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const active = enabled && phrase.length >= MIN_CHARS && phrase.length <= MAX_CHARS;

  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      const params = new URLSearchParams(scope);
      params.set('q', phrase);
      try {
        const res = await fetch(`/api/shop/suggest?${params.toString()}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as SuggestResponse;
        setResult({ key, total: body.total, items: body.items });
      } catch {
        if (!ctrl.signal.aborted) setFailedKey(key);
      }
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [active, key, phrase, scope]);

  if (!active) return { state: 'idle' as const };
  if (result?.key === key) return { state: 'ready' as const, total: result.total, items: result.items };
  if (failedKey === key) return { state: 'error' as const };
  return { state: 'loading' as const };
}

export interface SearchSuggestProps {
  /** id of the <input>, also the base of the list ids. */
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Enter with no product highlighted, or "Zobacz wszystkie wyniki". Gets the trimmed phrase. */
  onSubmit: (phrase: string) => void;
  /** Listing parameters (no q, no page) that scope the suggestions, as a query string. */
  scope?: string;
  placeholder?: string;
  name?: string;
  inputClassName: string;
  /** Position/size of the dropdown (it is absolutely positioned under the wrapper). */
  listClassName?: string;
  wrapperClassName?: string;
  inputRef?: Ref<HTMLInputElement>;
  tabIndex?: number;
  testId?: string;
  /** Icons/buttons rendered inside the wrapper, next to the input. */
  children?: ReactNode;
}

export default function SearchSuggest({
  id,
  label,
  value,
  onValueChange,
  onSubmit,
  scope = '',
  placeholder,
  name,
  inputClassName,
  listClassName = 'left-0 right-0',
  wrapperClassName = 'relative',
  inputRef,
  tabIndex,
  testId,
  children,
}: SearchSuggestProps) {
  const router = useRouter();
  const listId = `${id}-suggestions`;
  const optionId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapper = useRef<HTMLDivElement>(null);

  // The field and the state can only differ right after hydration, when the customer typed
  // before the scripts ran (React leaves such text in place): hand it to the owner of `value`.
  useEffect(() => {
    const typed = wrapper.current?.querySelector('input')?.value;
    if (typed !== undefined && typed !== value) onValueChange(typed);
  }, [value, onValueChange]);

  const phrase = value.trim();
  const suggestions = useSuggestions(phrase, scope, open);
  const items = suggestions.state === 'ready' ? suggestions.items : [];
  const showList = open && suggestions.state !== 'idle';
  // Options: the products, then "Zobacz wszystkie wyniki" (when there is anything to see).
  const seeAllIndex = items.length;
  const optionCount = suggestions.state === 'ready' && items.length > 0 ? items.length + 1 : 0;
  const activeIndex = active < optionCount ? active : -1;

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function submit(typed = phrase) {
    close();
    onSubmit(typed);
  }

  function openProduct(productId: number) {
    close();
    router.push(`/sklep/${productId}`);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (optionCount > 0) setActive(a => (a + 1 >= optionCount ? 0 : a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (optionCount > 0) setActive(a => (a <= 0 ? optionCount - 1 : a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && activeIndex < items.length) openProduct(items[activeIndex].id);
      else submit(e.currentTarget.value.trim());
    } else if (e.key === 'Escape') {
      if (showList) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }
  }

  return (
    <div
      ref={wrapper}
      className={wrapperClassName}
      onBlur={e => {
        if (!wrapper.current?.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && activeIndex >= 0 ? `${optionId}-${activeIndex}` : undefined}
        autoComplete="off"
        maxLength={200}
        placeholder={placeholder}
        value={value}
        tabIndex={tabIndex}
        data-testid={testId}
        onChange={e => { onValueChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={inputClassName}
      />
      {children}

      {showList && (
        <div
          id={listId}
          role="listbox"
          aria-label="Podpowiedzi"
          data-testid="search-suggestions"
          // Keep focus in the input while clicking inside the list.
          onMouseDown={e => e.preventDefault()}
          className={`absolute top-full mt-2 z-[900] border border-white/20 bg-bg-card shadow-2xl text-left normal-case tracking-normal ${listClassName}`}
        >
          {suggestions.state === 'loading' && (
            <p className="px-4 py-3 text-[13px] text-text-dim" role="status">Szukam…</p>
          )}
          {suggestions.state === 'error' && (
            <p className="px-4 py-3 text-[13px] text-text-dim" role="status">Podpowiedzi są chwilowo niedostępne — naciśnij Enter, aby wyszukać.</p>
          )}
          {suggestions.state === 'ready' && items.length === 0 && (
            <p className="px-4 py-3 text-[13px] text-text-dim" role="status" data-testid="suggestions-empty">
              Brak wyników dla „{phrase}”
            </p>
          )}
          {items.map((item, i) => (
            <Link
              key={item.id}
              id={`${optionId}-${i}`}
              role="option"
              aria-selected={i === activeIndex}
              href={`/sklep/${item.id}`}
              tabIndex={-1}
              onClick={close}
              onMouseEnter={() => setActive(i)}
              data-testid="suggestion-item"
              className={`flex items-center gap-3 px-3 py-2 border-b border-white/[0.06] transition-colors ${
                i === activeIndex ? 'bg-white/[0.07]' : ''
              }`}
            >
              <span className={`relative w-11 h-11 flex-shrink-0 overflow-hidden ${item.thumbnail ? 'bg-[#F3F3F1]' : 'bg-[#161616]'}`}>
                {item.thumbnail ? (
                  <Image src={item.thumbnail} alt="" fill sizes="44px" className="object-contain p-1" data-testid="suggestion-thumb" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-white/25" data-testid="suggestion-thumb">
                    <ImageOff size={16} strokeWidth={1.25} aria-hidden="true" />
                  </span>
                )}
              </span>
              <span className="flex-1 min-w-0 text-[13px] leading-snug text-text line-clamp-2" data-testid="suggestion-name">
                {item.name}
              </span>
              <span className="flex-shrink-0 text-[13px] text-text tabular-nums whitespace-nowrap" data-testid="suggestion-price">
                {item.price !== null ? `${formatPrice(item.price)} PLN` : '—'}
              </span>
            </Link>
          ))}
          {optionCount > 0 && (
            <button
              type="button"
              id={`${optionId}-${seeAllIndex}`}
              role="option"
              aria-selected={activeIndex === seeAllIndex}
              tabIndex={-1}
              onClick={() => submit()}
              onMouseEnter={() => setActive(seeAllIndex)}
              data-testid="suggestions-see-all"
              className={`w-full flex items-center justify-between px-4 py-3 text-[13px] text-accent transition-colors ${
                activeIndex === seeAllIndex ? 'bg-white/[0.07]' : ''
              }`}
            >
              <span>Zobacz wszystkie wyniki</span>
              {suggestions.state === 'ready' && (
                <span className="font-mono text-[12px] text-text-dim tabular-nums">{suggestions.total}</span>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
