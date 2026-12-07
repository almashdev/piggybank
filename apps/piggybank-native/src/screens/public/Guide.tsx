import { PageScreen } from './PageScreen';

// Site route(s): /guide
export function Guide({ path = '/guide' }: { path?: string }) { return <PageScreen path={path} />; }
