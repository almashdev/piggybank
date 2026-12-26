import { Do } from './ui';

/** "Only a person writes to them" (REQ-090): a switch on a lead and on a cardholder. It holds for both when they are the same person. */
export function PersonOnly({ kind, id, on, path }: { kind: 'lead' | 'cardholder'; id: string; on: boolean; path: string }) {
  return (<div className="stack">
    <p className="hint">{on ? 'Only a person writes to them. Agents, automatic answers, news and reminders leave them alone. Security, card and payment notices still go.' : 'Agents and automatic messages may write to them.'}</p>
    <Do name="person_only_set" path={path} set={{ kind, id, on: !on }} submit={on ? 'Allow automatic messages' : 'Only a person writes'} done={on ? 'Automatic messages are on again.' : 'Saved. Only a person writes to them now.'} quiet />
  </div>);
}
