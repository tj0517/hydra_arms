'use client';

import { usePathname } from 'next/navigation';
import { useCart } from './CartProvider';
import { TestModeBannerSpacer } from './TestModeBanner';

/**
 * Floating cart button — always visible on shop pages, elsewhere only when cart has items.
 * Always bottom-6: the listing's "Filtry · Sortuj" bar moved to the top (HA-2.44).
 * On every shop page it also leaves empty room below the footer, so the last lines of the page
 * can be scrolled clear of this button and of TestModeBanner (HA-3.11 checkout, HA-3.16 all of /sklep).
 * With the test-mode banner on, below `lg` the button sits right above the banner (which may wrap);
 * from `lg` up, and always without the banner, it keeps its usual place.
 * Right edge: 24 px below `lg`, 32 px from `lg` up — on the frame line (.lines-grid), never past it (HA-3.16).
 */
export default function CartTrigger({ testMode = false }: { testMode?: boolean }) {
  const { itemCount, openCart } = useCart();
  const pathname = usePathname();
  const isShop = pathname.startsWith('/sklep');

  if (!isShop && itemCount === 0) return null;

  const button = (
    <button
      onClick={openCart}
      data-testid="cart-trigger"
      className={`group ${
        testMode ? 'pointer-events-auto mr-6 lg:mr-8 mb-2 lg:mb-6' : 'fixed bottom-6 right-6 lg:right-8 z-[500]'
      } flex items-center gap-3 bg-bg border border-accent/50 px-4 py-3 font-[var(--font-mono)] text-xs text-accent tracking-widest hover:bg-accent hover:text-black hover:border-accent transition-all duration-200 shadow-[0_0_20px_rgba(19,255,21,0.08)]`}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M2 2h2l1.5 6h5l1.5-5H4.5"/>
        <circle cx="7" cy="12" r="0.75" fill="currentColor"/>
        <circle cx="10" cy="12" r="0.75" fill="currentColor"/>
      </svg>
      KOSZYK
      <span className="w-5 h-5 bg-accent text-black group-hover:bg-black group-hover:text-accent text-[10px] font-bold flex items-center justify-center rounded-full leading-none transition-colors duration-200">
        {itemCount}
      </span>
    </button>
  );

  return (
    <>
      {isShop && (
        <div aria-hidden data-testid="shop-bottom-room" className={testMode ? 'h-32 lg:h-20' : 'h-20'} />
      )}
      {testMode ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[500] flex flex-col items-end">
          {button}
          <TestModeBannerSpacer className="lg:hidden" />
        </div>
      ) : (
        button
      )}
    </>
  );
}
