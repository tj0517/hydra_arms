/**
 * Sizing of the Sanity images in the shop page sections (HA-3.20). Pure — no Sanity client —
 * so `npm run test:unit` covers it; `SectionPicture` turns the result into CDN URLs.
 *
 * A section box has no single aspect: its height is fixed (or a share of the screen) while its
 * width follows the window. For each range of window widths we know the narrowest and the widest
 * aspect the box can take, and request the source aspect clamped to that range. That cuts only
 * what no window in the range would show; `object-cover` trims the rest around the focal point.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SanityImage = any

/** Widest request: 2× of a 1600 px box; beyond that the file grows faster than the visible gain. */
export const MAX_IMAGE_WIDTH = 3200
const WIDTH_STEPS = [320, 480, 640, 960, 1280, 1600, 1920, 2560]

export interface ImageFrame {
  media?: string
  /** Narrowest and widest aspect (width / height) of the box in this range. */
  minRatio: number
  maxRatio: number
  /** CSS width the image is painted at, given the requested aspect (`sizes` attribute). */
  sizes: (ratio: number) => string
}

export type SectionHeight =
  | { unit: 'px'; phone: [min: number, max: number]; desktop: [min: number, max: number] }
  | { unit: 'vh'; value: number }

/** Window-width ranges; `aspect` is the span of usual screen aspects in the range. */
const RANGES = [
  { media: '(max-width: 767px)', from: 320, to: 767, aspect: [0.42, 0.8] },
  { media: '(max-width: 1279px)', from: 768, to: 1279, aspect: [0.7, 1.9] },
  { media: '(max-width: 1799px)', from: 1280, to: 1799, aspect: [1.5, 2.4] },
  { media: '(min-width: 1800px)', from: 1800, to: 2560, aspect: [1.5, 2.4] },
] as const

/** Heights shared by the banner and the slider ("Pełny ekran", "Połowa ekranu"). */
export const FULL_HEIGHT: SectionHeight = { unit: 'vh', value: 100 }
export const HALF_HEIGHT: SectionHeight = { unit: 'px', phone: [440, 440], desktop: [520, 520] }

const round = (n: number) => Math.round(n * 1000) / 1000

/** Frames of a full-width section, one per window-width range. */
export function fullWidthFrames(height: SectionHeight): ImageFrame[] {
  return RANGES.map(({ media, from, to, aspect }, i) => {
    if (height.unit === 'vh') {
      return {
        media,
        minRatio: aspect[0] / (height.value / 100),
        maxRatio: aspect[1] / (height.value / 100),
        sizes: ratio => `max(100vw, ${round(height.value * ratio)}vh)`,
      }
    }
    const [min, max] = i === 0 ? height.phone : height.desktop
    return {
      media,
      minRatio: from / max,
      maxRatio: to / min,
      sizes: ratio => `max(100vw, ${Math.round(max * ratio)}px)`,
    }
  })
}

interface SourceArea {
  /** The part of the file left by the Studio crop, in pixels. */
  left: number
  top: number
  width: number
  height: number
  /** Focal point in pixels of the whole file. */
  focalX: number
  focalY: number
}

/** Pixel area and focal point of a Sanity image field; null when it holds no usable asset. */
export function sourceArea(image: SanityImage): SourceArea | null {
  const id: unknown = image?.asset?._ref ?? image?.asset?._id
  const m = typeof id === 'string' ? id.match(/^image-.+-(\d+)x(\d+)-\w+$/) : null
  if (!m) return null
  const [w, h] = [Number(m[1]), Number(m[2])]
  const crop = { left: 0, top: 0, right: 0, bottom: 0, ...image.crop }
  const left = Math.round(crop.left * w)
  const top = Math.round(crop.top * h)
  const width = Math.round(w - crop.right * w - left)
  const height = Math.round(h - crop.bottom * h - top)
  if (width <= 0 || height <= 0) return null
  return { left, top, width, height, focalX: (image.hotspot?.x ?? 0.5) * w, focalY: (image.hotspot?.y ?? 0.5) * h }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi)

export interface FrameRequest {
  ratio: number
  /** Widths to offer in `srcset`; never wider than the pixels the source has for this aspect. */
  widths: number[]
  /** `object-position` that keeps the focal point in view when the box trims the image further. */
  position: string
}

export function frameRequest(area: SourceArea, frame: Pick<ImageFrame, 'minRatio' | 'maxRatio'>): FrameRequest {
  const ratio = clamp(area.width / area.height, frame.minRatio, frame.maxRatio)
  const width = Math.min(area.width, area.height * ratio)
  const height = width / ratio
  // Same placement as @sanity/image-url: centred on the focal point, kept inside the Studio crop.
  const left = clamp(area.focalX - width / 2, area.left, area.left + area.width - width)
  const top = clamp(area.focalY - height / 2, area.top, area.top + area.height - height)
  const percent = (n: number) => `${Math.round(clamp(n, 0, 1) * 100)}%`
  const widest = Math.min(Math.floor(width), MAX_IMAGE_WIDTH)
  return {
    ratio,
    widths: [...WIDTH_STEPS.filter(w => w < widest), widest],
    position: `${percent((area.focalX - left) / width)} ${percent((area.focalY - top) / height)}`,
  }
}
