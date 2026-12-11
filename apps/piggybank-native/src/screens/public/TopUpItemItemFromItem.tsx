import { PageScreen } from './PageScreen';

// Site route(s): /top-up/[coin]/[network]/from/[wallet]
export function TopUpItemItemFromItem({ path }: { path: string }) { return <PageScreen path={path} />; }
