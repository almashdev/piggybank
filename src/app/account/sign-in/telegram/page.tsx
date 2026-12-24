import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { botLink } from '@/integrations/telegram';
import { accountOptions, getHolder, tgCode, TG_BROWSER, TG_TOKEN } from '@/server/account';
import { tgLoginFinishAction } from '@/server/actions/account';

// Sign in through the bot: open the bot from here, tap the number this page shows, then continue. The number is tied to
// this browser, so a link somebody else sent you cannot sign them in to your account.
export default async function Page() {
  if (await getHolder()) redirect('/account');
  const jar = await cookies(), secret = jar.get(TG_BROWSER)?.value ?? '', token = jar.get(TG_TOKEN)?.value ?? '', o = await accountOptions();
  if (!o.telegram || !o.bot || !/^[A-Za-z0-9_-]{30,80}$/.test(secret) || !/^[A-Za-z0-9_-]{20,56}$/.test(token)) redirect('/account/sign-in');
  return (<>
    <p className="kicker">Your account</p><h1>Sign in with Telegram</h1>
    <ol className="steps">
      <li><a className="btn btn--primary btn--tg" href={botLink(o.bot, `login_${token}`)} target="_blank" rel="noopener nofollow">Open the bot</a> and press Start.</li>
      <li>The bot shows three numbers. Tap this one: <strong className="mono" data-testid="tg-code" style={{ fontSize: '1.4rem', letterSpacing: 3 }}>{tgCode(secret)}</strong></li>
      <li>Come back here and continue.</li>
    </ol>
    <p className="hint">Only tap a number if you opened this page yourself just now. It works for 10 minutes. No buttons in the bot? Send it the number.</p>
    <ActionForm action={tgLoginFinishAction} submit="Continue"><input type="hidden" name="go" value="1" /></ActionForm>
    <p><Link href="/account/sign-in">Use the email link instead</Link></p>
  </>);
}
