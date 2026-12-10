import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';
import { SnapshotProvider } from '@/components/providers/snapshot-provider';
import { CartProvider } from '@/components/providers/cart-provider';
import { ToastProvider } from '@/components/providers/toast-provider';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'DineLoop — QR Ordering & Restaurant Operations',
  description: 'DineLoop QR ordering, live kitchen coordination, and restaurant management platform.',
};

// Applies the saved appearance and brand before hydration so there is no flash.
const themeInit = [
  "(function(){try{",
  "var d=document.documentElement;",
  "var m=localStorage.getItem('tf_theme');",
  "var dark=m==='dark'||(m!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);",
  "d.dataset.theme=dark?'dark':'light';",
  "var b=localStorage.getItem('tf_brand');",
  "if(b)d.dataset.brand=b;",
  "}catch(e){}})();",
].join('');

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={manrope.variable} data-theme="light" data-brand="neutral" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <SnapshotProvider>
          <CartProvider>
            <ToastProvider>{children}</ToastProvider>
          </CartProvider>
        </SnapshotProvider>
      </body>
    </html>
  );
}
