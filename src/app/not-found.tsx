// Root fallback only: unknown URLs are caught by (main)/[...notFound] and get the 404 inside the
// site layout (menu + footer). This replaces Next's English default for anything that still
// reaches the root boundary (HA-3.18).
export { default, metadata } from "./(main)/not-found";
