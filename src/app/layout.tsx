import { StaleBuildListener } from '@/lib/client-error/Recover';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import '@almash/kit/src/search/search.css';
import '@almash/kit/src/whatsnew/whatsnew.css';
import '@almash/kit/src/ui/button-motion.css';
import '@almash/kit/select/select.css';
import '@almash/kit/src/ui/pill.css';
import '@almash/kit/site-menu/site-menu.css';
import '@almash/kit/data-checks/data-checks.css';
import { ButtonMotion } from '@almash/kit/src/ui/button-motion.tsx';
import { SelectSearch } from '@almash/kit/select';
import { Amounts } from '@/components/amounts';
import { ORIGIN } from '@/lib/site';
import { DomGuard } from '@/lib/client-error/DomGuard';
import { searchVerification } from '@almash/kit/src/seo/verification.ts';

export const metadata: Metadata = { metadataBase: new URL(ORIGIN), verification: searchVerification(process.env), title: { default: 'PiggyBank', template: '%s' }, manifest: '/manifest.webmanifest', icons: { icon: [{ url: '/favicon.ico', sizes: '48x48' }, { url: '/icon.svg', type: 'image/svg+xml' }], apple: '/apple-touch-icon.png' } };
export const viewport: Viewport = { themeColor: '#0b0b10', width: 'device-width', initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><head><DomGuard /></head><body>{children}<StaleBuildListener /><Amounts /><ButtonMotion /><SelectSearch /></body></html>);
}
