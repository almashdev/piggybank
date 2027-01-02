import { useState } from 'react';
import { LayoutAnimation, Text, View } from 'react-native';
import { Bullet, Button, Card, H1, H2, Kicker, Note, P, Pressy } from '../../ui/ui';
import { radius, space, type, useTheme } from '../../ui/theme';
import type { Block } from '../../blocks';
import { BoardCard, LinkChips, Table } from './Board';
import { Controls, Numbers, Still } from './Cards';
import { ReferCalc, RewardsCalc, TopUpCalc } from './Calc';
import { CoinDot } from './Coin';
import { CoinSearch } from './CoinSearch';
import { ApplyForm, LeadForm, StatusUpdates } from './Forms';
import { CallView } from './CallForm';
import { Game } from './Game';
import { Hero } from './Hero';
import { Inline } from './Inline';
import { Icon } from '../../icons';
import { RightNetwork } from './RightNetwork';
import { SearchBox } from './SearchBox';
import { useOpen, useTelegram } from './store';

// The one renderer for every public page: the server sends blocks, this draws them. Blocks fade and lift in one after
// another (the site's reveal, 40 ms apart); the page path is only used for the Telegram link's source.
function Faq({ items, title }: { items: Array<{ question: string; answer: string }>; title?: string }) {
  const { c, reduce } = useTheme();
  const [at, setAt] = useState(-1);
  return (
    <View style={{ gap: space.s }}>
      {title ? <H2>{title}</H2> : null}
      {items.map((q, i) => (
        <View key={q.question} style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.inner, backgroundColor: c.card, paddingHorizontal: space.m }}>
          <Pressy expanded={at === i} label={q.question} onPress={() => { if (!reduce) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setAt(at === i ? -1 : i); }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m }}><Text style={{ flex: 1, color: c.text, fontSize: type.body, lineHeight: 22, fontWeight: '600' }}>{q.question}</Text><View style={{ transform: [{ rotate: at === i ? '180deg' : '0deg' }] }}><Icon name="down" size={18} /></View></View>
          </Pressy>
          {at === i ? <View style={{ paddingBottom: space.m }}><P><Inline text={q.answer} /></P></View> : null}
        </View>
      ))}
    </View>
  );
}

function Status({ b }: { b: Extract<Block, { t: 'status' }> }) {
  const { c } = useTheme();
  const col = b.state === 'operational' ? c.ok : b.state === 'major_outage' ? c.bad : b.state === 'unknown' ? c.text2 : c.warn, old = b.state === 'unknown';
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: col }} /><Text style={{ color: c.text, fontSize: type.body, flex: 1 }}><Text style={{ fontWeight: '700' }}>{b.name}</Text>{`: ${b.word}${b.uptime !== null ? `. ${old ? 'Before the checks stopped: ' : ''}${b.uptime}% over ${b.days.length < 90 ? `${b.days.length} ${b.days.length === 1 ? 'day' : 'days'} measured` : '90 days'}` : ''}`}</Text></View>
      {b.days.length ? <View accessibilityLabel={`${b.name}: daily uptime`} style={{ flexDirection: 'row', gap: 2, height: 22 }}>{b.days.map((ok, i) => <View key={i} style={{ flex: 1, borderRadius: 2, opacity: old ? 0.45 : 1, backgroundColor: old ? c.text2 : ok < 95 ? c.bad : ok < 99.5 ? c.warn : c.ok }} />)}</View> : null}
    </Card>
  );
}

function Stars({ n }: { n: number }) { const { c } = useTheme(); return <Text accessibilityLabel={`${n} out of 5 stars`} style={{ color: c.accent, fontSize: type.h2 }}>{'★'.repeat(n)}{'☆'.repeat(5 - n)}</Text>; }

