import { PageScreen } from './PageScreen';

// Site route(s): /spend/[coin]
export function SpendItem({ path }: { path: string }) { return <PageScreen path={path} />; }
