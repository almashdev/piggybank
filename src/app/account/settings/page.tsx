import Link from 'next/link';
import { AppleRelayNote } from '@almash/kit/forms/relay-note';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { accountOptions, getHolder } from '@/server/account';
import { proofNeed } from '@/server/account-security';
import { ProofField } from '@/features/account/ProofField';
import { PushToggle } from '@/components/push';
import { vapidPublicKey } from '@/integrations/push';
import { publicSettings } from '@/server/public';
import { call } from '@/lib/db/repo';
import { emailChangeAction, notifySaveAction, removePasswordAction, setPasswordAction, tgLinkAction, tgUnlinkAction } from '@/server/actions/account';

interface NotifyPrefs { frequency: string; quiet_from: number | null; quiet_to: number | null; topics: Array<{ topic: string; locked_note: string | null; email: boolean; push: boolean; telegram: boolean }> }
const LABEL: Record<string, string> = { card: 'Your cards (frozen, new, shipped, payment checks)', transactions: 'Payments, declines and refunds', funding: 'Top-ups', rewards: 'Points and tiers', cases: 'Cases and disputes', concierge: 'Concierge orders', support: 'Support replies', account: 'Your account and security', news: 'News from PiggyBank (off until you switch it on)' };
const HOURS = Array.from({ length: 24 }, (_, i) => i);
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, pub, n] = await Promise.all([accountOptions(), publicSettings(), h.view_as ? null : proofNeed(h)]);
  const pushKey = pub.push_on ? vapidPublicKey() : '';
  const np = h.view_as ? null : await call<NotifyPrefs>('ch_notify_get', { p_sid: h.sid });
  return (<>
    <p className="kicker">Your account</p><h1>Sign-in settings</h1>
    <p><Link href="/account">Back to your card</Link> · <Link href="/account/security">Security: PIN, passkeys and browsers</Link></p>
    <p className="muted">{h.email ?? 'No email address yet. Add one below, so you can sign in without Telegram.'}</p>
    {!n ? <p className="muted">Sign-in settings cannot be changed in a read-only view. Password set: {h.has_password ? 'yes' : 'no'}. Telegram connected: {h.telegram ? 'yes' : 'no'}.</p> : <>
      <h2>Email address</h2>
      <div className="card"><ActionForm action={emailChangeAction} submit="Send the confirmation link">
        <div className="field"><label className="label" htmlFor="new-email">New email address</label><input className="input" id="new-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="new-email" className="hint" /></div>
        <ProofField n={n} id="em-proof" />
        <p className="hint">We send a link to the new address. {h.email ? 'After you confirm it, the change waits a day and your old address can stop it. Money actions wait too.' : 'Nothing changes until you open it.'} Your card stays on this account.</p></ActionForm></div>
      {o.password && <><h2 style={{ marginTop: 32 }}>Password</h2>
        <div className="card"><p className="muted">{h.has_password ? 'A password is set. The email link keeps working too.' : 'Optional. The email link always signs you in, and it is how you get back in if you forget the password.'}</p>
          <ActionForm action={setPasswordAction} submit={h.has_password ? 'Change password' : 'Set password'}>
            <div className="field"><label className="label" htmlFor="pw-new">New password (12 characters or more)</label><input className="input" id="pw-new" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div>
            <div className="field"><label className="label" htmlFor="pw-again">The same password again</label><input className="input" id="pw-again" name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div>
            <ProofField n={n} id="pw-proof" /></ActionForm>
          {h.has_password && <details><summary>Remove the password</summary><ActionForm action={removePasswordAction} submit="Remove password" small><ProofField n={n} id="pwx-proof" /></ActionForm></details>}</div></>}
      {o.telegram && <><h2 style={{ marginTop: 32 }}>Telegram</h2>
        <div className="card">{h.telegram ? <><p className="ok-note">Telegram is connected. You can sign in through the bot.</p>{h.email ? <details><summary>Disconnect Telegram</summary><ActionForm action={tgUnlinkAction} submit="Disconnect Telegram" small><ProofField n={n} id="tgx-proof" /></ActionForm></details> : <p className="hint">To disconnect it, add an email address first, so you can still sign in.</p>}</>
            : <div data-testid="tg-link"><p className="muted">Connect your Telegram account to sign in through our bot. The bot opens: press Start there, then come back.</p><ActionForm action={tgLinkAction} submit="Connect Telegram" small><ProofField n={n} id="tg-proof" /></ActionForm></div>}</div></>}
      {pushKey && <><h2 style={{ marginTop: 32 }}>Push notices</h2>
        <div className="card"><p className="muted">Get a notice in this browser when support replies, when a price is ready and when a payment arrives.</p><PushToggle publicKey={pushKey} as="cardholder" /></div></>}
      {np && <><h2 style={{ marginTop: 32 }}>Notifications</h2>
        <div className="card"><p className="muted">Choose how each kind of update reaches you. Security, price and payment notices always arrive, whatever you pick here.</p>
          <ActionForm action={notifySaveAction} submit="Save notification settings">
            <div className="scroll"><table className="tbl"><thead><tr><th scope="col">Update</th><th scope="col">Email</th><th scope="col">Push</th><th scope="col">Telegram</th></tr></thead>
              <tbody>{np.topics.map((t) => <tr key={t.topic}><th scope="row">{LABEL[t.topic] ?? t.topic}{t.locked_note && <span className="hint"> {t.locked_note}</span>}</th>
                {(['email', 'push', 'telegram'] as const).map((c) => <td key={c}><input type="checkbox" role="switch" className="switch" name={`${t.topic}.${c}`} defaultChecked={t[c]} aria-label={`${LABEL[t.topic] ?? t.topic} by ${c}`} /></td>)}</tr>)}</tbody></table></div>
            <div className="field"><label className="label" htmlFor="nf">How often</label><select className="input" id="nf" name="frequency" defaultValue={np.frequency}><option value="instant">Straight away</option><option value="daily">One email a day</option><option value="weekly">One email a week</option></select></div>
            <div className="row"><div className="field"><label className="label" htmlFor="nq1">Quiet from (Toronto time)</label><select className="input" id="nq1" name="quiet_from" defaultValue={np.quiet_from === null ? '' : String(np.quiet_from)}><option value="">No quiet hours</option>{HOURS.map((i) => <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>)}</select></div>
              <div className="field"><label className="label" htmlFor="nq2">Quiet until</label><select className="input" id="nq2" name="quiet_to" defaultValue={np.quiet_to === null ? '' : String(np.quiet_to)}><option value="">No quiet hours</option>{HOURS.map((i) => <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>)}</select></div></div>
            <p className="hint">Quiet hours hold back push and Telegram messages. The update is still in your account.</p>
          </ActionForm></div></>}
    </>}
  </>);
}
