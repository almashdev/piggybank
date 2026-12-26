'use client';
import '@almash/kit/ui/cookie-bar.css';
import { CookieBar } from '@almash/kit/ui/cookie-bar';
import { UnsentSetup } from '@/features/site/unsent';

/** Cookie notice: the kit's one compact bar (REQ-096). The site works either way; OK keeps one first-party id so a return visit is
 *  recognised. It leaves after a few seconds with no consent assumed; "Cookie choices" in the footer opens it again. */
export function CookieNotice() {
  return <><UnsentSetup /><CookieBar text="We count visits with our own first-party cookie. No ad trackers, nothing shared."
    decided={() => /(?:^|; )pb_c=/.test(document.cookie)} privacyHref="/legal/cookies" okLabel="OK" essentialLabel="Decline" reopenEvent="pb:cookies-open"
    onChoice={(c) => { void fetch('/api/consent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice: c === 'all' ? 'yes' : 'no' }) }).then(() => window.dispatchEvent(new Event('pb:cookie-choice'))); }} /></>;
}
