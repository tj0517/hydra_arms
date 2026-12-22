import type { CSSProperties } from 'react'
import { urlFor } from '@/sanity/image'
import { frameRequest, sourceArea, type ImageFrame } from '@/lib/shop/sectionImage'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SanityImage = any

export interface PictureSource {
  image: SanityImage
  frame: ImageFrame
}

// One variable per window-width range of fullWidthFrames(); a single-frame picture sets them all.
const POSITION_CLASS =
  '[object-position:var(--focal-0)] md:[object-position:var(--focal-1)] min-[1280px]:[object-position:var(--focal-2)] min-[1800px]:[object-position:var(--focal-3)]'

/**
 * A Sanity image filling its (relative) parent, sized and cropped by the Sanity CDN for the box
 * it is shown in (HA-3.20). `sources` go from the narrowest window range to the widest; the last
 * one also provides the plain `src`. Renders nothing when a field holds no image file.
 */
export default function SectionPicture({
  sources,
  alt,
  className = '',
  eager = false,
  testId,
}: {
  sources: PictureSource[]
  alt: string
  className?: string
  eager?: boolean
  testId?: string
}) {
  const requests = sources.flatMap(({ image, frame }) => {
    const area = sourceArea(image)
    if (!area) return []
    const { ratio, widths, position } = frameRequest(area, frame)
    const url = (w: number) => urlFor(image).width(w).height(Math.round(w / ratio)).fit('crop').auto('format').url()
    return [{
      media: frame.media,
      sizes: frame.sizes(ratio),
      srcSet: widths.map(w => `${url(w)} ${w}w`).join(', '),
      src: url(widths.findLast(w => w <= 1920) ?? widths[0]),
      position,
    }]
  })
  const last = requests.at(-1)
  if (!last) return null

  const focal = Object.fromEntries([0, 1, 2, 3].map(i => [`--focal-${i}`, (requests[i] ?? last).position]))
  return (
    <picture>
      {requests.slice(0, -1).map(r => <source key={r.media} media={r.media} srcSet={r.srcSet} sizes={r.sizes} />)}
      {/* Plain <img> in <picture>: separate crops per window width; the Sanity CDN sizes them. */}
      <img
        src={last.src}
        srcSet={last.srcSet}
        sizes={last.sizes}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        className={`absolute inset-0 w-full h-full object-cover ${POSITION_CLASS} ${className}`}
        style={focal as CSSProperties}
        data-testid={testId}
      />
    </picture>
  )
}
