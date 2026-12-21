'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { ShopProduct, ShopCategory } from '@/lib/supabase/types';
import { useCart } from './CartProvider';
import { categoryDisplayName } from '@/lib/shop/categoryLabel';
import { SOURCED_NAME, SOURCED_TIMING, isAdultOnly, isOwnStock, mustPickup } from '@/lib/shop/cartAnalysis';
import { MAX_QTY_PER_ITEM, maxCartQuantity } from '@/lib/shop/cartLimits';
import { productBreadcrumbs } from '@/lib/shop/breadcrumbs';
import { sanitizeDescription } from '@/lib/shop/sanitizeDescription';
import { publicFeatureEntries } from '@/lib/shop/publicFeatures';
import Breadcrumbs from './Breadcrumbs';

import ProductCard, { LICENSE_TAG } from './ProductCard';

/** One entry of the variant picker on a group page (HA-3.04). */
export interface VariantOption {
  id: number;
  /** BL „Wariant” label (else „Wariant <id>”, never the SKU — HA-3.15) */
  label: string;
  /** stock > 0 — unavailable variants are greyed out but still selectable to view */
  available: boolean;
  /** the group page with this variant selected (?wariant=<id>) */
  href: string;
}

interface Props {
  product: ShopProduct;
  categories: ShopCategory[];
  related: ShopProduct[];
  /** siteUrl() from the server page — for the breadcrumb JSON-LD. */
  baseUrl: string;
  /** HA-3.04: set on a variant group page; `product` is the selected variant */
  variants?: VariantOption[];
}

