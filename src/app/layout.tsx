import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LegalReacceptanceBanner from "@/components/legal/LegalReacceptanceBanner";
import WebPushRegistrar from "@/components/WebPushRegistrar";
import WebNotificationMonitor from "@/components/WebNotificationMonitor";
import { AuthProvider } from "@/context/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://ilestays.ng"),
  title: {
    default: "Ilé | Your Home Away From Home",
    template: "%s | Ilé",
  },
  description:
    "Find quality short-stay apartments in Abuja and Lagos, selected to help you feel at home wherever you go. Stay. Relax. Belong.",
  keywords: [
    "Abuja shortlet",
    "Lagos shortlet",
    "Maitama shortlet",
    "Ikoyi stays",
    "Victoria Island serviced apartment",
    "Lekki shortlet",
    "short-stay apartments Abuja",
    "short-stay apartments Lagos",
    "Ilé stays",
  ],
  authors: [{ name: "Ilé" }],
  creator: "Ilé",
  publisher: "Ilé",
  icons: {
    icon: [
      { url: "/brand/ile-logo.png", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: "/brand/ile-logo.png", sizes: "180x180" }],
  },
  alternates: {
    canonical: "https://ilestays.ng",
  },
  openGraph: {
    title: "Ilé | Your Home Away From Home",
    description:
      "Find quality short-stay apartments in Abuja and Lagos, selected to help you feel at home wherever you go.",
    url: "https://ilestays.ng",
    siteName: "Ilé",
    locale: "en_NG",
    type: "website",
    images: [
      {
        url: "/brand/ile-logo.png",
        width: 1200,
        height: 1200,
        alt: "Ilé — Your Home Away From Home",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ilé | Your Home Away From Home",
    description:
      "Find quality short-stay apartments in Abuja and Lagos, selected to help you feel at home wherever you go.",
    images: ["/brand/ile-logo.png"],
  },
  verification: {
    google: "googled59b53f63f4e67b9",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#171717] antialiased selection:bg-[#EDF3F0] selection:text-[#24483A]">
        <AuthProvider>
          <Navbar />
          <LegalReacceptanceBanner />
          <main className="flex-1">{children}</main>
          <Footer />
          <WebPushRegistrar />
          <WebNotificationMonitor />
        </AuthProvider>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "Organization",
                  "@id": "https://ilestays.ng/#organization",
                  name: "Ilé Hospitality Ltd.",
                  url: "https://ilestays.ng",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://ilestays.ng/logo.png",
                  },
                  contactPoint: {
                    "@type": "ContactPoint",
                    telephone: "+2340912202904",
                    contactType: "customer support",
                    email: "info@ilestays.ng",
                    availableLanguage: "English",
                  },
                  sameAs: [],
                },
                {
                  "@type": "WebSite",
                  "@id": "https://ilestays.ng/#website",
                  url: "https://ilestays.ng",
                  name: "Ilé",
                  description:
                    "Discover verified shortlet apartments and exceptional stays in Abuja and Lagos with Ilé.",
                  publisher: {
                    "@id": "https://ilestays.ng/#organization",
                  },
                  potentialAction: {
                    "@type": "SearchAction",
                    target: {
                      "@type": "EntryPoint",
                      urlTemplate: "https://ilestays.ng/search?q={search_term_string}",
                    },
                    "query-input": "required name=search_term_string",
                  },
                },
              ],
            }),
          }}
        />
      </body>
    </html>
  );
}
