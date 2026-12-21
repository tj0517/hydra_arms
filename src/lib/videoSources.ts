// Videos in public/video that also have a .webm next to the .mp4. Only these get a webm
// <source>; the others (hero-video, rain) used to request a missing .webm → 404 (HA-3.18, audit 29).
const WEBM_VARIANTS = new Set([
  "/video/aerial-view.mp4",
  "/video/hero-onas.mp4",
  "/video/hero-overflow.mp4",
  "/video/hero-uslugi.mp4",
  "/video/hero-wspolpraca.mp4",
]);

/** The .webm twin of a public/video .mp4, or null when there is none. */
export function webmFor(mp4: string): string | null {
  return WEBM_VARIANTS.has(mp4) ? mp4.replace(/\.mp4$/, ".webm") : null;
}
