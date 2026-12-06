import { StaleBuildListener } from '@/lib/client-error/Recover';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import '@kit/search/search.css';
import '@kit/whatsnew/whatsnew.css';
import '@kit/ui/button-motion.css';
import { ButtonMotion } from '@kit/ui/button-motion.tsx';
import { ORIGIN } from '@/lib/site';
import { DomGuard } from '@/lib/client-error/DomGuard';
import { searchVerification } from '@kit/seo/verification.ts';

export const metadata: Metadata = { metadataBase: new URL(ORIGIN), verification: searchVerification(process.env), title: { default: 'PiggyBank', template: '%s' }, icons: { icon: '/icon.svg' } };
export const viewport: Viewport = { themeColor: '#0b0b10', width: 'device-width', initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><head><DomGuard /></head><body>{children}<StaleBuildListener /><ButtonMotion /></body></html>);
}
