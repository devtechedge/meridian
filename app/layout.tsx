import type { Metadata } from 'next';
import { Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'MERIDIAN // STATIC LINE',
  description: 'A procedural 3D tactical first-person shooter with multi-angle Ocular Rig cameras, interactive Gunsmith, Scorestreaks, Fracture Protocol wave survival, and smart bot combat.',
  openGraph: {
    title: 'MERIDIAN // STATIC LINE',
    description: 'A procedural 3D tactical first-person shooter with multi-angle Ocular Rig cameras, interactive Gunsmith, Scorestreaks, Fracture Protocol wave survival, and smart bot combat.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MERIDIAN // STATIC LINE',
    description: 'A procedural 3D tactical first-person shooter with multi-angle Ocular Rig cameras, interactive Gunsmith, Scorestreaks, Fracture Protocol wave survival, and smart bot combat.',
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
