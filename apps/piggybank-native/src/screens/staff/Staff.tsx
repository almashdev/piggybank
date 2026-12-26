import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, H2, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { KIND, SHOW, workWhen, type Work } from '../../desk';
import { Fold, Head, Page, Tabs, Tap, Tiles, useGo } from './kit';

type D = Record<'live' | 'visitors_today' | 'bot_clicks_today' | 'leads_new' | 'leads_hot' | 'leads_unowned' | 'unanswered' | 'todos' | 'alerts_unseen' | 'cases_late', number>;
const STEP = 30;

// Today: the website's working list. What waits for a person, in the database's order, each with its own button; the numbers are one press away.
export function Staff() {
  const go = useGo();
  const { staff } = useAuth();
  const { title } = useNav();
  const name = `Today${staff ? `, ${staff.name.split(' ')[0]}` : ''}`;
  useEffect(() => { title(name); }, [title, name]);
  const [show, setShow] = useState('');
  const [max, setMax] = useState(STEP);
  return (
    <Page<{ w: { total: number; rows: Work[] } | null; d: D | null }> topics={['leads', 'inbox', 'chat', 'support', 'cases', 'todos']} load={async () => {
      const [w, d] = await Promise.all([door.read<{ total: number; rows: Work[] }>('staff', 'work'), door.read<D>('staff', 'dashboard')]);
      return w.ok || d.ok ? { ok: true, data: { w: w.ok ? w.data : null, d: d.ok ? d.data : null } } : w;   // one failed read leaves a note, not an empty page
    }}>
      {({ w, d }, reload) => {
        const all = w?.rows ?? [], rows = all.filter((SHOW.find(([k]) => k === show) ?? SHOW[0]!)[2]);
        return (<>
          <Head title={name} purpose="What waits for a person: late first, then money, hot leads and the longest wait." />
          {w ? null : <Note kind="bad">The work list could not load just now. Try again in a moment; the rest of the portal works.</Note>}
          {d && d.cases_late > 0 ? <><Note kind="warn">{d.cases_late === 1 ? '1 case is late' : `${d.cases_late} cases are late`}</Note><Button title="Open the late cases" kind="quiet" onPress={() => go('/staff/cases?status=late')} /></> : null}
          <Tabs name="Filter" value={show} options={SHOW.map(([k, l, f]) => [k, `${l} ${all.filter(f).length}`] as [string, string])} onChange={(v) => { setShow(v); setMax(STEP); }} />
          {w && !rows.length ? <P quiet>{show ? 'Nothing here.' : 'Nothing is waiting. Every message is answered and every task is done.'}</P> : null}
          {rows.slice(0, max).map((x) => <Item key={x.kind + x.ref} x={x} reload={reload} />)}
          {rows.length > max ? <Button title={`Show ${Math.min(STEP, rows.length - max)} more`} kind="quiet" onPress={() => setMax(max + STEP)} /> : null}
          {w && w.total > all.length ? <P quiet>{`Showing the first ${all.length} of ${w.total}.`}</P> : null}
          {d ? <Fold title="Numbers">{(close) => {
            const to = (u: string) => () => { close(); go(u); };
            return <Tiles items={[
              { k: 'People waiting for a reply', v: d.unanswered, warn: d.unanswered > 0, onPress: to('/staff/inbox') },
              { k: 'New leads without an owner', v: d.leads_unowned, warn: d.leads_unowned > 0, onPress: to('/staff/leads?status=new&owner=none') },
              { k: 'Hot leads', v: d.leads_hot, onPress: to('/staff/leads?status=hot') }, { k: 'New leads', v: d.leads_new, onPress: to('/staff/leads?status=new') },
              { k: 'To-dos open', v: d.todos, onPress: to('/staff/todos') }, { k: 'Alerts not seen', v: d.alerts_unseen, onPress: to('/staff/alerts') },
              { k: 'Visitors on the site now', v: d.live, onPress: to('/staff/live-now') }, { k: 'Visitors today', v: d.visitors_today, onPress: to('/staff/visitors') },
              { k: 'Bot button clicks today', v: d.bot_clicks_today }
            ]} />;
          }}</Fold> : null}
        </>);
      }}
    </Page>
  );
}

function Item({ x, reload }: { x: Work; reload: () => void }) {
  const go = useGo();
  const todo = x.kind === 'todo', open = () => go(x.href);
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}><Badge kind="quiet">{KIND[x.kind] ?? x.kind}</Badge>{x.late ? <Badge kind="bad">Late</Badge> : null}{x.hot ? <Badge kind="bad">Hot</Badge> : null}</View>
      <H2>{todo ? x.line : x.who}</H2>
      {!todo && x.line ? <P>{x.line}</P> : null}
      <P quiet>{workWhen(x)}</P>
      {x.action === 'Claim' ? <><Tap title="Claim" name="lead_claim" set={{ id: x.ref }} done="Yours." kind="primary" onDone={reload} /><Button title="Open" kind="quiet" onPress={open} /></>
        : x.action === 'Done' ? <><Tap title="Done" name="todo_done" set={{ id: x.ref }} done="Done." kind="primary" onDone={reload} />{x.href !== '/staff/todos' ? <Button title="Open" kind="quiet" onPress={open} /> : null}</>
          : <Button title={x.action} onPress={open} />}
    </Card>
  );
}
