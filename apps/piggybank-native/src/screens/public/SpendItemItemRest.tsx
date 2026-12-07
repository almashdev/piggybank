import { PageScreen } from './PageScreen';

// Site route(s): /spend/[coin]/[network]/[...rest]
export function SpendItemItemRest({ path }: { path: string }) { return <PageScreen path={path} />; }
