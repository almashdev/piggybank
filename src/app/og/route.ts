import { ImageResponse } from 'next/og';
import { ogHandler } from '@almash/kit/src/seo/og.ts';

export const dynamic = 'force-dynamic';
// The share image: a PNG card in the brand colours (1200 by 630) with the logo. Chat apps do not show an SVG.
export const GET = ogHandler({ ImageResponse, brand: 'PiggyBank', style: { background: '#0b0b10', foreground: '#f4f3f7', accent: '#ff4fa3' }, logo: { file: 'icon.svg', width: 96, height: 96, name: true } });
