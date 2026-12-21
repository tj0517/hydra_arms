/**
 * Visible on every public page while SHOP_MODE=verification (HA-2.08).
 * Server component, no client JS. Pinned to the bottom edge so it never covers the
 * fixed Nav at the top; pointer-events-none so it never blocks a click.
 */
const BOX = 'flex justify-center px-4 pb-2';

function BannerText() {
  return (
    <p className="bg-amber-400 px-4 py-1.5 text-center font-[var(--font-mono)] text-[12px] font-semibold uppercase tracking-[0.18em] text-black shadow-lg">
      Tryb testowy — płatności nie są prawdziwe
    </p>
  )
}

/**
 * Invisible copy of the banner, exactly as tall as the real one however many lines it wraps to.
 * CartTrigger puts it under the floating cart button so the two never overlap (HA-3.11).
 */
export function TestModeBannerSpacer({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`invisible w-full ${BOX} ${className}`}><BannerText /></div>
}

export default function TestModeBanner() {
  return (
    <div
      role="status"
      data-testid="test-mode-banner"
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-[1200] ${BOX}`}
    >
      <BannerText />
    </div>
  )
}
