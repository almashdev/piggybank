import Script from 'next/script';
import { AppleRelayNote } from '@almash/kit/forms/relay-note';
import { headers } from 'next/headers';
import { env } from '@/lib/server/env';
import { ActionForm } from '@/components/client';
import { Unsent } from './unsent';
import { applyAction, leadAction, playAction } from '@/server/actions/public';

/** The bot check on every form that `formGuard` checks (public forms and the cardholder sign-in), when a site key is
 *  configured. A hidden honeypot field catches simple bots either way. */
export async function Guard() {
  const nonce0 = (await headers()).get('x-nonce') ?? undefined;  // reading headers makes this render at run time, so the key is never baked into the build
  const key = env.turnstileSiteKey();
  const nonce = nonce0;
  return (<>
    <div className="sr" aria-hidden="true"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    {key && <><div className="cf-turnstile" data-sitekey={key} data-theme="dark" data-size="flexible" /><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" nonce={nonce} /></>}
  </>);
}
const Consent = () => <label className="tick"><input type="checkbox" name="consent_marketing" /><span>Also send me PiggyBank news by email. Optional.</span></label>;

export function LeadForm({ form, path, withMessage }: { form: string; path: string; withMessage?: boolean }) {
  return (
    <ActionForm action={leadAction} submit="Send" keep={`lead-${form}`}>
      <input type="hidden" name="form" value={form} /><input type="hidden" name="path" value={path} /><Unsent form={form} path={path} />
      <div className="field"><label className="label" htmlFor={`${form}-email`}>Email</label><input className="input" id={`${form}-email`} name="email" type="email" autoComplete="email" required maxLength={254} data-track="form_started" /><AppleRelayNote inputId={`${form}-email`} className="hint" /></div>
      {withMessage && <>
        <div className="field"><label className="label" htmlFor={`${form}-name`}>Name (optional)</label><input className="input" id={`${form}-name`} name="name" autoComplete="given-name" maxLength={120} /></div>
        <div className="field"><label className="label" htmlFor={`${form}-message`}>Your question</label><textarea className="input" id={`${form}-message`} name="message" maxLength={2000} required /></div>
      </>}
      <Consent /><Guard />
    </ActionForm>
  );
}
export function ApplyForm({ slug }: { slug: string }) {
  return (
    <ActionForm action={applyAction} submit="Send my application" keep={`apply-${slug}`}>
      <input type="hidden" name="slug" value={slug} />
      <div className="field"><label className="label" htmlFor="a-name">Name</label><input className="input" id="a-name" name="name" autoComplete="name" required maxLength={120} /></div>
      <div className="field"><label className="label" htmlFor="a-email">Email</label><input className="input" id="a-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="a-email" className="hint" /></div>
      <div className="field"><label className="label" htmlFor="a-tg">Telegram name (optional)</label><input className="input" id="a-tg" name="telegram" maxLength={64} /></div>
      <div className="field"><label className="label" htmlFor="a-link">Link to your work or profile (optional)</label><input className="input" id="a-link" name="link" type="url" maxLength={300} /></div>
      <div className="field"><label className="label" htmlFor="a-note">Why this role</label><textarea className="input" id="a-note" name="note" maxLength={3000} required /></div>
      <Guard />
    </ActionForm>
  );
}
export function PlayForm() {
  return (
    <ActionForm action={playAction} submit="Play" reveal keep="play">
      <input type="hidden" name="path" value="/play" />
      <div className="field"><label className="label" htmlFor="g-email">Email (we send your prize code here)</label><input className="input" id="g-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="g-email" className="hint" /></div>
      <Consent /><Guard />
    </ActionForm>
  );
}
