import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { RANGES, bucketLabel, gameName, niceMax, share, type LeadDashboardData, type Range } from '@almash/kit/lead-dashboard';
import { H2, P, Row } from '../../ui/ui';
import { type, space, useTheme } from '../../ui/theme';
import { door } from '../../session';
import { usd } from '../../staff';
import { PickField } from '../../ui/pickers';
import { Head, Page, Tiles } from './kit';

// Leads > Dashboard (Admin): every way people reach us and what became of them, for a range. The same read, words and sums as the
// website's (kit lead-dashboard); a phone reads the sources one under another where the website has a table.
type Key = 'captured' | 'requested' | 'booked' | 'seen';
const LINES: Array<[Key, string]> = [['captured', 'Leads'], ['requested', 'Accounts'], ['booked', 'Cards'], ['seen', 'Game plays']];

function Chart({ d }: { d: LeadDashboardData }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const tone: Record<Key, string> = { captured: c.ink, requested: c.warn, booked: c.ok, seen: c.text2 };
  const lines = LINES.filter(([k]) => k !== 'seen' || d.totals.seen > 0);
  const n = d.series.length, max = niceMax(Math.max(0, ...d.series.flatMap((p) => lines.map(([k]) => p[k])))), H = 180, L = 10 + 8 * String(max).length, T = 8;
  const x = (i: number) => (n < 2 ? (w + L) / 2 : L + (i * (w - L - 6)) / (n - 1)), y = (v: number) => T + (H - T - 6) * (1 - v / max);
  const label = { color: c.text2, fontSize: 12 } as const;
  return (
    <View style={{ gap: space.s }} accessible accessibilityLabel={`Leads over time: ${d.totals.captured} leads, ${d.totals.requested} accounts, ${d.totals.booked} cards`}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l, rowGap: space.xs }}>
        {lines.map(([k, l]) => <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: tone[k] }} /><Text style={{ color: c.text, fontSize: type.small }}>{l}</Text></View>)}
      </View>
      <View style={{ height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w ? <>
          <Svg width={w} height={H}>
            {[0, 1, 2, 3, 4].map((i) => <Line key={i} x1={L} x2={w} y1={y((max * i) / 4)} y2={y((max * i) / 4)} stroke={c.line} strokeWidth={1} />)}
            {lines.map(([k]) => (n < 2 ? d.series.map((p) => <Circle key={k + p.at} cx={x(0)} cy={y(p[k])} r={4} fill={tone[k]} />)
              : <Polyline key={k} points={d.series.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')} fill="none" stroke={tone[k]} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />))}
          </Svg>
          {[0, 1, 2, 3, 4].map((i) => <Text key={i} allowFontScaling={false} style={{ ...label, position: 'absolute', left: 0, width: L - 6, textAlign: 'right', top: y((max * i) / 4) - 8, lineHeight: 16 }}>{(max * i) / 4}</Text>)}
        </> : null}
      </View>
      {n ? <View style={{ flexDirection: 'row', justifyContent: n < 2 ? 'center' : 'space-between', paddingLeft: L }}>{[...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((i) => <Text key={i} maxFontSizeMultiplier={1.3} style={label}>{bucketLabel(d.series[i]!.at, d.unit)}</Text>)}</View> : null}
    </View>
  );
}

export function LeadDashboard({ tabs }: { tabs: ReactNode }) {
  const [range, setRange] = useState<Range>('30');
  return (
    <Page<LeadDashboardData> load={() => door.read<LeadDashboardData>('staff', 'lead_dashboard', { range })} topics={['leads']} deps={[range]}>
      {(d) => {
        const t = d.totals, off = d.sources.some((s) => s.discount_cents > 0);
        return (<>
          <Head title="Leads" purpose="Every way people reach us, and what became of them." />{tabs}
          <PickField label="Time" value={range} options={RANGES.map(([r, l]) => [r, l])} onChange={(r) => setRange(r as Range)} />
          <Tiles items={[{ k: 'Leads', v: t.captured }, { k: `Accounts, ${share(t.requested, t.captured)} of leads`, v: t.requested }, { k: `Cards, ${share(t.booked, t.requested)} of accounts`, v: t.booked }, { k: t.discount_cents > 0 ? `Revenue, discounts ${usd(t.discount_cents)}` : 'Revenue', v: usd(t.revenue_cents) }]} />
          <Chart d={d} />
          <H2>By source</H2>
          {d.sources.length === 0 ? <P quiet>No leads in this range.</P> : d.sources.map((s) => <Row key={s.label} title={s.label} trailing={`${s.captured} ${s.captured === 1 ? 'lead' : 'leads'}`}
            detail={`${s.seen ? `${s.seen} plays · ` : ''}followed up ${s.followed} · accounts ${s.requested} · cards ${s.booked} · revenue ${usd(s.revenue_cents)}${off ? ` · discounts ${usd(s.discount_cents)}` : ''}`} />)}
          {d.games.plays > 0 ? <>
            <H2>{`Discount games: ${d.games.plays} plays, ${d.games.claims} claimed`}</H2>
            {d.games.by_game.map((g) => <Row key={`g${g.game}`} title={gameName(g.game)} detail={`${g.claims} claims · ${g.booked} cards`} trailing={`${g.plays} plays`} />)}
            {d.games.by_prize.map((g) => <Row key={`p${g.prize}`} title={`Prize: ${g.prize ?? 'none'}`} detail={`${g.claims} claims · ${g.booked} cards`} trailing={`${g.plays} plays`} />)}
          </> : null}
        </>);
      }}
    </Page>
  );
}
