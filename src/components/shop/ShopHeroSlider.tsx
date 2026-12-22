'use client'

/**
 * Hero slider at the very top of /sklep, in place of the video header (HA-2.44, decision
 * tj 2026-12-02 A). The image runs under the transparent fixed site header; the text sits
 * below it (pt = header height, 92 px).
 *
 * - Image edge to edge; heading, subtitle and CTA inside the page container.
 * - Separate crop below md: `mobileImage`, or the desktop image cropped around its hotspot.
 *   Both come from the Sanity CDN sized for the chosen height (SectionPicture, HA-3.20).
 * - Manual navigation only: arrows (md and up), dots, horizontal swipe. No autoplay.
 * - Height set in Studio (HA-3.20): full screen and half as in the banner, ¾ of the screen
 *   (default, also for blocks saved before the field existed), compact = 360 px / 400 px.
 * - Text: at full and ¾ at the bottom left above the dots, in the type of the large banner;
 *   at half and compact centred and smaller (tj review 2026-12-22).
 */
import Link from 'next/link'
import { useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { FULL_HEIGHT, HALF_HEIGHT, fullWidthFrames, sourceArea, type ImageFrame } from '@/lib/shop/sectionImage'
import SectionPicture from './SectionPicture'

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
  height?: 'full' | 'three-quarters' | 'half' | 'compact'
  slides?: HeroSlide[]
}

const SWIPE_MIN_PX = 40

// Screen-relative heights never drop below the compact one, so the text fits on a phone held sideways.
const SLIDER_HEIGHTS: Record<string, { className: string; dots?: string; largeText?: string; frames: ImageFrame[] }> = {
  // On a phone the floating cart button covers the bottom of the screen — the dots sit above it.
  full: { className: 'h-screen min-h-[360px] md:min-h-[400px]', dots: 'bottom-20 md:bottom-3', largeText: 'pb-32 md:pb-15', frames: fullWidthFrames(FULL_HEIGHT) },
  'three-quarters': { className: 'h-[75vh] min-h-[360px] md:min-h-[400px]', largeText: 'pb-15', frames: fullWidthFrames({ unit: 'vh', value: 75 }) },
  half: { className: 'h-[440px] md:h-[520px]', frames: fullWidthFrames(HALF_HEIGHT) },
  compact: { className: 'h-[360px] md:h-[400px]', frames: fullWidthFrames({ unit: 'px', phone: [360, 360], desktop: [400, 400] }) },
}

const TEXT = {
  position: 'justify-center pb-8',
  heading: 'text-2xl md:text-4xl max-w-xl mb-2 md:mb-3',
  subtitle: 'text-sm md:text-lg max-w-lg mb-5 md:mb-6',
  button: 'px-6 py-2.5',
}
// The values of BannerSection (ShopPageSections); a test compares the two on one page.
// On a phone held sideways that type does not fit, so it is the phone type of TEXT (tj 2026-12-22).
// `largeText` above is the bottom padding: 24 px over the dots, kept also when a single slide has none.
const LARGE_TEXT = {
  heading: 'shrink-0 text-4xl md:text-6xl max-w-2xl mb-4 sideways:text-2xl sideways:leading-tight sideways:max-w-xl sideways:mb-2',
  subtitle: 'shrink-0 text-lg md:text-xl max-w-xl mb-8 sideways:text-sm sideways:max-w-lg sideways:mb-5',
  button: 'shrink-0 px-8 py-3 sideways:px-6 sideways:py-2.5',
}

function SlideImage({ slide, frames, eager }: { slide: HeroSlide; frames: ImageFrame[]; eager: boolean }) {
  if (!sourceArea(slide.image)) return <div className="absolute inset-0 bg-white/[0.03]" />
  const phoneImage = sourceArea(slide.mobileImage) ? slide.mobileImage : slide.image
  return (
    <SectionPicture
      sources={frames.map((frame, i) => ({ image: i === 0 ? phoneImage : slide.image, frame }))}
      alt=""
      eager={eager}
      testId="hero-slide-image"
    />
  )
}

export default function ShopHeroSlider({ block }: { block: HeroSliderBlock }) {
  const slides = (block.slides ?? []).filter(s => s.image)
  const [index, setIndex] = useState(0)
  const pointerStart = useRef<{ x: number; y: number } | null>(null)

  if (slides.length === 0) return null
  const count = slides.length
  const height = SLIDER_HEIGHTS[block.height ?? 'three-quarters'] ?? SLIDER_HEIGHTS['three-quarters']
  const text = height.largeText ? { ...LARGE_TEXT, position: `justify-end ${height.largeText}` } : TEXT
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
      className={`relative w-full ${height.className} overflow-hidden border-b border-white/10 select-none`}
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
                <SlideImage slide={slide} frames={height.frames} eager={i === 0} />
                <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-black/5" />
                {height.largeText && (
                  // The larger text reaches further right, where the gradient above is almost clear
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/45 to-black/30 md:to-transparent" />
                )}
                <div className="absolute inset-x-0 top-0 h-[120px] bg-gradient-to-b from-bg/80 to-transparent" />
                <div className={`relative z-10 h-full max-w-[1400px] mx-auto px-[clamp(32px,5vw,64px)] md:px-[clamp(72px,6vw,96px)] flex flex-col items-start pt-[92px] ${text.position}`}>
                  {slide.heading && (
                    <h2 className={`font-bold tracking-tight leading-tight text-white ${text.heading}`}>
                      {slide.heading}
                    </h2>
                  )}
                  {slide.subtitle && (
                    <p className={`text-white/70 line-clamp-2 ${text.subtitle}`}>{slide.subtitle}</p>
                  )}
                  {slide.ctaText && slide.ctaLink && (
                    <Link
                      href={slide.ctaLink}
                      draggable={false}
                      className={`inline-block border border-accent text-accent font-mono text-xs tracking-[0.2em] ${text.button} hover:bg-accent hover:text-black transition-all duration-200`}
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
          <div className={`absolute ${height.dots ?? 'bottom-3'} inset-x-0 z-20 flex justify-center gap-1`}>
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
