import type { BrandFacts } from './brand.ts';
import { renderEmail, type Vars } from './templates.ts';

/** The investor portal (kit) writes its three emails itself, in its own light layout. Read the facts back from its plain
 *  text part and render the email again with the one PiggyBank theme. The kit's text is: heading, paragraphs, the link. */
export interface KitMail { subject: string; html: string; text: string }
export function investorMail(m: KitMail, facts: BrandFacts): KitMail {
  const [, ...lines] = (m.text.split('\n\n--\n')[0] ?? '').split('\n\n');
  const link = lines[lines.length - 1] ?? '';
  if (!/^https?:\/\/\S+$/.test(link)) throw new Error('investor email: no link in the text part');
  const name = lines.find((l) => /^Hello .+,$/.test(l))?.replace(/^Hello (.+),$/, '$1') ?? '';
  const doc = lines.map((l) => l.match(/^([^:]+): (.+), version (\d+), updated (.+)\.$/)).find(Boolean);
  const [code, vars]: [string, Vars] = doc ? ['investor_document_updated', { name, section: doc[1], title: doc[2], version: doc[3], date: doc[4], link }]
    : name ? ['investor_invite', { name, link }] : ['investor_sign_in', { link }];
  const { subject, html, text } = renderEmail(code, vars, facts);
  return { subject, html, text };
}
