import { Row } from '../../ui/ui';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { Page, Section, Tiles, rd } from './kit';

// The Admin overview (the site's /admin): the state of the site in one look, then every Admin page in the site's menu order.
interface H { jobs: Array<{ job: string; ok: boolean }>; owner_steps: Array<{ done_at: string | null; needed_for: string }>; schema: number; audit_chain_ok: boolean }
interface S { indexable: number; indexnow_waiting: number; facts: unknown[] }
export const ADMIN_MENU: Array<[string, string, string]> = [['AdminCards', 'Cards', 'Balances, approvals, declines, tiers and rules'], ['AdminSocial', 'Social', 'Calendar, approvals and results'], ['AdminStatus', 'Status page', 'Components and incidents'], ['AdminTransparency', 'Transparency', 'Balance statements and changes of terms'], ['AdminAlerts', 'Staff alerts', 'Who hears about what, and how'], ['AdminSettings', 'Settings', 'Wording, switches and limits'],
  ['AdminSeo', 'SEO and facts', 'Coins, networks, wallets and facts'], ['AdminEmails', 'Emails', 'The outbox and the catalogue'], ['AdminConcierge', 'Concierge', 'Partner businesses, addresses and requests'], ['AdminMoney', 'Tax, codes and invoices', 'Tax rules and promo codes'],
  ['AdminAccounting', 'Accounting', 'The books: trial balance, profit and loss, GST/HST'], ['AdminReferrals', 'Referral partners', 'Partners, rates and commission'], ['AdminCampaigns', 'Campaigns', 'News by email'], ['AdminKpis', 'KPIs', 'The numbers of the last 30 days'],
  ['AdminReports', 'Reports', 'One row a day'], ['AdminUsage', 'Usage', 'Daily ceilings'], ['AdminCareers', 'Careers', 'Roles and applications'], ['AdminGames', 'Prize game', 'Prizes, plays and codes'], ['AdminHealth', 'Health and owner steps', 'Jobs, owner steps and bug reports'],
  ['AdminSelfHealing', 'Self-healing', 'What the site fixed and what needs you'], ['StaffAgents', 'Agents', 'What waits, what each run did, and the switch'], ['AdminAudit', 'Audit log', 'Every sensitive change'], ['AdminAcademy', 'Academy setup', 'Lessons, quizzes and the gate'], ['AdminAgreements', 'Staff agreements', 'Who signed'],
  ['AdminDeck', 'Investor deck', 'The slides and updates'], ['AdminInvestors', 'Investors', 'Documents and people in the investor portal'], ['AdminCardsSimulator', 'Issuer simulator', 'Test events for one cardholder']];

export function Admin() {
  const { push } = useNav();
  const { staff } = useAuth();
  return (
    <Page load={async () => {
      const [h, s, d] = await Promise.all([rd<H>('health'), rd<S>('seo'), rd<Record<string, number>>('dashboard', {}, 'staff')]);
      if (!h.ok) return h; if (!s.ok) return s; if (!d.ok) return d;
      return { ok: true as const, data: { h: h.data, s: s.data, d: d.data } };
    }}
    blocks={({ h, s, d }) => {
      const failing = h.jobs.filter((j) => !j.ok).length, open = h.owner_steps.filter((x) => !x.done_at && x.needed_for === 'R1').length;
      return [
        { id: 'tiles', node: <Tiles items={[
          { k: 'Background jobs failing', v: failing, warn: failing > 0, onPress: () => push('AdminHealth') }, { k: 'Owner steps still open', v: open, warn: open > 0, onPress: () => push('AdminHealth') },
          { k: 'Search pages in the sitemap', v: s.indexable, onPress: () => push('AdminSeo') }, { k: 'Facts entered', v: s.facts.length, warn: s.facts.length === 0, onPress: () => push('AdminSeo') },
          { k: 'Chats waiting', v: d.unanswered ?? 0 }, { k: 'Leads without an owner', v: d.leads_unowned ?? 0 },
          { k: 'Audit log chain', v: h.audit_chain_ok ? 'Intact' : 'Broken', warn: !h.audit_chain_ok, onPress: () => push('AdminAudit') }, { k: 'Database schema', v: h.schema }]} /> },
        ...(s.facts.length === 0 ? [{ id: 'nofacts', node: <Section title="Enter the issuer-approved facts" hint="No fees, limits or accepted coins are entered yet, so the fees page says the schedule is being confirmed and no coin page is public." /> }] : []),
        ...ADMIN_MENU.map(([n, l, hint]) => ({ id: n, find: `${l} ${hint}`, node: <Row title={l} detail={hint} onPress={() => push(n)} /> })),
        ...(staff?.role === 'super_admin' ? [{ id: 'AdminStaff', find: 'Team', node: <Row title="Team" detail="Who can sign in" onPress={() => push('AdminStaff')} /> }] : [])
      ];
    }} />
  );
}
