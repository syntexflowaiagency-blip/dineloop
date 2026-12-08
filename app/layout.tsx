import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import { SnapshotProvider } from '@/components/providers/snapshot-provider';
import { CartProvider } from '@/components/providers/cart-provider';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TableFlow — Restaurant table service',
  description: 'A demo restaurant ordering and operations platform.',
};

// Applies the saved light/dark preference before hydration so there is no flash.
const themeInit = "try{var t=localStorage.getItem('tf_theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={manrope.variable} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <SnapshotProvider>
          <CartProvider>{children}</CartProvider>
        </SnapshotProvider>
      </body>
    </html>
  );
}
