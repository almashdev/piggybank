import { useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { fit } from '@almash/kit/select/match';
import { HIT, radius, space, type, useTheme } from './theme';
import { Button, Field, Pressy, Row, Sheet } from './ui';
import { Icon } from '../icons';
import { label, today as torontoDay } from '../account';
import { addMonths, monthGrid, monthName, niceDate, splitStamp } from '../dates';

// Pickers in place of typed values: a choice from a list (with a search box when it is long), a day from a month grid, and a day with a time.
/** A plain code word shown as it is stored ("contacted") reads as a word: "Contacted". */
const said = ([v, l]: [string, string]) => (v === l && /^[a-z][a-z_ ]*$/.test(l) ? label(l) : l);

export function PickField({ label: name, value, options, onChange, placeholder = 'Choose' }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void; placeholder?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = options.find(([v]) => v === value), now = cur ? said(cur) : placeholder;
  const shown = fit(options, q, ([v, l]) => (v === l ? said([v, l]) : `${l} ${v}`));
  const close = () => { setOpen(false); setQ(''); };
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ fontSize: type.small, fontWeight: '600', color: c.text2 }}>{name}</Text>
      <Box label={`${name}: ${now}`} text={now} onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={close} title={name}>
        {options.length > 5 ? <Field label="Search" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" /> : null}
        <FlatList keyboardShouldPersistTaps="handled" scrollEnabled={false} data={shown} keyExtractor={([v]) => v || 'none'} initialNumToRender={40} renderItem={({ item: [v, l] }) => <Row title={said([v, l])} trailing={v === value ? 'Chosen' : undefined} onPress={() => { onChange(v); close(); }} />} />
      </Sheet>
    </View>
  );
}
function Box({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressy onPress={onPress} label={label}>
      <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: radius.inner, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}>
        <Text style={{ flex: 1, color: c.text, fontSize: type.input }}>{text}</Text><Icon name="down" size={16} color={c.text2} />
      </View>
    </Pressy>
  );
}
const HOURS: Array<[string, string]> = Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, '0')}:00`]);
export const HourField = (p: { label: string; value: string; onChange: (v: string) => void; none?: string }) => <PickField label={p.label} value={p.value} onChange={p.onChange} options={[['', p.none ?? 'None'], ...HOURS]} />;
const TIMES: Array<[string, string]> = Array.from({ length: 48 }, (_, i) => { const t = `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`; return [t, t]; });

/** `min`: the first day that can be chosen. A day (2026-12-24), or a day and a time (2026-12-24T09:30) with `time`. An empty value is allowed: Clear puts it back. */
export function DateField({ label, value, onChange, time, min }: { label: string; value: string; onChange: (v: string) => void; time?: boolean; min?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const { day, clock } = splitStamp(value);
  const today = torontoDay();
  const [month, setMonth] = useState((day || today).slice(0, 7));
  const grid = useMemo(() => monthGrid(month), [month]);
  const set = (d: string, t: string) => onChange(time ? `${d}T${t || '09:00'}` : d);
  const shown = day ? `${niceDate(day)}${time ? `, ${clock || '09:00'}` : ''}` : 'Choose a date';
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ fontSize: type.small, fontWeight: '600', color: c.text2 }}>{label}</Text>
      <Box label={`${label}: ${shown}`} text={shown} onPress={() => { setMonth((day || today).slice(0, 7)); setOpen(true); }} />
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressy label="Earlier month" onPress={() => setMonth(addMonths(month, -1))}><View style={{ width: HIT, alignItems: 'center' }}><Icon name="back" size={20} /></View></Pressy>
          <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: type.h3, fontWeight: '700' }}>{monthName(month)}</Text>
          <Pressy label="Later month" onPress={() => setMonth(addMonths(month, 1))}><View style={{ width: HIT, alignItems: 'center' }}><Icon name="next" size={20} /></View></Pressy>
        </View>
        <View style={{ flexDirection: 'row' }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} allowFontScaling={false} style={{ flex: 1, textAlign: 'center', color: c.text2, fontSize: 13 }}>{d}</Text>)}</View>
        {grid.map((w, i) => (
          <View key={i} style={{ flexDirection: 'row' }}>
            {w.map((d, j) => d ? (
              <Pressy key={d} style={{ flex: 1 }} label={niceDate(d)} selected={d === day} disabled={!!min && d < min} onPress={() => { set(d, clock); if (!time) setOpen(false); }}>
                <View style={{ alignSelf: 'center', width: 40, height: 40, borderRadius: 20, opacity: min && d < min ? 0.35 : 1, alignItems: 'center', justifyContent: 'center', backgroundColor: d === day ? c.ink : 'transparent', borderWidth: d === today ? 1 : 0, borderColor: c.ink }}><Text allowFontScaling={false} style={{ color: d === day ? c.onInk : c.text, fontSize: 16, fontWeight: d === day ? '800' : '500' }}>{Number(d.slice(8))}</Text></View>
              </Pressy>) : <View key={j} style={{ flex: 1 }} />)}
          </View>))}
        {time ? <PickField label="Time" value={clock || '09:00'} options={TIMES} onChange={(t) => set(day || today, t)} /> : null}
        {time ? <Button title="Done" onPress={() => setOpen(false)} /> : null}
        {value ? <Button title="Clear" kind="quiet" onPress={() => { onChange(''); setOpen(false); }} /> : null}
      </Sheet>
    </View>
  );
}
