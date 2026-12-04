/**
 * Slide-count rule of the shop hero slider (HA-2.44). Pure — no Sanity imports — so the
 * schema uses it as its validation and `npm run test:unit` tests it directly.
 */
export const HERO_SLIDES_MIN = 2
export const HERO_SLIDES_MAX = 3

/** Sanity `Rule.custom` contract: true when valid, otherwise the message shown in Studio. */
export function heroSlideCountRule(slides: readonly unknown[] | undefined | null): true | string {
  const n = slides?.length ?? 0
  if (n >= HERO_SLIDES_MIN && n <= HERO_SLIDES_MAX) return true
  return `Slider musi mieć od ${HERO_SLIDES_MIN} do ${HERO_SLIDES_MAX} slajdów (teraz: ${n}).`
}
