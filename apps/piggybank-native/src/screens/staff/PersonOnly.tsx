import { P } from '../../ui/ui';
import { Tap } from './kit';

/** "Only a person writes to them": the same switch as on the website's lead and cardholder pages. */
export function PersonOnly({ kind, id, on, onDone }: { kind: 'lead' | 'cardholder'; id: string; on: boolean; onDone: () => void }) {
  return (<>
    <P quiet>{on ? 'Only a person writes to them. Agents, automatic answers, news and reminders leave them alone. Security, card and payment notices still go.' : 'Agents and automatic messages may write to them.'}</P>
    <Tap title={on ? 'Allow automatic messages' : 'Only a person writes'} kind="quiet" name="person_only_set" set={{ kind, id, on: !on }} done={on ? 'Automatic messages are on again.' : 'Only a person writes to them now.'} onDone={onDone} />
  </>);
}
