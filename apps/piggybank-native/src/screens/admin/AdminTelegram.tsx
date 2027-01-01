import { stop } from '@almash/kit/time';
import { P } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { when, type FieldDef } from '../../admin-form';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface G { chat_id: string; title: string; active: boolean; guard_on: boolean; welcome: string; links: string; flood_max: number; mute_min: number; warn_max: number; by: string | null; at: string }
const fields = (g: G): FieldDef[] => [
  { key: 'guard_on', label: 'Guard', kind: 'select', options: [['false', 'Off'], ['true', 'On']], init: String(g.guard_on) },
  { key: 'links', label: 'Links', kind: 'select', options: [['new', "Held back for a new member's first day"], ['block', 'Only group admins'], ['allow', 'Everyone']], init: g.links },
  { key: 'flood_max', label: 'Messages in 10 seconds', kind: 'digits', as: 'n', required: true, min: 2, max: 50, init: String(g.flood_max) },
  { key: 'warn_max', label: 'Warnings before a mute', kind: 'digits', as: 'n', required: true, min: 1, max: 10, init: String(g.warn_max) },
  { key: 'mute_min', label: 'Mute, in minutes', kind: 'digits', as: 'n', required: true, min: 1, max: 10080, init: String(g.mute_min) },
  { key: 'welcome', label: 'Welcome for new members', kind: 'long', init: g.welcome, hint: "{name} becomes the person's first name. Empty: no welcome." }];

// What people see of the bot in Telegram, and the groups it looks after.
export function AdminTelegram() {
  return <Page load={() => rd<{ groups: G[]; profile_at: string | null; linked: boolean }>('tg_groups')} blocks={(d, reload) => [
    { id: 'bot', node: <Section title="The bot in Telegram" hint="This writes the commands, the description, the My account button beside the message box and the address for updates to Telegram. A deploy that changes them does it by itself within 15 minutes.">
      <P quiet>{d.profile_at ? `Last set ${stop(when(d.profile_at))}` : 'Not set yet.'}</P>
      <Act title="Set it now" kind="primary" call={() => adminApi.post('/admin/telegram/setup', {})} done="Done. The commands, the description, the My account button and the address for updates are set." onDone={reload} /></Section> },
    { id: 'groups', node: <Section title="Groups" hint="Add the bot to a Telegram group and it can greet new members and hold back links and floods. Messages in a group are never stored.">
      <P>{`It stays only in groups where an Admin of this team with a connected Telegram account added it${d.linked ? '.' : ', and yours is not connected yet.'} Make it a group admin with the rights to delete messages and restrict members.`}</P>
      {d.groups.length ? null : <P quiet>No groups yet.</P>}</Section> },
    ...d.groups.map((g) => ({ id: g.chat_id, find: g.title, node: (
      <Section title={g.title || 'Group'} hint={`Added ${when(g.at)}${g.by ? ` by ${g.by}` : ''}`}>
        <Status s={g.active ? (g.guard_on ? 'on' : 'off') : 'left'} />
        <Form fields={fields(g)} name="tg_group_set" set={{ chat_id: g.chat_id }} submit="Save" reset={false} onDone={reload} />
      </Section>) })),
    { id: 'how', node: <Section title="In the group" hint="Group admins can also type: /guard on, /guard off, /welcome and the text, /links on, /links new, /links off, /flood 6. As a reply to a message: /warn, /mute 60, /unmute, /ban." /> }]} />;
}
