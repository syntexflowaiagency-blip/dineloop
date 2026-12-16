import { notFound } from 'next/navigation';
import { DemoEntryPage } from '@/components/demo/demo-entry-page';
import { isDemoEntryAllowed } from '@/lib/auth/demo-mode';

export const dynamic = 'force-dynamic';

export default function DemoPage() {
  if (
    !isDemoEntryAllowed({
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
    })
  ) {
    notFound();
  }

  return <DemoEntryPage />;
}
