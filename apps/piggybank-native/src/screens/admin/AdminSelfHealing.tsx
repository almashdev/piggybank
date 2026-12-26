import { Row } from '../../ui/ui';
import { when } from '../../admin-form';
import { Act, Form, Page, Section, rd } from './kit';

// Self-healing: what the site fixed by itself, what it could not (first), the fix library, the server's last report and the real errors of the last days.
interface Inc { id: string; number: number; title: string; detail: string | null; status: 'open' | 'healing' | 'healed' | 'escalated'; money: boolean; last_seen: string; attempts: number; healed_at: string | null; healed_by: string | null; escalation_reason: string | null; resolution_note: string | null;
  tried: Array<{ at: string; action: string; playbook: string | null; result: string; verified: boolean | null }> }
interface Pb { id: string; title: string; action_label: string; enabled: boolean; successes: number; failures: number; disabled_reason: string | null }
interface Heal { counts: { open: number; escalated: number; healed_7d: number; healed_by_playbook_7d: number; attempts_7d: number }; incidents: Inc[]; playbooks: Pb[]; actions: Array<{ key: string; label: string }>;
  server: { reported_at: string | null; web_tag: string | null; web_health: string | null; disk_pct: number | null; cert_days: number | null }; note: string;
  crawlers?: { day: Array<{ engine: string; hits: number; e5xx: number; slow: number; avg_ms: number }>; failing: Array<{ path: string; status: number; count: number; last: string }> } }
interface Err { signature: string; kind: string; message: string; count: number; pages: string[]; last_at: string }
const tried = (i: Inc) => (i.tried.length ? i.tried.map((t) => `${when(t.at)}: ${t.playbook ?? t.action} (${t.verified ? 'cleared' : t.verified === false ? 'did not clear' : t.result})`).join('\n') : 'Nothing tried yet.');
export function AdminSelfHealing() {
  return <Page load={async () => { const [h, e] = await Promise.all([rd<Heal>('self_healing'), rd<Err[]>('site_errors')]); if (!h.ok) return h; if (!e.ok) return e; return { ok: true as const, data: { h: h.data, e: e.data } }; }} empty={{ title: 'Nothing yet' }}
    blocks={({ h, e }, reload) => {
      const c = h.counts, needs = h.incidents.filter((i) => i.status === 'escalated'), fixing = h.incidents.filter((i) => i.status === 'open' || i.status === 'healing'), fixed = h.incidents.filter((i) => i.status === 'healed');
      return [
        { id: 'intro', node: <Section title="Self-healing" hint={`The site fixes its own problems from this library of fixes. What it cannot fix is listed first, with what was tried. Money is never fixed automatically. ${c.escalated} need you, ${c.open} being fixed, ${c.healed_7d} fixed this week (${c.healed_by_playbook_7d} by a fix), ${c.attempts_7d} fixes run this week.`} /> },
        ...(needs.length ? needs.map((i) => ({ id: `n-${i.id}`, find: i.title, node: (
          <Section title={`Needs you: #${i.number} ${i.title}${i.money ? ' (money)' : ''}`} hint={`${i.escalation_reason ?? ''}${i.detail ? `\n${i.detail}` : ''}\n${tried(i)}`}>
            <Form fields={[{ key: 'note', label: 'What fixed it', required: true }]} name="heal_resolve" set={{ incident: i.id }} submit="Resolve" done="Resolved." onDone={reload} />
            {i.money ? null : <Form fields={[{ key: 'action', label: 'Fix to run next time', kind: 'select', options: h.actions.map((a) => [a.key, a.label] as [string, string]), required: true }]} name="heal_save_fix" set={{ incident: i.id }} submit="Save as fix" done="Saved to the fix library and resolved." onDone={reload} />}
          </Section>) })) : [{ id: 'nn', node: <Section title="Needs you" hint="Nothing. Every problem this week cleared by itself or with a fix." /> }]),
        { id: 'fixing-h', node: <Section title="Being fixed" hint={fixing.length ? undefined : 'Nothing right now.'} /> },
        ...fixing.map((i) => ({ id: `f-${i.id}`, find: i.title, node: <Row title={`#${i.number} ${i.title}`} detail={`${i.attempts} tried, last seen ${when(i.last_seen)}`} /> })),
        { id: 'fixed-h', node: <Section title="Fixed in the last 7 days" hint={fixed.length ? undefined : 'Nothing needed fixing.'} /> },
        ...fixed.map((i) => ({ id: `d-${i.id}`, find: i.title, node: <Row title={`#${i.number} ${i.title}`} detail={`${i.healed_by === 'playbook' ? 'by a fix' : i.healed_by === 'staff' ? `by an Admin: ${i.resolution_note ?? ''}` : 'cleared by itself'}, ${when(i.healed_at)}`} /> })),
        { id: 'lib-h', node: <Section title="Fix library" /> },
        ...h.playbooks.map((p) => ({ id: `p-${p.id}`, find: p.title, node: <Section title={p.title} hint={`${p.action_label}; ${p.successes} fixed, ${p.failures} failed${p.disabled_reason ? `; ${p.disabled_reason}` : ''}`}><Act title={p.enabled ? 'Switch off' : 'Switch on'} name="heal_toggle" p={{ id: p.id, enabled: !p.enabled }} done={p.enabled ? 'Switched off.' : 'Switched on.'} onDone={reload} /></Section> })),
        ...(h.crawlers ? [{ id: 'crawl', node: <Section title="Search engine crawlers (24 hours)" hint={h.crawlers.day.map((d) => `${d.engine === 'google' ? 'Googlebot' : 'Bingbot'}: ${d.hits} visits, ${d.avg_ms} ms on average, ${d.e5xx} server errors, ${d.slow} slow`).join('\n') || 'No crawler visit reached the server in the last 24 hours.'} /> }] : []),
        { id: 'server', node: <Section title="The server" hint={h.server.reported_at ? `Last report ${when(h.server.reported_at)}: build ${h.server.web_tag ?? 'unknown'}, ${h.server.web_health ?? 'health unknown'}, disk ${h.server.disk_pct ?? '?'}% used, certificate ${h.server.cert_days ?? '?'} days left. ${h.note}` : `The heal agent on the server has not reported yet. Server fixes wait until it does. ${h.note}`} /> },
        { id: 'err-h', node: <Section title="Site errors, last 3 days" hint="Real errors of the code of this site, with no names, addresses or numbers. Each kind has one quiet To do." /> },
        ...(e.length ? e.map((x) => ({ id: `e-${x.signature}`, find: `${x.kind} ${x.message}`, node: <Row title={`${x.kind}: ${x.message}`} detail={`${x.count} times, last ${when(x.last_at)}, ${x.pages.join(', ')}`} /> })) : [{ id: 'noe', node: <Row title="No errors in the last 3 days." /> }])];
    }} />;
}
