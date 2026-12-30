import type { Metadata } from 'next';
import { Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
  fallback: ['Arial Narrow', 'Impact', 'sans-serif'],
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://meridian-tau-snowy.vercel.app';
const description =
  'A procedural 3D tactical first-person shooter with multi-angle Ocular Rig cameras, interactive Gunsmith, Scorestreaks, Fracture Protocol wave survival, and smart bot combat.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'MERIDIAN // STATIC LINE',
  description,
  alternates: { canonical: '/' },
  openGraph: {
    title: 'MERIDIAN // STATIC LINE',
    description,
    type: 'website',
    url: '/',
    siteName: 'MERIDIAN // STATIC LINE',
    images: [
      {
        url: '/social-preview.png',
        width: 1280,
        height: 640,
        alt: 'MERIDIAN // STATIC LINE lobby screen',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MERIDIAN // STATIC LINE',
    description,
    images: ['/social-preview.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="bg-[#090C11] text-slate-100 antialiased overflow-hidden select-none" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
