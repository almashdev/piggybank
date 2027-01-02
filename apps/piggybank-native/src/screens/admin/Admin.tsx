import { P, Row } from '../../ui/ui';
import { when } from '../../admin-form';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { useGo } from '../staff/kit';
import { Page, Section, Tiles, rd } from './kit';

// The Admin overview (the site's /admin): the state of the site in one look, then every Admin page in the site's menu order.
interface H { owner_steps: Array<{ done_at: string | null }>; audit_chain_ok: boolean }
interface S { indexable: number; facts: unknown[] }
export const ADMIN_MENU: Array<[string, string, string]> = [['AdminReplies', 'Saved replies', 'Ready answers for the inbox and cases'], ['AdminTelegram', 'Telegram bot', 'What people see of the bot, and its groups'], ['AdminCards', 'Cards', 'Balances, approvals, declines, tiers and rules'], ['StaffGrowth', 'Growth desk', 'Links, holiday emails and where sign-ups come from'], ['AdminSocial', 'Social', 'Calendar, approvals and results'], ['AdminStatus', 'Status page', 'Components and incidents'], ['AdminTransparency', 'Transparency', 'Balance statements and changes of terms'], ['AdminAlerts', 'Staff alerts', 'Who hears about what, and how'], ['AdminSettings', 'Settings', 'Wording, switches and limits'],
  ['AdminSeo', 'SEO and facts', 'Coins, networks, wallets and facts'], ['AdminEmails', 'Emails', 'The outbox and the catalogue'], ['AdminConcierge', 'Concierge', 'Partner businesses, addresses and requests'], ['AdminMoney', 'Tax, codes and invoices', 'Tax rules and promo codes'],
  ['AdminAccounting', 'Accounting', 'The books: trial balance, profit and loss, GST/HST'], ['AdminBooks', 'Bills and rates', 'Bills, invoices we send, payments, exchange rates and a check of the books'], ['AdminProfit', 'Profit', 'What the card earns and costs, for each cardholder'], ['AdminLicensing', 'Licensing', 'Licensees: plan, keys, invoices and domain'], ['AdminReferrals', 'Referral partners', 'Partners, rates and commission'], ['AdminCampaigns', 'Campaigns', 'News by email'], ['AdminKpis', 'KPIs', 'The numbers of the last 30 days'],
  ['AdminReports', 'Reports', 'One row a day'], ['AdminUsage', 'Usage', 'Daily ceilings'], ['AdminCareers', 'Careers', 'Interviews, roles and applications'], ['AdminGames', 'Prize game', 'Prizes, plays and codes'], ['AdminHealth', 'Health and owner steps', 'Background jobs and owner steps'],
  ['AdminSelfHealing', 'Self-healing', 'What the site fixed and what needs you'], ['StaffAgents', 'Agents', 'What waits, what each run did, and the switch'], ['AdminAudit', 'Audit log', 'Every sensitive change'], ['AdminAcademy', 'Academy setup', 'Lessons, quizzes and the gate'], ['AdminDocuments', 'Documents to sign', 'Send a document, get the signed PDF back'], ['StaffDocuments', 'PDFs to sign', 'Upload any PDF, place the fields, send it to sign'], ['AdminAgreements', 'Staff agreements', 'Who signed'],
  ['AdminDeck', 'Investor deck', 'The slides and updates'], ['AdminInvestors', 'Investors', 'Documents and people in the investor portal'], ['AdminCardsSimulator', 'Issuer simulator', 'Test events for one cardholder']];

interface Light { key: string; name: string; level: 'green' | 'amber' | 'red'; detail: string; at: string | null; href: string }
const LIGHT = { green: { word: 'Good', tone: 'ok' }, amber: { word: 'Look', tone: 'warn' }, red: { word: 'Fix', tone: 'bad' } } as const;

export function Admin() {
  const { push } = useNav();
  const { staff } = useAuth();
  const go = useGo();
  return (
    <Page load={async () => {
      const [h, s, d, l] = await Promise.all([rd<H>('health'), rd<S>('seo'), rd<Record<string, number>>('dashboard', {}, 'staff'), rd<Light[]>('health_strip')]);
      if (!h.ok) return h; if (!s.ok) return s;
      return { ok: true as const, data: { h: h.data, s: s.data, d: d.ok ? d.data : {}, lights: l.ok ? l.data : [] } };
    }}
    blocks={({ h, s, d, lights }) => {
      const open = h.owner_steps.filter((x) => !x.done_at).length, bad = lights.filter((l) => l.level === 'red').length, wait = d.unanswered ?? 0;
      return [
        { id: 'about', node: <P quiet>The state of the business in one look. The daily work list is on Today.</P> },
        { id: 'lights', node: <Section title={bad ? `${bad} ${bad === 1 ? 'part needs' : 'parts need'} fixing` : lights.length ? 'Everything runs' : 'Health could not load'}>
          {lights.map((l) => <Row key={l.key} title={l.name} detail={`${l.detail}. ${l.at ? `Last: ${when(l.at)}` : 'Nothing on record yet'}`} state={LIGHT[l.level].word} tone={LIGHT[l.level].tone} onPress={() => go(l.href)} />)}</Section> },
        { id: 'tiles', node: <Tiles items={[
          { k: 'People waiting for a reply', v: wait, warn: wait > 0, onPress: () => go('/staff/inbox') }, { k: 'Leads without an owner', v: d.leads_unowned ?? 0, onPress: () => go('/staff/leads?status=new&owner=none') },
          { k: 'Owner steps still open', v: open, warn: open > 0, onPress: () => push('AdminHealth') },
          { k: 'Audit log chain', v: h.audit_chain_ok ? 'Intact' : 'Broken', warn: !h.audit_chain_ok, onPress: () => push('AdminAudit') }]} /> },
        { id: 'pages', node: <Row title={`Search pages in the sitemap: ${s.indexable}. Facts entered: ${s.facts.length}`} onPress={() => push('AdminSeo')} /> },
        ...(s.facts.length === 0 ? [{ id: 'nofacts', node: <Section title="Enter the issuer-approved facts" hint="No fees, limits or accepted coins are entered yet, so the fees page says the schedule is being confirmed and no coin page is public." /> }] : []),
        ...ADMIN_MENU.map(([n, l, hint]) => ({ id: n, find: `${l} ${hint}`, node: <Row title={l} detail={hint} onPress={() => push(n)} /> })),
        ...(staff?.role === 'super_admin' ? [{ id: 'AdminStaff', find: 'Team', node: <Row title="Team" detail="Who can sign in" onPress={() => push('AdminStaff')} /> }] : [])
      ];
    }} />
  );
}
