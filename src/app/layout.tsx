import type { Metadata } from "next";
import { Outfit, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import CookiesBanner from "@/components/CookiesBanner";
import { siteUrl } from "@/lib/siteUrl";
import { DEFAULT_EMAILS } from "@/lib/siteDefaults";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  // latin-ext: Polish letters (ą, ę, ł, ż …) in the mono labels would otherwise fall back per glyph.
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
});

// SITE_URL is read when the page renders — for prerendered pages that is `next build`.
const BASE_URL = siteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: {
    default: "HYDRA ARMS — Zaawansowana Inżynieria Obronna",
    template: "%s | HYDRA ARMS",
  },
  description:
    "Interdyscyplinarny ośrodek inżynieryjny specjalizujący się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego.",
  robots: { index: true, follow: true },
  alternates: { canonical: BASE_URL },
  openGraph: {
    type: "website",
    locale: "pl_PL",
    url: BASE_URL,
    siteName: "HYDRA ARMS",
    title: "HYDRA ARMS — Zaawansowana Inżynieria Obronna",
    description:
      "Interdyscyplinarny ośrodek inżynieryjny specjalizujący się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego.",
    images: [{ url: "/og-default.jpg", width: 1200, height: 630, alt: "HYDRA ARMS" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "HYDRA ARMS — Zaawansowana Inżynieria Obronna",
    description:
      "Interdyscyplinarny ośrodek inżynieryjny specjalizujący się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego.",
    images: ["/og-default.jpg"],
  },
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "HYDRA ARMS Sp. z o.o.",
  url: BASE_URL,
  logo: `${BASE_URL}/logo.png`,
  description:
    "Interdyscyplinarny ośrodek inżynieryjny specjalizujący się w projektowaniu, wytwarzaniu oraz obrocie zaawansowanymi rozwiązaniami dla sektora obronnego.",
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer service",
    email: DEFAULT_EMAILS.biuro,
    availableLanguage: ["Polish"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl" className={`${outfit.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Preload hero poster so it paints before the loading screen finishes — drives LCP */}
        <link rel="preload" as="image" href="/video/hero-poster.jpg" fetchPriority="high" />
        {/* Synchronously hide cookie banner for returning visitors before first paint */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem('hydra_cookie_consent'))document.documentElement.setAttribute('data-cookies-ok','1')}catch(e){}` }} />
      </head>
      <body
        className="antialiased"
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        {children}
        <CookiesBanner />
      </body>
    </html>
  );
}
