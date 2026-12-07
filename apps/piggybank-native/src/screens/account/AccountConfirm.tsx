import { useState } from 'react';
import { Card, Button, Note, P } from '@almash/kit/native-app/ui';
import { acct } from '../../account-api';
import { pinOk } from '../../account';
import { Hint, Page, PinField, useRun } from './parts';

// The secure step behind a bot button that needs the PIN: what it will do, then the PIN, here and never in the chat.
// Opened from the bot's link (piggybank.cards/account/confirm?t=...), which carries the one-time code t.
export function AccountConfirm({ t }: { t: string }) {
  return <Page title="Confirm with your PIN" load={() => acct.confirmGet(t)} deps={[t]}>{(c, reload) => (c ? <Body t={t} summary={c.summary} reload={reload} /> : <Note kind="bad">This link has run out or belongs to another account. Start again in the bot.</Note>)}</Page>;
}
function Body({ t, summary }: { t: string; summary: string; reload: () => Promise<void> }) {
  const [pin, setPin] = useState('');
  const [done, setDone] = useState(false);
  const { busy, run, note } = useRun(async () => setDone(true));
  return (
    <Card>
      <P>{summary}</P>
      {done ? null : <><PinField value={pin} onChange={setPin} />
        <Button title="Confirm" busy={busy} disabled={!pinOk(pin)} onPress={() => run(async () => { const r = await acct.confirmRun(t, pin); setPin(''); return r; })} /></>}
      {note}
      <Hint>This link works once, for 10 minutes. PiggyBank will never ask for your PIN in Telegram.</Hint>
    </Card>
  );
}
