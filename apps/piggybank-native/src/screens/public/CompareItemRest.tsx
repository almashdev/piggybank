import { PageScreen } from './PageScreen';

// Site route(s): /compare/[slug]/[...rest]
export function CompareItemRest({ path }: { path: string }) { return <PageScreen path={path} />; }
