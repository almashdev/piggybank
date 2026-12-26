import { useEffect } from 'react';
import type { Block as Part } from '../../blocks';
import { useNav } from '../../nav';
import { Page } from '../admin/kit';
import { BlockView } from '../public/BlockRenderer';
import { Gate, inv } from './state';

// One document written on the site, with the same words as its page there.
function Read({ slug }: { slug: string }) {
  const { title } = useNav();
  return <Page load={() => inv<{ title: string; blocks: Part[] }>('/investor/read', { slug })} deps={[slug]} empty={{ title: 'That document was not found' }} blocks={(d) => [
    { id: 'title', node: <Title text={d.title} set={title} /> }, ...d.blocks.map((b, i) => ({ id: String(i), find: JSON.stringify(b), node: <BlockView b={b} path={`/investor/read/${slug}`} /> }))]} />;
}
/** The name of the document goes in the bar at the top. */
export function Title({ text, set }: { text: string; set: (t: string) => void }) { useEffect(() => { set(text); }, [text, set]); return null; }
export function InvestorRead({ slug }: { slug: string }) { return <Gate><Read slug={slug} /></Gate>; }
