import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import NewsletterBarConditional from "@/components/NewsletterBarConditional";
import SmoothScroll from "@/components/SmoothScroll";
import LoadingScreen from "@/components/LoadingScreen";
import GlobalCursor from "@/components/GlobalCursor";
import { CartProvider } from "@/components/shop/CartProvider";
import { GraphicsCapabilityProvider } from "@/lib/GraphicsCapabilityContext";
import CartTrigger from "@/components/shop/CartTrigger";
import CartDrawer from "@/components/shop/CartDrawer";
import TestModeBanner from "@/components/shop/TestModeBanner";
import { TestModeProvider } from "@/components/shop/TestModeContext";
import { getPaymentMarks, isVerificationMode } from "@/lib/shop/shopMode";
import { headers } from "next/headers";
import { sanityFetch } from "@/sanity/client";
import { siteSettingsQuery, navigationQuery } from "@/sanity/queries";

/**
 * TEST-ONLY banner (HA-3.11): `next dev` with SHOP_TEST_FIXTURES=1 and the request header
 * `x-ha-shop-fixture: test-mode-banner`. Looks only — SHOP_MODE and the checkout gate are not
 * touched. `next build` inlines NODE_ENV='production', so builds drop the branch (as in /sklep).
 */
async function showTestModeBanner(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production" && process.env.SHOP_TEST_FIXTURES === "1") {
    if ((await headers()).get("x-ha-shop-fixture") === "test-mode-banner") return true;
  }
  return isVerificationMode();
}

export default async function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const testMode = await showTestModeBanner();
  let siteSettings = null;
  let navLinks: { href: string; label: string }[] | undefined = undefined;

  try {
    const [settings, navData] = await Promise.all([
      sanityFetch<{
        companyName?: string; nip?: string; regon?: string; koncesja?: string;
        krs?: string; ncage?: string; duns?: string; bdo?: string; uei?: string;
        adresSiedziby?: string; adresSklep?: string;
        emailRD?: string; emailB2G?: string; emailHandel?: string; emailBiuro?: string;
        facebookUrl?: string; instagramUrl?: string; lat?: number; lng?: number;
        logo?: string; telefon?: string;
      }>({ query: siteSettingsQuery }),
      sanityFetch<{ links?: { href: string; label: string }[] }>({ query: navigationQuery }),
    ]);
    siteSettings = settings;
    navLinks = navData?.links;
  } catch {}

  return (
    <CartProvider>
      <TestModeProvider value={testMode}>
      <GraphicsCapabilityProvider>
        <LoadingScreen />
        <SmoothScroll />
        <div className="grain" />
        <div className="lines-grid" />
        <GlobalCursor />
        <Nav navLinks={navLinks} logo={siteSettings?.logo ?? undefined} />
        {children}
        <NewsletterBarConditional />
        <Footer navLinks={navLinks} siteSettings={siteSettings} paymentMarks={getPaymentMarks()} />
        <CartTrigger testMode={testMode} />
        {/* HA-3.16: one drawer for the whole site — wherever the „Koszyk” button shows, it opens. */}
        <CartDrawer />
        {testMode && <TestModeBanner />}
      </GraphicsCapabilityProvider>
      </TestModeProvider>
    </CartProvider>
  );
}
