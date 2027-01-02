import { useState } from 'react';
import { H1, Note, P, Button } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { asideWords, maybeCustomer } from '../../desk';
import { FileLink } from './files';
import { Bubble, Page, ReplyForm, Section, Tap } from './kit';
import { Marks, PersonFold, useDesk, type From } from './desk';

interface Msg { id: number; at: string; direction: 'in' | 'out'; body: string; whole: string | null; note: string | null; auto: boolean; why: string | null; proven: boolean; by: string | null; send_status: string | null; files?: Array<{ id: string; name: string; type: string }> | null }
interface T { thread: { id: string; address: string; name: string | null; subject: string; status: string; why: string | null; began: string | null }; messages: Msg[] }
const SENT: Record<string, string> = { queued: 'on its way', failed: 'not sent', suppressed: 'not sent: this address is blocked', bounced: 'it came back: the address does not work' };

/** The earlier emails quoted under this one: shown when asked for. */
function Whole({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <><Button title={open ? 'Hide the whole email' : 'Show the whole email'} kind="quiet" onPress={() => setOpen(!open)} />{open ? <P quiet>{text}</P> : null}</>;
}

// One conversation by email. Your reply goes out as an email under theirs; what was set aside shows why, and a person can take it back.
export function StaffMailItem({ id, from }: { id: string; from?: From }) {
  const desk = useDesk('email', id, from);
  return (
    <Page<T | null> talk load={() => door.read<T | null>('staff', 'mail_thread', { id })} topics={['inbox']} empty={{ title: 'That email was not found.' }}>
      {(t, reload) => {
        if (!t) return <Note kind="bad">That email was not found.</Note>;
        const m = t.thread, aside = m.status === 'aside', set = (status: string) => ({ id, status }), both = () => { reload(); void desk.reload(); };
        const block = <Tap title="Block this address" name="mail_set_status" set={set('blocked')} done="Blocked." confirm="Emails from this address are thrown away until you reopen the conversation." onDone={both} />;
        return (<>
          <H1>{m.subject || 'No subject'}</H1>
          <P quiet>{`Email, ${aside ? 'set aside' : m.status}. ${m.name ? `${m.name}, ` : ''}${m.address}${m.began ? `. They answer our email "${m.began}"` : ''}`}</P>
          {aside ? <P>{`${asideWords(m.why)}. Nobody is waiting for an answer, so there is no to-do.`}</P> : <P quiet>Anybody can write an address in an email. Say nothing about an account: ask them to sign in and write from Support, or from the bot.</P>}
          <PersonFold p={desk.person} at={desk.at} onDone={desk.reload} />
          {t.messages.map((x) => <Bubble key={x.id} out={x.direction === 'out'} body={x.body}
            meta={`${x.direction === 'in' ? (x.auto ? asideWords(x.why) : 'Them') : x.by ?? 'Team'} · ${when(x.at)}${x.direction === 'in' ? (x.proven ? '' : ' · sender not proven') : x.send_status === 'sent' ? '' : ` · ${SENT[x.send_status ?? ''] ?? x.send_status}`}`}>
            {x.files?.map((f) => <FileLink key={f.id} kind="sent" id={f.id} title={`${f.type === 'application/pdf' ? 'Open the PDF' : 'Open the photo'}${f.name === 'photo' ? '' : `: ${f.name}`}`} />)}
            {x.note ? <P quiet>{x.note}</P> : null}{x.whole ? <Whole text={x.whole} /> : null}</Bubble>)}
          {aside ? (maybeCustomer(m.why) ? <><Tap title="This is a customer" name="mail_customer" set={{ id }} done="It waits for an answer now." kind="primary" onDone={both} />{block}</> : null) : <>
            {m.status !== 'blocked' ? <Section title="Reply"><ReplyForm who={m.name} name="mail_reply" set={{ id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 10000 }]} submit="Send by email" done="Sent." onDone={both} next={desk.next} /></Section> : null}
            <Marks p={desk.person} at={desk.at} seen={t.messages.at(-1)?.at} onDone={desk.reload} />
            {m.status === 'open' ? <Tap title="Close the conversation" name="mail_set_status" set={set('closed')} done="Closed." onDone={both} /> : <Tap title="Reopen" name="mail_set_status" set={set('open')} done="Open again." onDone={both} />}
            {m.status !== 'blocked' ? block : null}
          </>}
        </>);
      }}
    </Page>
  );
}
