import Link from 'next/link';
import '@/styles/comms.css';
import { Shell, TelegramButton } from '@/components/site';
import { termsData } from '@/server/terms';
import { meta } from './content';
import { RULES, type LegalDoc } from './legal';

/** Text with links written as [label](/path); the app reads the same spelling. */
export function MdText({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]]+\]\([^)\s]+\))/).map((x, i) => {
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(x);
    return m ? (m[2]!.startsWith('/') ? <Link key={i} href={m[2]!}>{m[1]}</Link> : <a key={i} href={m[2]} rel="noopener">{m[1]}</a>) : x;
  })}</>;
}
export function Facts({ rows }: { rows: ReadonlyArray<{ label: string; value: string; note?: string }> }) {
  return <table className="facts"><tbody>{rows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.value}{r.note && <small>{r.note}</small>}</td></tr>)}</tbody></table>;
}
export function LegalBody({ doc }: { doc: LegalDoc }) {
  return (<>
    <p className="kicker">{doc.kicker}</p><h1>{doc.h1 ?? doc.title}</h1>
    {doc.lead && <p className="lead">{doc.lead}</p>}
    <div className="doc">{doc.sections.map((s) => <section key={s.h}><h2>{s.h}</h2>
      {s.p?.map((p) => <p key={p}><MdText text={p} /></p>)}
      {s.rows?.length ? <Facts rows={s.rows} /> : null}
      {s.list?.length ? <ul>{s.list.map((x) => <li key={x}><MdText text={x} /></li>)}</ul> : null}</section>)}</div>
  </>);
}
export const rulesMeta = (path: string) => meta({ title: RULES[path]!.title, path, description: RULES[path]!.description });
/** A page written from the live rules of the card. */
export async function RulesPage({ path }: { path: string }) {
  const r = RULES[path]!, t = await termsData(), doc = t && r.doc(t);
  return (
    <Shell path={path} trail={[['Home', '/'], [r.name]]}>
      <div className="wrap narrow page">
        {doc ? <LegalBody doc={doc} /> : <><h1>{r.name}</h1><div className="card"><h2>This page is loading slowly</h2><p>Try again in a minute, or ask in the bot.</p></div></>}
        <p className="row" style={{ marginTop: 32 }}>{doc?.cta && <Link className="btn" href={doc.cta.path}>{doc.cta.label}</Link>}<TelegramButton from={path} label="Ask the bot" /></p>
      </div>
    </Shell>
  );
}