export function BlockView({ b, acts, path }: { b: Block; acts?: Block[]; path: string }) {
  const { c } = useTheme();
  const open = useOpen();
  const tg = useTelegram(path);
  switch (b.t) {
    case 'hero': return <Hero b={b} acts={acts?.length ? <View style={{ gap: space.m }}>{acts.map((a, i) => <BlockView key={i} b={a} path={path} />)}</View> : null} />;
    case 'heading': return b.coin ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}><CoinDot symbol={b.coin} size={44} /><Text accessibilityRole="header" style={{ flex: 1, color: b.yes ? c.ok : c.text, fontSize: type.h2, fontWeight: '700' }}>{b.text}</Text></View>
    ) : (
      <View style={{ gap: space.xs, paddingTop: b.level === 1 ? 0 : space.m }}>
        {b.kicker ? <Kicker>{b.kicker}</Kicker> : null}
        {b.level === 1 ? <H1>{b.text}</H1> : b.level === 2 ? <H2>{b.text}</H2> : <Text accessibilityRole="header" style={{ color: c.text, fontSize: type.h3, fontWeight: '600' }}>{b.text}</Text>}
      </View>
    );
    case 'text': return <Text style={{ color: b.muted ? c.text2 : c.text, fontSize: b.lead ? type.h3 : b.muted ? type.small : type.body, lineHeight: b.lead ? 26 : 22 }}><Inline text={b.text} /></Text>;
    case 'list': return <View style={{ gap: space.s }}>{b.items.map((t, i) => <Bullet key={i} mark={b.ordered ? `${i + 1}.` : undefined}><Inline text={t} /></Bullet>)}</View>;
    case 'facts': return b.calc?.assets.length ? <TopUpCalc calc={b.calc} onCta={tg} /> : (
      <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.outer, backgroundColor: c.card, overflow: 'hidden' }}>
        {b.rows.map((r, i) => <View key={i} style={{ padding: space.m, gap: 2, borderTopWidth: i ? 1 : 0, borderColor: c.line, flexDirection: 'row', alignItems: 'center', columnGap: space.m }}>{r.coin ? <CoinDot symbol={r.coin} /> : null}<View style={{ flex: 1, gap: 2 }}><Text style={{ color: c.text2, fontSize: type.small, fontWeight: '700' }}>{r.label}</Text><Text style={{ color: c.text, fontSize: type.body }}>{r.value}</Text>{r.note ? <Text style={{ color: c.text2, fontSize: type.small }}>{r.note}</Text> : null}</View></View>)}
      </View>
    );
    case 'table': return <Table head={b.head} rows={b.rows} />;
    case 'cards': return (
      <View style={{ gap: space.m }}>
        {b.items.map((it, i) => (
          <Card key={i} onPress={it.path ? () => open(it.path!) : undefined}>
            {it.n ? <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.onInk, fontWeight: '800' }}>{it.n}</Text></View> : null}
            {it.card ? <Still card={it.card} /> : null}
            <H2>{it.title}</H2>
            {it.meta ? <Text style={{ color: c.text2, fontSize: type.small }}>{it.meta}</Text> : null}
            {it.ticks?.length ? it.ticks.map((t) => <Bullet key={t} mark={'\u2713'}>{t}</Bullet>) : it.body ? <P>{it.body}</P> : null}
          </Card>
        ))}
      </View>
    );
    case 'links': return <View style={{ gap: space.s }}>{b.title ? <H2>{b.title}</H2> : null}<LinkChips items={b.items} /></View>;
    case 'faq': return <Faq items={b.items} title={b.title} />;
    case 'board': return <View style={{ gap: space.m }}>{b.sections.map((s) => <BoardCard key={s.id} s={s} />)}</View>;
    case 'status': return <Status b={b} />;
    case 'review': return <Card><Stars n={b.rating} /><P>{b.body}</P><P quiet>{b.meta}</P>{b.reply ? <View style={{ backgroundColor: c.surface, padding: space.m, borderRadius: radius.inner }}><P>{b.reply}</P><Text style={{ color: c.text2, fontSize: type.small }}>Reply from PiggyBank</Text></View> : null}</Card>;
    case 'cta': return b.kind === 'telegram' ? <Button title={b.label.replace(/\s*→$/, '')} icon="chat" onPress={tg} /> : <Button title={b.label} kind="quiet" onPress={() => open(b.path!)} />;
    case 'form': return b.form === 'apply' ? <ApplyForm slug={b.slug!} /> : <LeadForm form={b.as ?? (b.form === 'lead' ? 'home' : 'contact')} path={path} withMessage={b.form === 'contact'} />;
    case 'call': return <CallView b={b} />;
    case 'note': return <Note kind={b.kind}>{b.text}</Note>;
    case 'mono': return <View style={{ backgroundColor: c.surface, padding: space.m, borderRadius: radius.inner }}><Text selectable style={{ color: c.text, fontFamily: 'Courier', fontSize: type.small }}>{b.text}</Text></View>;
    case 'game': return <Game prizes={b.prizes} />;
    case 'search': return <SearchBox />;
    case 'card': return <Still card={b.card} />;
    case 'controls': return <Controls />;
    case 'rewards': return <View style={{ gap: space.m }}><H2>{b.title}</H2><P>{b.text}</P><RewardsCalc tiers={b.tiers} pointCents={b.point_cents} feeBps={b.fee_bps} /></View>;
    case 'share': return <View style={{ gap: space.m }}><H2>{b.title}</H2><ReferCalc tiers={b.tiers} /></View>;
    case 'numbers': return <Numbers name={b.name} free={b.free} total={b.total} />;
    case 'coin_search': return <CoinSearch />;
    case 'lanes': return <View style={{ gap: space.m }}><H2>{b.title}</H2><P><Inline text={b.text} /></P><RightNetwork routes={b.routes} /></View>;
    case 'status_updates': return <View style={{ gap: space.m }}><H2>{b.title}</H2><P>{b.text}</P><StatusUpdates /></View>;
  }
}
