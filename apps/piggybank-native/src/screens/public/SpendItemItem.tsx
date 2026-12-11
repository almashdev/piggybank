import { PageScreen } from './PageScreen';

// Site route(s): /spend/[coin]/[network]
export function SpendItemItem({ path }: { path: string }) { return <PageScreen path={path} />; }
