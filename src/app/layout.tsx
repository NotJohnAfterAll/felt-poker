import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FELT — Live Poker Chip & Pot Companion',
  description:
    'Zero-interruption real-time poker betting and side-pot tracker for live home games.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0B0E11',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-[100dvh] bg-[#12080A] text-[#FDF4E3] antialiased selection:bg-[#FF9F1C]/30 selection:text-[#FFE2A8]">
        {children}
      </body>
    </html>
  );
}
