import { PageScreen } from './PageScreen';

// Site route(s): /
export function Home({ path = '/' }: { path?: string }) { return <PageScreen path={path} />; }
