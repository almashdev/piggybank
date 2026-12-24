import localFont from 'next/font/local';

/** The display face of the public site: Bricolage Grotesque, extra bold (SIL Open Font Licence, src/styles/bricolage-LICENSE.txt).
 *  Headings only; everything else uses the phone's own font. */
export const display = localFont({ src: '../styles/bricolage-800.woff2', weight: '800', style: 'normal', display: 'swap', variable: '--ff-head', fallback: ['system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'] });
