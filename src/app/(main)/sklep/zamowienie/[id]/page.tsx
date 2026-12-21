import type { Metadata } from 'next'
import OrderConfirmationClient from '@/components/shop/OrderConfirmationClient'

// May be opened with a signed token (?t=, HA-3.05): never indexed, never leaked through Referer.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ t?: string | string[]; powrot?: string | string[] }>
}) {
  const { id } = await params
  const { t, powrot } = await searchParams
  return <OrderConfirmationClient orderId={id} token={typeof t === 'string' ? t : null} returnedFromP24={powrot === '1'} />
}
