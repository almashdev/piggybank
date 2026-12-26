import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, P, Pressy, Said, Sheet, askFirst, success } from './ui';
import { HIT, space, type, useTheme } from './theme';
import { Chip } from './PullActions';
import { Icon } from '../icons';
import { door } from '../session';

/** What can be done to the ticked rows: the same names and words as the website's bar (src/features/portal/bulk.tsx). */
export interface BulkChoice { act: string; label: string; with?: Record<string, string>; ask?: string }
export interface PickRow { id: string; title: string; detail?: string; /** all of its words, however long: what is approved is read first */ full?: boolean; /** what is sent for the row besides its id */ send?: Record<string, unknown> }
/** A tick is for the row as it was read: when what is sent for it changes meanwhile (a new text), the tick is gone. */
const key = (r: PickRow) => `${r.id}${JSON.stringify(r.send ?? '')}`;
/** The database takes this many at a time. */
const MOST = 100;

/** Tick several rows and do one thing to all of them. The database runs each row on its own and says why one was refused. */
export function PickMany({ open, onClose, title, rows, choices, onDone }: { open: boolean; onClose: () => void; title: string; rows: PickRow[]; choices: BulkChoice[]; onDone: () => void }) {
  const { c } = useTheme();
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = rows.slice(0, MOST), picked = shown.filter((r) => on.has(key(r))), n = picked.length, all = n > 0 && n === shown.length;
  const close = () => { setOn(new Set()); setMsg(null); onClose(); };
  const run = async (b: BulkChoice) => {
    const words = b.label.replace('{n}', String(n));
    if (b.ask && !(await askFirst({ title: words, body: b.ask.replace('{n}', String(n)), yes: words }))) return;
    setBusy(true); setMsg(null);
    const r = await door.do<{ done: number; refused: Array<{ id: string; why: string }> }>('staff', 'bulk', { act: b.act, with: b.with ?? {}, items: picked.map((x) => ({ ...x.send, id: x.id })) });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    const why = [...new Set(r.data.refused.map((x) => x.why))].slice(0, 3).join(' ');
    if (r.data.done) { success(); setOn(new Set(picked.filter((p) => r.data.refused.some((x) => x.id === p.id)).map(key))); onDone(); }
    setMsg(!r.data.done ? { ok: false, text: `None were done. ${why}` } : { ok: true, text: r.data.refused.length ? `${r.data.done} done, ${r.data.refused.length} not: ${why}` : `${r.data.done} done.` });
  };
  return (
    <Sheet open={open} onClose={close} title={title} foot={<View style={{ gap: space.s }}>
      {msg ? <Said ok={msg.ok}>{msg.text}</Said> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{choices.map((b, i) => <Button key={b.label} kind={i ? 'quiet' : 'primary'} title={b.label.replace(n ? '{n}' : / ?\{n\}/, n ? String(n) : '')} disabled={!n} busy={busy} onPress={() => run(b)} />)}</View>
    </View>}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.m }}>
        <Chip role="checkbox" label="Select all" selected={all} onPress={() => setOn(all ? new Set() : new Set(shown.map(key)))} />
        <Text accessibilityLiveRegion="polite" style={{ color: c.text2, fontSize: type.small }}>{`${n} of ${shown.length} selected`}</Text>
      </View>
      {rows.length > MOST ? <P quiet>{`These are the first ${MOST} of ${rows.length}. The rest follow when these are done.`}</P> : null}
      {shown.length ? shown.map((r) => { const y = on.has(key(r)); return (
        <Pressy key={r.id} role="checkbox" selected={y} label={[r.title, r.detail].filter(Boolean).join(', ')} onPress={() => setOn((o) => { const s = new Set(o); if (!s.delete(key(r))) s.add(key(r)); return s; })}>
          <View style={{ flexDirection: 'row', alignItems: r.full ? 'flex-start' : 'center', gap: space.m, minHeight: HIT + 8, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: y ? c.ink : c.text2, backgroundColor: y ? c.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{y ? <Icon name="check" size={16} color={c.onInk} /> : null}</View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ color: c.text, fontSize: type.body, fontWeight: '600' }}>{r.title}</Text>{r.detail ? <Text numberOfLines={r.full ? undefined : 3} style={{ color: c.text2, fontSize: type.small, lineHeight: 18 }}>{r.detail}</Text> : null}</View>
          </View>
        </Pressy>); }) : <P quiet>Nothing to select here.</P>}
    </Sheet>
  );
}
