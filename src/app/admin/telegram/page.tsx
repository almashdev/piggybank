import { stop } from '@almash/kit/time';
import '@/styles/bot.css';
import { ActionForm } from '@/components/client';
import { Badge, Do, Head, when } from '@/features/portal/ui';
import { COMMANDS } from '@/features/card/bot-screens';
import { read } from '@/lib/server/session';
import { setUpBotAction } from '@/server/actions/telegram';

export const metadata = { title: 'Telegram bot' };
interface G { chat_id: string; title: string; active: boolean; guard_on: boolean; welcome: string; links: string; flood_max: number; mute_min: number; warn_max: number; by: string | null; at: string }
export default async function Page() {
  const s = await read<{ groups: G[]; profile_at: string | null; linked: boolean }>('admin', 'tg_groups');
  return (<>
    <Head title="Telegram bot" purpose="What people see of the bot in Telegram, and the groups it looks after." />
    <section className="panel"><h2>The bot in Telegram</h2>
      <p>This writes the {COMMANDS.length} commands, the description, the My account button beside the message box and the address for updates to Telegram. A deploy that changes them does it by itself within 15 minutes.</p>
      <p className="hint">{s.profile_at ? `Last set ${stop(when(s.profile_at))}` : 'Not set yet.'}</p>
      <ActionForm action={setUpBotAction} submit="Set it now"><input type="hidden" name="go" value="1" /></ActionForm></section>
    <section className="panel tg-groups"><h2>Groups</h2>
      <p>Add the bot to a Telegram group and it can greet new members and hold back links and floods. Messages in a group are never stored.</p>
      <p>It stays only in groups where an Admin of this team with a connected Telegram account added it{s.linked ? '.' : ', and yours is not connected yet.'} Make it a group admin with the rights to delete messages and restrict members.</p>
      {!s.groups.length && <p className="empty">No groups yet.</p>}
      {s.groups.map((g) => <Do key={g.chat_id} tier="admin" name="tg_group_set" path="/admin/telegram" set={{ chat_id: g.chat_id }} submit="Save" done="Saved." inline={false}>
        <h3 className="tg-group">{g.title || 'Group'} <Badge status={g.active ? (g.guard_on ? 'on' : 'off') : 'left'} /></h3>
        <p className="hint">Added {when(g.at)}{g.by ? ` by ${g.by}` : ''}</p>
        <div className="tg-fields">
          <div><label className="label" htmlFor={`g-${g.chat_id}`}>Guard</label><select className="input" id={`g-${g.chat_id}`} name="guard_on" defaultValue={String(g.guard_on)}><option value="false">Off</option><option value="true">On</option></select></div>
          <div><label className="label" htmlFor={`l-${g.chat_id}`}>Links</label><select className="input" id={`l-${g.chat_id}`} name="links" defaultValue={g.links}><option value="new">Held back for a new member&apos;s first day</option><option value="block">Only group admins</option><option value="allow">Everyone</option></select></div>
          <div><label className="label" htmlFor={`f-${g.chat_id}`}>Messages in 10 seconds</label><input className="input" id={`f-${g.chat_id}`} name="n:flood_max" type="number" min={2} max={50} defaultValue={g.flood_max} required /></div>
          <div><label className="label" htmlFor={`w-${g.chat_id}`}>Warnings before a mute</label><input className="input" id={`w-${g.chat_id}`} name="n:warn_max" type="number" min={1} max={10} defaultValue={g.warn_max} required /></div>
          <div><label className="label" htmlFor={`m-${g.chat_id}`}>Mute, in minutes</label><input className="input" id={`m-${g.chat_id}`} name="n:mute_min" type="number" min={1} max={10080} defaultValue={g.mute_min} required /></div>
        </div>
        <label className="label" htmlFor={`t-${g.chat_id}`}>Welcome for new members</label><textarea className="input" id={`t-${g.chat_id}`} name="welcome" maxLength={1000} defaultValue={g.welcome} /><p className="hint">{'{name}'} becomes the person&apos;s first name. Empty: no welcome.</p>
      </Do>)}
      <h3>In the group</h3><p>Group admins can also type: /guard on, /guard off, /welcome and the text, /links on, /links new, /links off, /flood 6. As a reply to a message: /warn, /mute 60, /unmute, /ban.</p></section>
  </>);
}
