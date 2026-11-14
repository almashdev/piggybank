import { StaleBuildListener } from '@/lib/client-error/Recover';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ORIGIN } from '@/lib/site';

export const metadata: Metadata = { metadataBase: new URL(ORIGIN), title: { default: 'PiggyBank', template: '%s' }, icons: { icon: '/icon.svg' } };
export const viewport: Viewport = { themeColor: '#0b0b10', width: 'device-width', initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}<StaleBuildListener /></body></html>);
}
