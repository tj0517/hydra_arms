import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { ORDER_STATUS_COLORS, orderStatusLabel } from '@/lib/shop/orderStatus'
import PayOrderButton from '@/components/shop/PayOrderButton'
import { getSiblingSessionId } from '@/lib/shop/orderSession'

const fmt = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)



const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/konto/login')

  // HA-3.19: ownership is checked here on the server, not only by RLS ("own orders" policy is
  // the last line): someone else's order id gives the same 404 as one that does not exist.
  if (!UUID.test(id)) notFound()
  const { data: order } = await supabase
    .from('orders')
    .select('id, status, is_reservation, total, shipping_address, fulfillment_route, tracking_number, shipping_carrier, bl_status_id, created_at, user_id, session_id')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!order) notFound()

  const { data: items } = await supabase
    .from('order_items')
    .select('quantity, unit_price, product_snapshot, product_id')
    .eq('order_id', id)

  // Split checkout (mixed cart) → cross-link the sibling order. Reuses the
  // RLS-scoped client, so this can never resolve to another user's order.
  const siblingSessionId = order.session_id ? getSiblingSessionId(order.session_id) : null
  const { data: relatedOrder } = siblingSessionId
    ? await supabase.from('orders').select('id, fulfillment_route, status, is_reservation').eq('session_id', siblingSessionId).eq('user_id', user.id).maybeSingle()
    : { data: null }

  const addr = order.shipping_address as Record<string, string> | null
  const orderItems = items ?? []
  const itemCount = orderItems.reduce((sum, i) => sum + i.quantity, 0)

  return (
    <main className="min-h-screen pt-32 pb-20 px-6 md:px-16">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Breadcrumb */}
        <div>
          <p className="font-mono text-[12px] text-text-dim tracking-[0.3em] uppercase mb-3">
            HYDRA ARMS / Konto
          </p>
          <div className="flex items-end justify-between">
            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              Zamówienie #{order.id.slice(0, 8).toUpperCase()}
            </h1>
            <Link
              href="/konto/zamowienia"
              className="font-mono text-[12px] text-text-dim hover:text-accent transition-colors tracking-wider"
            >
              ← Zamówienia
            </Link>
          </div>
        </div>

        {/* Split-order notice */}
        {relatedOrder && (
          <div className="border border-blue-500/25 bg-blue-500/5 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="font-mono text-[12px] text-blue-300 tracking-[0.2em] uppercase mb-1">
                Zamówienie podzielone na dwie części
              </p>
              <p className="text-sm text-text-dim">
                {relatedOrder.status === 'reservation'
                  ? 'Rezerwacja przyjęta — umowa i zapłata w sklepie w Krakowie'
                  : relatedOrder.fulfillment_route === 'pickup'
                  ? 'Pozostałe produkty czekają na odbiór osobisty w osobnym zamówieniu.'
                  : 'Pozostałe produkty zostały wysłane kurierem w osobnym zamówieniu.'}
              </p>
              <p className="text-sm text-white mt-1" data-testid="related-order-status">
                Status: {orderStatusLabel(relatedOrder.status, relatedOrder.is_reservation)}
              </p>
            </div>
            <Link
              href={`/konto/zamowienia/${relatedOrder.id}`}
              className="flex-shrink-0 border border-blue-400/40 px-4 py-2 font-mono text-[12px] text-blue-300 hover:border-blue-300 hover:text-white transition-colors tracking-widest"
            >
              ZOBACZ #{relatedOrder.id.slice(0, 8).toUpperCase()}
            </Link>
          </div>
        )}

        {/* Summary bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/5">
          <div className="bg-bg-card px-5 py-4">
            <p className="font-mono text-[12px] text-text-dim tracking-[0.2em] uppercase mb-1">Status</p>
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${ORDER_STATUS_COLORS[order.status] ?? 'bg-white/30'}`} />
              <span className="text-sm text-white">{orderStatusLabel(order.status, order.is_reservation)}</span>
            </div>
          </div>
          <div className="bg-bg-card px-5 py-4">
            <p className="font-mono text-[12px] text-text-dim tracking-[0.2em] uppercase mb-1">Kwota</p>
            <p className="font-mono text-sm text-accent">{fmt(order.total ?? 0)} PLN</p>
          </div>
          <div className="bg-bg-card px-5 py-4">
            <p className="font-mono text-[12px] text-text-dim tracking-[0.2em] uppercase mb-1">Produkty</p>
            <p className="text-sm text-white">{itemCount} szt.</p>
          </div>
          <div className="bg-bg-card px-5 py-4">
            <p className="font-mono text-[12px] text-text-dim tracking-[0.2em] uppercase mb-1">Data</p>
            <p className="text-sm text-white">
              {new Date(order.created_at).toLocaleDateString('pl-PL', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </p>
          </div>
        </div>

        {/* Status timeline / cancelled banner */}
        {order.status === 'cancelled' ? (
          <div className="border border-red-400/30 bg-red-400/5 px-6 py-4">
            <p className="font-mono text-[12px] text-red-400 tracking-[0.25em] uppercase">
              Zamówienie anulowane
            </p>
          </div>
        ) : (
          <div className="border border-white/10 px-6 py-5">
            {(() => {
              // HA-3.17: the first step names the state the order is in while nobody has paid; a
              // reservation of licensed goods is only collected, never paid online or shipped.
              const steps: { status: string; label: string }[] = order.is_reservation
                ? [
                    { status: 'reservation', label: 'Zarezerwowane' },
                    { status: 'delivered', label: 'Odebrane' },
                  ]
                : [
                    { status: 'pending_payment', label: order.status === 'pending_payment' ? 'Czeka\u00a0na płatność' : 'Złożone' },
                    { status: 'paid', label: 'Opłacone' },
                    { status: 'shipped', label: 'Wysłane' },
                    { status: 'delivered', label: 'Dostarczone' },
                  ]
              const currentIdx = steps.findIndex(s => s.status === order.status)
              return (
                <div className="flex items-start gap-0" data-testid="order-axis">
                  {steps.map((step, i) => {
                    const done = i <= currentIdx
                    const active = i === currentIdx
                    return (
                      <div key={step.status} className="flex items-start flex-1 last:flex-none">
                        <div className="flex flex-col items-center gap-1.5" data-testid={`axis-${step.status}`} aria-current={active ? 'step' : undefined}>
                          <div
                            className={`w-2.5 h-2.5 rounded-full border transition-colors ${
                              active
                                ? 'bg-accent border-accent'
                                : done
                                ? 'bg-accent/50 border-accent/50'
                                : 'bg-transparent border-white/20'
                            }`}
                          />
                          <span
                            className={`font-mono text-center text-[11px] sm:text-[12px] sm:tracking-wider sm:whitespace-nowrap ${
                              active ? 'text-accent' : done ? 'text-white/50' : 'text-text-dim/40'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                        {i < steps.length - 1 && (
                          <div
                            className={`flex-1 h-px mx-1 sm:mx-2 mt-[10px] ${i < currentIdx ? 'bg-accent/40' : 'bg-white/10'}`}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </div>
        )}

        {order.status === 'pending_payment' && <PayOrderButton orderId={order.id} />}

        {/* Tracking block */}
        {order.tracking_number && (
          <section className="border border-white/10 px-6 py-5">
            <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase mb-3">
              Śledzenie przesyłki
            </h2>
            <div className="flex items-center gap-3 flex-wrap">
              {order.shipping_carrier && (
                <span className="font-mono text-[12px] text-accent/80 tracking-wider border border-accent/30 px-2 py-0.5">
                  {order.shipping_carrier}
                </span>
              )}
              <span className="font-mono text-sm text-white tracking-wide">
                {order.tracking_number}
              </span>
            </div>
          </section>
        )}

        {/* Items */}
        <section className="border border-white/10 divide-y divide-white/10">
          <div className="px-6 py-4">
            <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase">Produkty</h2>
          </div>
          {orderItems.map((item, i) => {
            const snap = item.product_snapshot as Record<string, unknown> | null
            const images = snap?.images as Record<string, string> | null
            const firstImg = images ? Object.values(images).sort()[0] : null
            return (
              <div key={i} className="px-6 py-4 flex items-center gap-4">
                <div className="w-12 h-12 border border-white/10 flex-shrink-0 flex items-center justify-center overflow-hidden bg-white/[0.02]">
                  {firstImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={firstImg} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-text-dim/30 text-lg">+</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/sklep/${item.product_id}`}
                    className="text-sm text-white hover:text-accent transition-colors leading-snug truncate block"
                  >
                    {(snap?.name as string) || 'Produkt'}
                  </Link>
                  <p className="font-mono text-[12px] text-text-dim mt-0.5">
                    {snap?.sku ? `SKU: ${snap.sku} · ` : ''}{item.quantity} × {fmt(item.unit_price)} PLN
                  </p>
                </div>
                <p className="font-mono text-sm text-accent whitespace-nowrap">
                  {fmt(item.unit_price * item.quantity)} PLN
                </p>
              </div>
            )
          })}
          <div className="px-6 py-4 flex justify-between items-center">
            <span className="font-mono text-[12px] text-text-dim tracking-widest uppercase">Razem</span>
            <span className="font-mono text-xl text-accent">{fmt(order.total ?? 0)} PLN</span>
          </div>
        </section>

        {/* Address / pickup notice */}
        {addr && order.fulfillment_route === 'pickup' ? (
          <section className="border border-blue-500/20 bg-blue-500/5 px-6 py-5 space-y-2">
            <h2 className="font-mono text-[12px] text-blue-300 tracking-[0.25em] uppercase mb-3">Odbiór osobisty</h2>
            <p className="text-sm text-text-dim">
              Zamówienie przygotowane do odbioru osobistego w siedzibie HYDRA ARMS. Skontaktujemy się z Tobą w celu ustalenia terminu.
            </p>
            <div className="mt-2 space-y-1">
              <p className="text-sm text-white">{addr.firstName} {addr.lastName}</p>
              {addr.email && <p className="text-sm text-text-dim">{addr.email}</p>}
              {addr.phone && <p className="text-sm text-text-dim">{addr.phone}</p>}
            </div>
          </section>
        ) : addr && (
          <section className="border border-white/10 px-6 py-5 space-y-2">
            <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase mb-3">Adres dostawy</h2>
            <p className="text-sm text-white">{addr.firstName} {addr.lastName}</p>
            <p className="text-sm text-text-dim">{addr.street}</p>
            <p className="text-sm text-text-dim">{addr.zip} {addr.city}</p>
            {addr.email && <p className="text-sm text-text-dim mt-2">{addr.email}</p>}
            {addr.phone && <p className="text-sm text-text-dim">{addr.phone}</p>}
          </section>
        )}

        {/* Fulfillment info */}
        {order.fulfillment_route && (
          <section className="border border-white/10 px-6 py-5">
            <h2 className="font-mono text-[12px] text-text-dim tracking-[0.25em] uppercase mb-3">Realizacja</h2>
            <p className="text-sm text-white">
              {order.fulfillment_route === 'own' && 'Wysyłka z magazynu własnego'}
              {order.fulfillment_route === 'sourced' && 'Zamówienie u dostawcy — wysyłka przez Hydra Arms'}
              {order.fulfillment_route === 'pickup' && 'Odbiór osobisty w Hydra Arms'}
            </p>
          </section>
        )}

        <div className="flex items-center justify-center gap-6 pt-4">
          <Link
            href="/konto/zamowienia"
            className="border border-white/15 px-6 py-3 font-mono text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-[0.15em]"
          >
            ZAMÓWIENIA
          </Link>
          <Link
            href="/sklep"
            className="border border-white/15 px-6 py-3 font-mono text-xs text-white/70 hover:border-accent hover:text-accent transition-colors tracking-[0.15em]"
          >
            SKLEP
          </Link>
        </div>
      </div>
    </main>
  )
}
