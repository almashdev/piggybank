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
import { cardAct } from '@/server/actions/card';
import { MotionSwitch } from '@/features/account/motion';
import { Ask, Footer, Op, Section } from '@/features/card/ui';
import { accountSignOutAction, emailChangeAction, notifySaveAction, removePasswordAction, setPasswordAction, tgLinkAction, tgUnlinkAction } from '@/server/actions/account';

interface NotifyPrefs { frequency: string; quiet_from: number | null; quiet_to: number | null; topics: Array<{ topic: string; locked_note: string | null; email: boolean; push: boolean; telegram: boolean }> }
const LABEL: Record<string, string> = { card: 'Your cards', transactions: 'Payments, declines and refunds', funding: 'Top-ups', rewards: 'Points and tiers', cases: 'Cases and disputes', concierge: 'Concierge orders', support: 'Support replies', account: 'Account and security', news: 'News from PiggyBank' };
const HOURS = Array.from({ length: 24 }, (_, i) => i);
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, pub, n] = await Promise.all([accountOptions(), publicSettings(), h.view_as ? null : proofNeed(h)]);
  const pushKey = pub.push_on ? vapidPublicKey() : '';
  const np = h.view_as ? null : await call<NotifyPrefs>('ch_notify_get', { p_sid: h.sid });
  return (<>
    <h1>Settings</h1>
    <p className="muted">{h.email ?? 'No email address yet'}</p>
    {!n ? <p className="muted">Sign-in settings cannot be changed in a read-only view. Password set: {h.has_password ? 'yes' : 'no'}. Telegram connected: {h.telegram ? 'yes' : 'no'}.</p> : <>
      <Section title="Email address"><div className="card"><ActionForm action={emailChangeAction} submit="Send the confirmation link" quiet={!!h.email}>
        <div className="field"><label className="label" htmlFor="new-email">{h.email ? 'New email address' : 'Your email address'}</label><input className="input" id="new-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="new-email" className="hint" /></div>
        <ProofField n={n} id="em-proof" />
        <p className="hint">We send a link to that address. {h.email ? 'After you confirm it, the change waits a day and your old address can stop it. Money actions wait too.' : 'Nothing changes until you open it.'} Your cards stay on this account.</p></ActionForm></div></Section>
      {o.password && h.email && <Section title="Password"><div className="card"><p className="muted">{h.has_password ? 'A password is set. The email link keeps working too.' : 'Optional. The email link always signs you in, and it is how you get back in if you forget the password.'}</p>
          <Ask label={h.has_password ? 'Change password' : 'Set a password'}><ActionForm action={setPasswordAction} submit="Save the password">
            <div className="field"><label className="label" htmlFor="pw-new">New password (12 characters or more)</label><input className="input" id="pw-new" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div>
            <div className="field"><label className="label" htmlFor="pw-again">The same password again</label><input className="input" id="pw-again" name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div>
            <ProofField n={n} id="pw-proof" /></ActionForm></Ask>
          {h.has_password && <div style={{ marginTop: 12 }}><Ask label="Remove the password"><ActionForm action={removePasswordAction} submit="Remove password" quiet><ProofField n={n} id="pwx-proof" /></ActionForm></Ask></div>}</div></Section>}
      {o.telegram && <Section title="Telegram"><div className="card">{h.telegram ? <><p>Telegram is connected. You can sign in through the bot.</p>{h.email ? <Ask label="Disconnect Telegram"><ActionForm action={tgUnlinkAction} submit="Disconnect Telegram" quiet><ProofField n={n} id="tgx-proof" /></ActionForm></Ask> : <p className="hint">Add an email address first if you want to disconnect it. Telegram is your only way to sign in now.</p>}</>
            : <div data-testid="tg-link"><p className="muted">Sign in through our bot, and get urgent messages there. The bot opens: press Start, then come back.</p><Ask label="Connect Telegram"><ActionForm action={tgLinkAction} submit="Open the bot" quiet><ProofField n={n} id="tg-proof" /></ActionForm></Ask></div>}</div></Section>}
      {np && <Section title="Notifications"><div className="card"><p className="muted">Choose how each kind of update reaches you. Security, price and payment notices always arrive.</p>
          <ActionForm action={notifySaveAction} submit="Save notifications" quiet>
            {np.topics.map((t) => <fieldset key={t.topic} className="notify"><legend>{LABEL[t.topic] ?? t.topic}</legend><div>
                {(['email', 'push', 'telegram'] as const).map((c) => <label key={c}><input type="checkbox" role="switch" className="switch" name={`${t.topic}.${c}`} defaultChecked={t[c]} aria-label={`${LABEL[t.topic] ?? t.topic} by ${c}`} /><span>{c === 'email' ? 'Email' : c === 'push' ? 'Push' : 'Telegram'}</span></label>)}</div></fieldset>)}
            <div className="field"><label className="label" htmlFor="nf">How often</label><select className="input" id="nf" name="frequency" defaultValue={np.frequency}><option value="instant">Straight away</option><option value="daily">One email a day</option><option value="weekly">One email a week</option></select></div>
            <div className="two"><div className="field"><label className="label" htmlFor="nq1">Quiet from</label><select className="input" id="nq1" name="quiet_from" defaultValue={np.quiet_from === null ? '' : String(np.quiet_from)}><option value="">No quiet hours</option>{HOURS.map((i) => <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>)}</select></div>
              <div className="field"><label className="label" htmlFor="nq2">Quiet until</label><select className="input" id="nq2" name="quiet_to" defaultValue={np.quiet_to === null ? '' : String(np.quiet_to)}><option value="">No quiet hours</option>{HOURS.map((i) => <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>)}</select></div></div>
            <p className="hint">Quiet hours hold back push and Telegram messages, in Toronto time. The update is still in your account.</p>
          </ActionForm></div></Section>}
      {pushKey && <Section title="Push on this device"><div className="card"><p className="muted">Get a notice in this browser when support replies, when a price is ready and when a payment arrives.</p><PushToggle publicKey={pushKey} as="cardholder" /></div></Section>}
      <Section title="This browser"><div className="card"><MotionSwitch /></div></Section>
      <Section title="Your data"><div className="card">{h.deletion_requested ? <ActionForm action={cardAct} submit="Keep my account" ><p><strong>We have your request to delete this account.</strong> A person confirms once the cards are closed and any balance is sent back.</p><Op op="delete_cancel" path="/account/settings" /></ActionForm>
        : <><p className="muted">Ask us to delete this account and what we hold about you. We send any balance back first.</p><Ask label="Delete my account"><ActionForm action={cardAct} submit="Ask for deletion" quiet><Op op="delete_request" path="/account/settings" />
          <div className="field"><label className="label" htmlFor="del">Type delete to confirm</label><input className="input" id="del" name="confirm" required pattern="delete" autoComplete="off" autoCapitalize="none" /></div></ActionForm></Ask></>}</div></Section>
      <form action={accountSignOutAction} style={{ marginTop: 28 }}><button className="btn" type="submit">Sign out</button></form>
      <Footer />
    </>}
  </>);
}
