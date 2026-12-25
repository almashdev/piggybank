import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { LeadForm } from '@/features/site/forms';
import { publicSettings } from '@/server/public';

const path = '/contact';
export const metadata = meta({ title: 'Contact the PiggyBank team', path, description: 'Reach the PiggyBank team: the Telegram bot is the fastest way and our team replies there. You can also leave an email address and a question.' });

export default async function Page({ searchParams }: { searchParams: Promise<{ bot?: string }> }) {
  const [s, sp] = await Promise.all([publicSettings(), searchParams]);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Contact']]}>
      <div className="wrap page grid">
        <div>
          <p className="kicker">Contact</p><h1>Talk to us</h1>
          {sp.bot === 'soon' && <p className="alert" role="status">The Telegram bot link is being set up. Leave your email here and we will write to you.</p>}
          <p className="lead">The Telegram bot is the fastest way. Your message lands in our team inbox and our team replies in the same chat. Simple questions may get an automated answer first, and you can ask for a person at any time.</p>
          <TelegramButton from={path} />
          {s.support_email && <p style={{ marginTop: 24 }}>Email: <a href={`mailto:${s.support_email}`}>{s.support_email}</a></p>}
        </div>
        <div className="card"><h2>Or write by email</h2><LeadForm form="contact" path={path} withMessage /></div>
      </div>
    </Shell>
  );
}
