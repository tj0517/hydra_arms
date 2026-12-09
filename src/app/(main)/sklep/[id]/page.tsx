import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import ProductDetailClient from '@/components/shop/ProductDetailClient';
import { createPublicClient } from '@/lib/supabase/public';
import { fetchActiveProduct, fetchCategories, fetchRelated } from '@/lib/shop/productPage';
import { groupHref } from '@/lib/shop/variants';
import { siteUrl } from '@/lib/siteUrl';
import type { ShopProduct, ShopCategory } from '@/lib/supabase/types';

async function fetchProduct(id: number): Promise<{ product: ShopProduct; categories: ShopCategory[]; related: ShopProduct[] } | null> {
  const sb = createPublicClient();
  if (!sb) return null;

  const [product, categories] = await Promise.all([fetchActiveProduct(sb, id), fetchCategories(sb)]);
  if (!product) return null;

  return { product, categories, related: await fetchRelated(sb, product, [id]) };
}

function parseId(id: string): number | null {
  const productId = parseInt(id, 10);
  return isNaN(productId) ? null : productId;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const productId = parseId(id);
  if (productId === null) return {};
  const data = await fetchProduct(productId);
  if (!data) return {};
  const { product } = data;
  // HA-3.04: a grouped product's canonical page is the group page (the page itself redirects)
  if (product.variant_group) return { alternates: { canonical: groupHref(product.variant_group) } };
  const image = product.images ? Object.values(product.images)[0] : undefined;
  return {
    title: product.name,
    description: product.description
      ? product.description.replace(/<[^>]+>/g, '').slice(0, 155)
      : `${product.name} — dostępny w sklepie HYDRA ARMS.`,
    alternates: { canonical: `/sklep/${id}` },
    openGraph: {
      title: product.name,
      url: `/sklep/${id}`,
      images: image ? [{ url: image, width: 800, height: 800, alt: product.name }] : undefined,
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = parseId(id);
  if (productId === null) notFound();

  const data = await fetchProduct(productId);
  if (!data) notFound();

  // HA-3.04 (tj D1 A): a product of a variant group lives on its group page, this variant selected.
  // redirect() answers 307 — the grouping can change on the next sync, so never a permanent one.
  if (data.product.variant_group) redirect(groupHref(data.product.variant_group, data.product.id));

  return (
    <main>
      <ProductDetailClient product={data.product} categories={data.categories} related={data.related} baseUrl={siteUrl()} />
    </main>
  );
}
