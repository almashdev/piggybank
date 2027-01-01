import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Bullet, Button, Card, Field, H2, Note, P } from '../../ui/ui';
import { acct } from '../../account-api';
import { useNav } from '../../nav';
import { at, pts, type DeleteState } from '../../account';
import { Hint, Page, Section, useRun } from './parts';
import { Acts } from '../../ui/readonly';

// Delete the account: what is erased, what stays, what is in the way, the day it happens, and the way to stop it.
const ERASED = ['Your email address, Telegram link, password, PIN and recovery codes', 'Your messages, cases, reviews and the files you sent', 'Your shipping address, devices, sessions and deposit addresses', 'Your cards: they end and the card issuer closes them'];
export function AccountDelete() {
  return <Page title="Delete your account" load={() => acct.deleteState()}>{(d, reload) => <Body d={d} reload={reload} />}</Page>;
}
function Body({ d, reload }: { d: DeleteState; reload: () => Promise<void> }) {
  const nav = useNav();
  const [word, setWord] = useState('');
  const { busy, run, note } = useRun(async () => { setWord(''); await reload(); });
  const inWay = d.blockers.length ? <Section title={d.due_at ? 'Settle this before the day' : 'Settle this first'}>{d.blockers.map((b) => <Bullet key={b}>{b}</Bullet>)}<Hint>You can ask now. Nothing is erased while one of these is open.</Hint><Button title="Ask support" kind="quiet" onPress={() => nav.push('Support')} /></Section> : null;
  if (d.due_at) return <>
    <Note kind="warn">{`Your account will be deleted on ${stop(at(d.due_at))} Until then everything works as before, and you can stop it.`}</Note>
    <Button title="Stop the deletion" busy={busy} onPress={() => run(() => acct.deleteCancel())} />{note}{inWay}</>;
  return (
    <>
      <P>{`Your account is erased ${d.days} days after you ask. You can stop it until then.`}</P>
      <Section title="What is erased">{[...ERASED, d.points > 0 ? `Your points: ${pts(d.points)}. Use them first` : 'Your points'].map((x) => <Bullet key={x}>{x}</Bullet>)}</Section>
      <Section title="What stays"><P>The money records we must keep: top-ups, card payments, balance and points entries and invoices. They hold no name, email, Telegram link or address.</P></Section>
      {inWay}
      <Acts><Card>
        <H2>Ask for the deletion</H2>
        <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoComplete="off" autoCorrect={false} maxLength={10} />
        <Button title="Delete my account" busy={busy} disabled={word.trim().toUpperCase() !== 'DELETE'} onPress={() => run(() => acct.deleteAccount())} />
        {note}
      </Card></Acts>
    </>
  );
}