const fmt = (n: number) =>
  new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export default function ProductDetailClient({ product, categories, related, baseUrl, variants }: Props) {
  const { addItem, openCart, items } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [activeImg, setActiveImg] = useState(0);
  const [adding, setAdding] = useState(false);
  const [imgErrors, setImgErrors] = useState<Set<number>>(new Set());

  const images = product.images ? Object.values(product.images) : [];
  const validImages = images.filter((_, i) => !imgErrors.has(i));
  const category = categories.find(c => c.id === product.category_id);
  const parentCategory = category?.parent_id ? categories.find(c => c.id === category.parent_id) : null;
  const outOfStock = product.stock === 0;
  const cartQty = items.find(i => i.product.id === product.id)?.quantity ?? 0;
  const atStockLimit = cartQty + quantity > product.stock;
  // HA-3.16: the cart holds at most MAX_QTY_PER_ITEM units of one product.
  const atQtyLimit = !atStockLimit && cartQty + quantity > MAX_QTY_PER_ITEM;
  // decision tj 2026-12-21: a product that is not Hydra's own stock says so here too, as in the cart.
  const ownStock = isOwnStock(product);

  function handleAdd() {
    if (outOfStock || adding || atStockLimit || atQtyLimit) return;
    addItem(product, quantity);
    setAdding(true);
    setTimeout(() => { setAdding(false); openCart(); }, 900);
  }

  function handleImgError(idx: number) {
    setImgErrors(prev => {
      const next = new Set(prev).add(idx);
      if (activeImg === idx) {
        const nextValid = images.findIndex((_, i) => i !== idx && !next.has(i));
        if (nextValid !== -1) setActiveImg(nextValid);
      }
      return next;
    });
  }

  const hasValidImg = (idx: number) => images[idx] && !imgErrors.has(idx);

  function prevImg() {
    const valid = images.map((_, i) => i).filter(i => !imgErrors.has(i));
    if (valid.length < 2) return;
    const cur = valid.indexOf(activeImg);
    setActiveImg(valid[(cur - 1 + valid.length) % valid.length]);
  }

  function nextImg() {
    const valid = images.map((_, i) => i).filter(i => !imgErrors.has(i));
    if (valid.length < 2) return;
    const cur = valid.indexOf(activeImg);
    setActiveImg(valid[(cur + 1) % valid.length]);
  }

  const cleanedDescription = product.description ? sanitizeDescription(product.description) : '';
  const hasDesc = cleanedDescription.replace(/<[^>]*>/g, '').trim().length > 0;
  const features = product.features && Object.keys(product.features).length > 0 ? product.features : null;
  const extraRows: [string, string][] = [];
  if (product.weight) extraRows.push(['Waga', `${product.weight} kg`]);
  if (product.dimensions) {
    const { l, w, h } = product.dimensions;
    extraRows.push(['Wymiary', `${l} × ${w} × ${h} mm`]);
  }
  if (product.requires_license) extraRows.push(['Wymagane zezwolenie', product.license_category ?? 'tak']);
  const allFeatureRows: [string, string][] = [
    ...(product.brand ? [['Producent', product.brand] as [string, string]] : []),
    ...publicFeatureEntries(features),
    ...extraRows,
  ];
  const hasFeat = allFeatureRows.length > 0;

  return (
    <>
      <div className="max-w-[1300px] mx-auto px-[clamp(32px,5vw,64px)] pt-32 pb-16">

        {/* Back button + breadcrumbs (HA-2.32) — back on the left, where the arrow points */}
        <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-center md:gap-6">
          <Link
            href="/sklep"
            className="self-start md:self-auto shrink-0 font-[var(--font-mono)] text-[11px] text-text-dim hover:text-accent transition-colors tracking-[0.2em] uppercase border border-white/10 hover:border-accent/30 px-4 py-2 inline-flex items-center"
          >
            ← Powrót do sklepu
          </Link>
          <Breadcrumbs items={productBreadcrumbs(product, categories)} currentPath={`/sklep/${product.id}`} baseUrl={baseUrl} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16">

          {/* ── Gallery ── */}
          <div className="space-y-3">
            {/* Main image with arrows */}
            <div className="aspect-square bg-bg-card border border-white/10 relative overflow-hidden group">
              {hasValidImg(activeImg) ? (
                <Image
                  key={activeImg}
                  data-testid="pdp-main-image"
                  src={images[activeImg]}
                  alt={product.name}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-contain p-6 transition-opacity duration-200"
                  onError={() => handleImgError(activeImg)}
                />
              ) : (
                <Image
                  src={`/img/service-0${(product.id % 4) + 1}.jpg`}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover"
                />
              )}

              {/* Gallery arrows — only shown when >1 valid image */}
              {validImages.length > 1 && (
                <>
                  <button
                    onClick={prevImg}
                    aria-label="Poprzednie zdjęcie"
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center border border-white/15 bg-bg/80 text-text-dim hover:text-accent hover:border-accent/40 transition-all duration-200 opacity-0 group-hover:opacity-100 font-[var(--font-mono)] text-base"
                  >
                    ←
                  </button>
                  <button
                    onClick={nextImg}
                    aria-label="Następne zdjęcie"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center border border-white/15 bg-bg/80 text-text-dim hover:text-accent hover:border-accent/40 transition-all duration-200 opacity-0 group-hover:opacity-100 font-[var(--font-mono)] text-base"
                  >
                    →
                  </button>
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {images.map((_, i) => imgErrors.has(i) ? null : (
                      <button
                        key={i}
                        onClick={() => setActiveImg(i)}
                        className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${i === activeImg ? 'bg-accent' : 'bg-white/25 hover:bg-white/50'}`}
                      />
                    ))}
                  </div>
                </>
              )}

            </div>

            {/* Thumbnails */}
            {images.length > 1 && (
              <div className="flex gap-2 flex-wrap">
                {images.slice(0, 8).map((img, i) => {
                  if (imgErrors.has(i)) return null;
                  return (
                    <button
                      key={i}
                      onClick={() => setActiveImg(i)}
                      className={`w-14 h-14 border overflow-hidden transition-colors ${
                        i === activeImg ? 'border-accent' : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <img
                        src={img}
                        alt=""
                        className="w-full h-full object-cover"
                        onError={() => handleImgError(i)}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Product Info ── */}
          <div className="space-y-5">

            {/* Title block */}
            <div className="space-y-1.5">
              {category && (
                <Link
                  href={`/sklep?cat=${category.id}`}
                  className="font-[var(--font-mono)] text-[11px] text-text-dim tracking-[0.22em] uppercase hover:text-accent transition-colors block truncate"
                >
                  {parentCategory ? `${categoryDisplayName(parentCategory.name)} · ` : ''}{categoryDisplayName(category.name)}
                </Link>
              )}
              <h1 className="text-3xl md:text-4xl font-semibold text-white leading-tight">{product.name}</h1>
              {/* HA-3.15: no SKU on the page (supplier prefix, e.g. SPECHURT-…); EAN stays. */}
              {product.ean && (
                <p className="font-[var(--font-mono)] text-[11px] text-text-dim/60 tracking-[0.22em]" data-testid="pdp-ean">
                  EAN: {product.ean}
                </p>
              )}
            </div>

            {/* Variant picker (HA-3.04) — every value below belongs to the selected variant */}
            {variants && variants.length > 1 && (
              <nav aria-label="Wybierz wariant" data-testid="variant-picker" className="space-y-2">
                <span className="font-[var(--font-mono)] text-xs text-text-dim tracking-[0.2em] block">WARIANT</span>
                <ul className="flex flex-wrap gap-2">
                  {variants.map(v => {
                    const selected = v.id === product.id;
                    return (
                      <li key={v.id}>
                        <Link
                          href={v.href}
                          replace
                          scroll={false}
                          aria-current={selected ? 'true' : undefined}
                          data-testid="variant-option"
                          data-variant-id={v.id}
                          data-available={v.available ? 'true' : 'false'}
                          title={v.available ? undefined : 'Niedostępny'}
                          className={`inline-flex items-center min-w-12 h-10 px-3 border text-sm font-[var(--font-mono)] transition-colors ${
                            selected
                              ? v.available
                                ? 'border-accent text-accent bg-accent/10'
                                : 'border-accent/50 text-accent/60 bg-accent/5 line-through'
                              : v.available
                              ? 'border-white/20 text-white hover:border-accent/60'
                              : 'border-white/8 text-white/30 line-through'
                          }`}
                        >
                          {v.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            )}

            {/* Price */}
            <div className="py-4 border-t border-b border-white/8 flex items-end gap-3 flex-wrap">
              <span className="font-[var(--font-mono)] text-4xl text-accent leading-none" data-testid="pdp-price">
                {fmt(product.price ?? 0)}
              </span>
              <span className="font-[var(--font-mono)] text-base text-text-dim mb-0.5">PLN</span>
              {product.tax_rate ? (
                <span className="font-[var(--font-mono)] text-[11px] text-text-dim/60 tracking-wider mb-0.5">
                  brutto (VAT {product.tax_rate}%)
                </span>
              ) : null}
              {product.price_compare && product.price_compare > (product.price ?? 0) && (
                <span className="font-[var(--font-mono)] text-sm text-text-dim/40 line-through mb-0.5">
                  {fmt(product.price_compare)} PLN
                </span>
              )}
            </div>

            {/* Stock */}
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${outOfStock ? 'bg-white/15' : ownStock ? 'bg-accent' : 'bg-yellow-400'}`} />
              <span
                className="font-[var(--font-mono)] text-xs text-text-dim tracking-[0.18em]"
                data-testid="pdp-stock"
                data-stock-source={outOfStock ? undefined : ownStock ? 'own' : 'supplier'}
              >
                {outOfStock
                  ? 'PRODUKT NIEDOSTĘPNY'
                  : ownStock
                  ? `W MAGAZYNIE · ${product.stock} SZT. DOSTĘPNYCH`
                  : `${SOURCED_NAME.toUpperCase()} · ${product.stock} SZT. · ${SOURCED_TIMING.toUpperCase()}`}
              </span>
            </div>

            {/* Short description if present */}
            {product.short_description && (
              <p className="text-text-dim text-sm leading-relaxed border-l-2 border-accent/30 pl-4">
                {product.short_description}
              </p>
            )}

            {/* Age and pickup notices (HA-3.09) — same rule as the card, the cart and checkout */}
            {isAdultOnly(product) && (
              <div className="border border-accent/30 bg-accent/5 px-4 py-3">
                <p className="font-[var(--font-mono)] text-xs text-accent tracking-widest">
                  ⚠ PRODUKT PRZEZNACZONY DLA OSÓB PEŁNOLETNICH (18+)
                </p>
              </div>
            )}
            {/* HA-3.16: the permit information of the card, on the product page too */}
            {product.requires_license && (
              <div className="border border-white/15 bg-white/3 px-4 py-3" data-testid="pdp-license">
                <p className="font-[var(--font-mono)] text-xs text-text-dim tracking-widest uppercase">
                  ⚠ {LICENSE_TAG}
                </p>
              </div>
            )}
            {mustPickup(product) && (
              <div className="border border-white/15 bg-white/3 px-4 py-3">
                <p className="font-[var(--font-mono)] text-xs text-text-dim tracking-widest">
                  ⚠ PRODUKT DOSTĘPNY WYŁĄCZNIE DO ODBIORU OSOBISTEGO
                </p>
              </div>
            )}

            {/* Quantity + Add */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-4">
                <span className="font-[var(--font-mono)] text-xs text-text-dim tracking-[0.2em] w-14">ILOŚĆ</span>
                <div className="flex items-stretch border border-white/15">
                  <button
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    disabled={outOfStock}
                    className="w-10 h-10 flex items-center justify-center text-text-dim hover:text-accent transition-colors font-[var(--font-mono)] border-r border-white/15 disabled:opacity-30"
                  >−</button>
                  <span className="w-12 flex items-center justify-center font-[var(--font-mono)] text-sm text-white">
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity(q => Math.min(q + 1, Math.max(1, maxCartQuantity(product.stock))))}
                    disabled={outOfStock}
                    className="w-10 h-10 flex items-center justify-center text-text-dim hover:text-accent transition-colors font-[var(--font-mono)] border-l border-white/15 disabled:opacity-30"
                  >+</button>
                </div>
                <span className="font-[var(--font-mono)] text-sm text-text-dim">
                  = {fmt((product.price ?? 0) * quantity)} PLN
                </span>
              </div>

              <button
                onClick={handleAdd}
                data-testid="pdp-add"
                disabled={outOfStock || adding || atStockLimit || atQtyLimit}
                className={`w-full py-4 font-[var(--font-mono)] text-xs tracking-[0.2em] border transition-all duration-300 ${
                  outOfStock || atStockLimit || atQtyLimit
                    ? 'border-white/8 text-white/15 cursor-not-allowed'
                    : adding
                    ? 'border-accent bg-accent/8 text-accent'
                    : 'border-accent/50 text-accent hover:bg-accent/8 hover:border-accent'
                }`}
              >
                {adding ? '[ DODANO DO KOSZYKA ✓ ]' : atStockLimit ? '[ BRAK W MAGAZYNIE ]' : atQtyLimit ? '[ LIMIT W KOSZYKU ]' : '[ DODAJ DO KOSZYKA ]'}
              </button>
            </div>

          </div>
        </div>

        {/* ── Description + Tech specs ── */}
        {(hasDesc || hasFeat) && (
          <div className="mt-16 border-t border-white/8">
            <div className={`pt-10 grid grid-cols-1 gap-12 ${hasDesc && hasFeat ? 'lg:grid-cols-[1fr_360px] lg:gap-16' : ''}`}>
              {hasDesc && (
                <div>
                  <div className="pb-4 mb-6 border-b border-white/8 flex items-center gap-3">
                    <span className="font-[var(--font-mono)] text-xs text-text-dim/60 tracking-[0.25em] uppercase">Opis produktu</span>
                  </div>
                  <div
                    className="shop-description text-text-dim text-base leading-relaxed space-y-4"
                    dangerouslySetInnerHTML={{ __html: cleanedDescription }}
                  />
                </div>
              )}
              {hasFeat && (
                <div>
                  <div className="pb-4 mb-6 border-b border-white/8 flex items-center gap-3">
                    <span className="font-[var(--font-mono)] text-xs text-text-dim/60 tracking-[0.25em] uppercase">Dane techniczne</span>
                    <span className="font-[var(--font-mono)] text-[9px] text-text-dim/30 tracking-widest">{allFeatureRows.length} PARAMETRÓW</span>
                  </div>
                  <table className="w-full">
                    <tbody>
                      {allFeatureRows.map(([k, v]) => (
                        <tr key={k} className="border-b border-white/5 last:border-0 group/row">
                          <td className="py-2.5 pr-4 font-[var(--font-mono)] text-[11px] text-text-dim/70 tracking-wider align-top w-[45%] group-hover/row:text-text-dim transition-colors">
                            {k}
                          </td>
                          <td className="py-2.5 text-sm text-white/80 align-top group-hover/row:text-white transition-colors">
                            {v}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Related products */}
        {related.length > 0 && (
          <div className="mt-16 pt-10 border-t border-white/8" data-testid="pdp-related">
            <div className="pb-4 mb-8 border-b border-white/8">
              <span className="font-[var(--font-mono)] text-xs text-text-dim/60 tracking-[0.25em] uppercase">
                {category ? `Więcej z kategorii: ${categoryDisplayName(category.name)}` : 'Inne produkty'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 md:gap-4">
              {related.map(p => (
                <ProductCard key={p.id} product={p} categories={categories} />
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
