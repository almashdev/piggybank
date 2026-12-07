import { PageScreen } from './PageScreen';

// Site route(s): /compare/[slug]
export function CompareItem({ path }: { path: string }) { return <PageScreen path={path} />; }
