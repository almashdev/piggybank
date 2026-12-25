import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { num } from '@/features/site/figures';
import { Band, Top } from '@/features/site/Parts';
import { TITLES, VAULT, vaultGet } from '@/features/site/product';
import { VaultPick } from '@/features/site/VaultPick';
import { siteData } from '@/server/site-data';

const path = '/vault';
export const metadata = meta({ ...TITLES[path], path, image: '/og?v=vault' });
export default async function Page() {
  const d = await siteData();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Tiers', '/tiers'], ['Vault']]} wide>
      <Top h1={d && d.vault.total !== 100 ? `${num(d.vault.total)} cards. Yours has a number.` : VAULT.h1} lead={VAULT.lead} from={path} cta="Ask for a number" />
      {d && <>
        {d.vault.total > 0 && <section className="wrap"><VaultPick free={d.vault.free} total={d.vault.total} /></section>}
        <Band title="What comes with it"><dl className="vows">{VAULT.points(d).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Band>
        <Band title="Two ways to get one" text={vaultGet(d)} tone="end"><div className="row"><TelegramButton from={path} label="Start in the bot" /><Link className="btn" href="/tiers">Compare the tiers</Link></div>
          <p className="after">The count above is the live list of numbers. A number is held for you when your order is placed.</p></Band></>}
    </Shell>
  );
}
