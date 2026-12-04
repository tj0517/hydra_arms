'use client'

/**
 * Hero slider at the very top of /sklep, in place of the video header (HA-2.44, decision
 * tj 2026-12-02 A). The image runs under the transparent fixed site header; the text sits
 * below it (pt = header height, 92 px).
 *
 * - Image edge to edge; heading, subtitle and CTA inside the page container.
 * - Separate crop below md: `mobileImage`, or the desktop image cropped around its hotspot.
 *   Both crops come from the Sanity CDN at the target aspect (fit=crop honours the hotspot).
 * - Manual navigation only: arrows (md and up), dots, horizontal swipe. No autoplay.
 * - Low on purpose: 360 px on phones, 400 px from md (~270/310 px visible under the site
 *   header), so the next section's heading stays well above the fold at 375×812 and 1440×900.
 */
import Link from 'next/link'
import { useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { urlFor } from '@/sanity/image'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SanityImage = any

export interface HeroSlide {
  _key: string
  heading?: string
  subtitle?: string
  ctaText?: string
  ctaLink?: string
  image?: SanityImage
  mobileImage?: SanityImage
}

export interface HeroSliderBlock {
  _key: string
  _type: 'shopHeroSliderBlock'
  slides?: HeroSlide[]
}

const DESKTOP_RATIO = 1920 / 533 // matches the md+ box at ~1440×400
const MOBILE_RATIO = 750 / 720 //   matches the phone box at ~375×360
const DESKTOP_WIDTHS = [1280, 1920, 2560]
const MOBILE_WIDTHS = [480, 750, 1080]
const SWIPE_MIN_PX = 40

function srcSet(image: SanityImage, widths: number[], ratio: number): string {
  return widths
    .map(w => `${urlFor(image).width(w).height(Math.round(w / ratio)).fit('crop').auto('format').url()} ${w}w`)
    .join(', ')
}

function SlideImage({ slide, eager }: { slide: HeroSlide; eager: boolean }) {
  if (!slide.image) return <div className="absolute inset-0 bg-white/[0.03]" />
  const mobileSource = slide.mobileImage ?? slide.image
  const fallback = urlFor(slide.image).width(1920).height(533).fit('crop').auto('format').url()
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={srcSet(mobileSource, MOBILE_WIDTHS, MOBILE_RATIO)} sizes="100vw" />
      <source media="(min-width: 768px)" srcSet={srcSet(slide.image, DESKTOP_WIDTHS, DESKTOP_RATIO)} sizes="100vw" />
      {/* Plain <img> in <picture>: art direction (separate phone crop); the Sanity CDN sizes the crops. */}
      <img
        src={fallback}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        className="absolute inset-0 w-full h-full object-cover"
        data-testid="hero-slide-image"
      />
    </picture>
  )
}

export default function ShopHeroSlider({ block }: { block: HeroSliderBlock }) {
  const slides = (block.slides ?? []).filter(s => s.image)
  const [index, setIndex] = useState(0)
  const pointerStart = useRef<{ x: number; y: number } | null>(null)

  if (slides.length === 0) return null
  const count = slides.length
  const go = (next: number) => setIndex(((next % count) + count) % count)

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    pointerStart.current = { x: e.clientX, y: e.clientY }
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const start = pointerStart.current
    pointerStart.current = null
    if (!start || count < 2) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1))
  }

  return (
    <section
      aria-roledescription="karuzela"
      aria-label="Polecane w sklepie"
      data-testid="hero-slider"
      data-active-index={index}
      className="relative w-full h-[360px] md:h-[400px] overflow-hidden border-b border-white/10 select-none"
    >
      <div
        className="absolute inset-0 touch-pan-y"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { pointerStart.current = null }}
      >
        <div
          className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {slides.map((slide, i) => {
            const active = i === index
            return (
              <div
                key={slide._key}
                role="group"
                aria-roledescription="slajd"
                aria-label={`${i + 1} z ${count}`}
                aria-hidden={!active}
                inert={!active}
                data-testid="hero-slide"
                data-active={active ? 'true' : 'false'}
                className="relative w-full h-full flex-shrink-0"
              >
                <SlideImage slide={slide} eager={i === 0} />
                <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-black/5" />
                <div className="absolute inset-x-0 top-0 h-[120px] bg-gradient-to-b from-bg/80 to-transparent" />
                <div className="relative z-10 h-full max-w-[1400px] mx-auto px-[clamp(32px,5vw,64px)] md:px-[clamp(72px,6vw,96px)] flex flex-col justify-center items-start pt-[92px] pb-8">
                  {slide.heading && (
                    <h2 className="text-2xl md:text-4xl font-bold tracking-tight leading-tight text-white max-w-xl mb-2 md:mb-3">
                      {slide.heading}
                    </h2>
                  )}
                  {slide.subtitle && (
                    <p className="text-sm md:text-lg text-white/70 max-w-lg mb-5 md:mb-6 line-clamp-2">{slide.subtitle}</p>
                  )}
                  {slide.ctaText && slide.ctaLink && (
                    <Link
                      href={slide.ctaLink}
                      draggable={false}
                      className="inline-block border border-accent text-accent font-[var(--font-mono)] text-xs tracking-[0.2em] px-6 py-2.5 hover:bg-accent hover:text-black transition-all duration-200"
                    >
                      {slide.ctaText}
                    </Link>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {count > 1 && (
        <>
          {/* Arrows — md and up */}
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Poprzedni slajd"
            data-testid="hero-prev"
            className="hidden md:flex absolute left-4 lg:left-6 top-[calc(50%+46px)] -translate-y-1/2 z-20 w-10 h-10 items-center justify-center border border-white/20 bg-black/40 text-white hover:border-accent hover:text-accent transition-colors"
          >
            <ChevronLeft size={20} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Następny slajd"
            data-testid="hero-next"
            className="hidden md:flex absolute right-4 lg:right-6 top-[calc(50%+46px)] -translate-y-1/2 z-20 w-10 h-10 items-center justify-center border border-white/20 bg-black/40 text-white hover:border-accent hover:text-accent transition-colors"
          >
            <ChevronRight size={20} strokeWidth={1.5} />
          </button>

          {/* Dots */}
          <div className="absolute bottom-3 inset-x-0 z-20 flex justify-center gap-1">
            {slides.map((slide, i) => (
              <button
                key={slide._key}
                type="button"
                onClick={() => go(i)}
                aria-label={`Slajd ${i + 1} z ${count}`}
                aria-current={i === index ? 'true' : undefined}
                data-testid="hero-dot"
                className="group w-8 h-6 flex items-center justify-center"
              >
                <span
                  aria-hidden="true"
                  className={`block h-[3px] transition-all duration-300 ${
                    i === index ? 'w-6 bg-accent' : 'w-3 bg-white/40 group-hover:bg-white/70'
                  }`}
                />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
