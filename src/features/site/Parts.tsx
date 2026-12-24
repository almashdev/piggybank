import type { ReactNode } from 'react';
import { TelegramButton } from '@/components/site';
import { CardArt } from './hero/CardArt';

/** The card as a picture. */
export const StillCard = ({ tier, name, serial }: { tier: string; name: string; serial?: string | null }) => <span className="pc pc--still" aria-hidden="true"><span className="pc-body"><CardArt tier={tier} name={name} serial={serial} /></span></span>;
export const Steps = ({ items }: { items: ReadonlyArray<{ title: string; body: string }> }) => <ol className="steps3">{items.map((x, i) => <li key={x.title}><span className="steps3-n">{i + 1}</span><h3>{x.title}</h3><p>{x.body}</p></li>)}</ol>;
export const Band = ({ title, text, children, tone }: { title: string; text?: ReactNode; children: ReactNode; tone?: 'end' | 'glow' }) => <section className={`band${tone ? ` band--${tone}` : ''}`}><div className="wrap"><div className="sec-head"><h2>{title}</h2>{text && <p>{text}</p>}</div>{children}</div></section>;
/** The top of a product page: the words on one side, the picture on the other. */
export const Top = ({ h1, lead, from, cta, children, more }: { h1: string; lead: string; from: string; cta: string; children?: ReactNode; more?: ReactNode }) => (
  <section className="top"><div className={`wrap${children ? ' split' : ''}`}><div className="sec-head"><h1>{h1}</h1><p className="lead">{lead}</p>{more}<div className="row"><TelegramButton from={from} label={cta} /></div></div>{children}</div></section>
);
