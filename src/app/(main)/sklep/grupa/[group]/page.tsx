import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ProductDetailClient, { type VariantOption } from '@/components/shop/ProductDetailClient';
import { createPublicClient } from '@/lib/supabase/public';
import { fetchCategories, fetchGroupMembers, fetchRelated } from '@/lib/shop/productPage';
import {
  decodeGroupKey,
  defaultVariant,
  groupBaseName,
  groupHref,
  parseVariantParam,
  pickerLabel,
  selectVariant,
  sortForPicker,
} from '@/lib/shop/variants';
import { siteUrl } from '@/lib/siteUrl';

/**
 * Variant group page (HA-3.04, tj D1 A 2026-12-09): /sklep/grupa/<group key>?wariant=<product id>.
 * One stable address per group — it depends only on the BL „Grupa wariantów” value, never on
 * prices or stock. Canonical = the group page without ?wariant. Price, images, stock, EAN,
 * delivery and permit/18+ always come from the selected product (ProductDetailClient renders it).
 *
 * ?wariant must be an id of THIS group's active products; anything else (another group's
 * product, unknown id, garbage) falls back to the default variant — the listing card's
 * representative rule. An unknown or dissolved group key, or a malformed one → 404.
 */

type Params = Promise<{ group: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function loadGroup(segment: string) {
  const key = decodeGroupKey(segment);
  if (key === null) return null;
  const sb = createPublicClient();
  if (!sb) return null;
  const members = await fetchGroupMembers(sb, key);
  if (members.length === 0) return null;
  return { sb, key, members };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { group } = await params;
  const data = await loadGroup(group);
  if (!data) return {};
  const lead = defaultVariant(data.members)!;
  const name = groupBaseName(lead);
  const image = lead.images ? Object.values(lead.images)[0] : undefined;
  const canonical = groupHref(data.key);
  return {
    title: name,
    description: lead.description
      ? lead.description.replace(/<[^>]+>/g, '').slice(0, 155)
      : `${name} — dostępny w sklepie HYDRA ARMS.`,
    alternates: { canonical },
    openGraph: {
      title: name,
      url: canonical,
      images: image ? [{ url: image, width: 800, height: 800, alt: name }] : undefined,
    },
  };
}

export default async function VariantGroupPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ group }, sp] = await Promise.all([params, searchParams]);
  const data = await loadGroup(group);
  if (!data) notFound();

  const selected = selectVariant(data.members, parseVariantParam(sp.wariant))!;
  const variants: VariantOption[] = sortForPicker(data.members).map(m => ({
    id: m.id,
    label: pickerLabel(m),
    available: m.stock > 0,
    href: groupHref(data.key, m.id),
  }));
  const [categories, related] = await Promise.all([
    fetchCategories(data.sb),
    fetchRelated(data.sb, selected, data.members.map(m => m.id)),
  ]);

  return (
    <main>
      <ProductDetailClient
        key={selected.id}
        product={selected}
        categories={categories}
        related={related}
        baseUrl={siteUrl()}
        variants={variants}
      />
    </main>
  );
}
