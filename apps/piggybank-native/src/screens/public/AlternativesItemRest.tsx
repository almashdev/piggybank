import { PageScreen } from './PageScreen';

// Site route(s): /alternatives/[card]/[...rest]
export function AlternativesItemRest({ path }: { path: string }) { return <PageScreen path={path} />; }
