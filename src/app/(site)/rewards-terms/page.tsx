import { RulesPage, rulesMeta } from '@/features/site/LegalPage';

const path = '/rewards-terms';
export const metadata = rulesMeta(path);
export const dynamic = 'force-dynamic';
export default function Page() { return <RulesPage path={path} />; }
