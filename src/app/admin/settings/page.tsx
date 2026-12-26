import '@almash/kit/src/learn/learn.css';
import Link from 'next/link';
import { AdminEmailRules, type EmailRuleRow } from '@almash/kit/src/ui/AdminEmailRules.tsx';
import { Do, Head } from '@/features/portal/ui';
import { SettingsForm } from '@/features/portal/SettingsForm';
import { title, type Setting } from '@/features/portal/setting-field';
import { read } from '@/lib/server/session';
import { emailRuleSet } from '@/server/actions/heal';

interface W { kind: string; points: number; label: string }
const EXTRA: Array<[string, string]> = [['_emails', 'Emails to Admins'], ['_interest', 'Lead interest points']];
export default async function Page({ searchParams }: { searchParams: Promise<{ group?: string; q?: string }> }) {
  const sp = await searchParams, q = (sp.q ?? '').trim().slice(0, 80), rows = await read<Setting[]>('admin', 'settings');
  const groups = [...new Set(rows.map((r) => r.grp))], group = groups.includes(sp.group ?? '') || EXTRA.some(([k]) => k === sp.group) ? sp.group! : groups[0]!;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = q ? rows.filter((r) => words.every((w) => `${r.label} ${r.key} ${r.key.replace(/_/g, ' ')} ${r.grp}`.toLowerCase().includes(w))) : rows.filter((r) => r.grp === group);
  const key = q ? `q:${q}` : group;
  return (<>
    <Head title="Settings" purpose="Wording, switches and limits. Change what you need, then save once." more="Every change is in the audit log. A setting that moves money or guards it waits for a second Admin first (Cards, Approvals)." topics={['settings']} />
    <form action="/admin/settings" method="get" role="search" className="dl__bar"><label className="dl__q"><span className="label">Search settings</span><input className="input" type="search" name="q" defaultValue={q} maxLength={80} /></label><button className="btn btn--sm" type="submit">Search</button>{q && <Link className="btn btn--sm" href="/admin/settings">Clear</Link>}</form>
    <div className="setpage">
      {!q && <form action="/admin/settings" method="get" className="setpick"><label className="label" htmlFor="sg">Group</label><select className="input" id="sg" name="group" defaultValue={group} key={group}>{groups.map((g) => <option key={g} value={g}>{title(g)}</option>)}{EXTRA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn btn--sm" type="submit">Open group</button></form>}
      <nav className="setnav" aria-label="Groups">{groups.map((g) => <Link key={g} href={`/admin/settings?group=${g}`} aria-current={!q && g === group ? 'page' : undefined}>{title(g)} <span className="hint">{rows.filter((r) => r.grp === g).length}</span></Link>)}{EXTRA.map(([k, l]) => <Link key={k} href={`/admin/settings?group=${k}`} aria-current={!q && k === group ? 'page' : undefined}>{l}</Link>)}</nav>
      <section aria-label={q ? 'Results' : 'Settings of this group'}>
        {!q && group === '_emails' ? <AdminEmailRules rows={await read<EmailRuleRow[]>('admin', 'email_rules')} set={emailRuleSet} />
          : !q && group === '_interest' ? <><h2>Lead interest points</h2><p className="hint">Points per action. The newest three of each kind count, and each loses half its worth after the hours set in Leads. Hot at 60, warm at 30.</p><div className="sets sets--points">
            {(await read<W[]>('admin', 'signal_weights')).map((w) => <Do key={w.kind} tier="admin" name="signal_weight_set" path="/admin/settings" set={{ kind: w.kind }} submit="Save" done="Saved."><label className="label" htmlFor={`w-${w.kind}`}>{w.label}</label><input className="input" id={`w-${w.kind}`} name="n:points" type="number" min={0} max={100} defaultValue={w.points} required /></Do>)}</div></>
          : <><h2>{q ? `${found.length} found for "${q}"` : title(group)}</h2>{found.length ? <SettingsForm key={key} rows={found} /> : <p className="empty">No setting matches. Try one word, for example fee or bot.</p>}</>}
      </section>
    </div>
  </>);
}
