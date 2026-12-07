import { PageScreen } from './PageScreen';

// Site route(s): /about
export function About({ path = '/about' }: { path?: string }) { return <PageScreen path={path} />; }
