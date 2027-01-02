import { P, Row } from '../../ui/ui';
import { useNav } from '../../nav';
import { when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface G { prizes: Array<{ id: string; label: string; detail: string | null; weight: number; active: boolean }>; plays: Array<{ id: string; at: string; code: string; redeemed_at: string | null; lead_id: string; prize: string }> }
const newPrize: FieldDef[] = [{ key: 'label', label: 'Prize', required: true }, { key: 'detail', label: 'How to use it' }, { key: 'weight', label: 'Weight', hint: "Write only prizes you will honour. Chance is this prize's weight divided by the total of all active weights.", kind: 'digits', as: 'n', init: '1', required: true, min: 1, max: 1000 }];
export function AdminGames() {
  const { push } = useNav();
  return <Page load={() => rd<G>('games')}
    create={{ title: 'Add a prize', render: (close) => <Form fields={newPrize} name="game_prize_save" submit="Add prize" onDone={close} /> }}
    blocks={(g, reload) => {
      const total = g.prizes.filter((p) => p.active).reduce((n, p) => n + p.weight, 0);
      return [
        { id: 'intro', node: <Section title="Prize game" hint="The welcome prize game on /play. A visitor leaves an email, the server draws a prize by its chance, and the code is emailed. Switch the game on in Settings, Games. It opens once a prize is active." /> },
        { id: 'redeem', node: <Section title="Redeem a code"><Form fields={[{ key: 'code', label: 'Prize code (PB-XXXXXXXXXX)', required: true }]} tier="staff" name="game_redeem" submit="Mark as used" done="Marked as used." onDone={reload} /></Section> },
        ...(g.prizes.length ? [] : [{ id: 'none', node: <P quiet>No prizes yet, so the game is closed.</P> }]),
        ...g.prizes.map((p) => ({ id: p.id, find: p.label, node: (
          <Section title={p.label} hint={p.detail ?? undefined}><Status s={p.active ? 'active' : 'off'} /><P quiet>{p.active && total ? `Chance ${Math.round((p.weight / total) * 1000) / 10}%` : `Weight ${p.weight}`}</P>
            <Act title={p.active ? 'Switch off' : 'Switch on'} name="game_prize_save" p={{ id: p.id, detail: p.detail ?? '', active: !p.active }} onDone={reload} /></Section>) })),
        { id: 'plays-h', node: <Section title="Plays" hint={g.plays.length ? 'Press a play to open its lead.' : 'Nobody has played yet.'} /> },
        ...g.plays.map((p) => ({ id: `p-${p.id}`, find: `${p.prize} ${p.code}`, node: <Row title={`${p.prize}: ${p.code}`} detail={when(p.at)} trailing={p.redeemed_at ? `Used ${when(p.redeemed_at)}` : 'Not used'} onPress={() => push('StaffLeadsItem', { id: p.lead_id })} /> }))];
    }} />;
}
