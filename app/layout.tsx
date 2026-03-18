import type {Metadata} from 'next';
import { Noto_Sans_Bengali } from 'next/font/google';
import './globals.css'; // Global styles

const notoSansBengali = Noto_Sans_Bengali({
  weight: ['400', '500', '700'],
  subsets: ['bengali'],
  variable: '--font-bengali'
});

export const metadata: Metadata = {
  title: 'Bangla Manga Sync Pro',
  description: 'Create high-quality manga explanation videos in Bangla',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en">
      <body className={`${notoSansBengali.variable}`} suppressHydrationWarning>{children}</body>
    </html>
  );
}
