import { PageScreen } from './PageScreen';

// Site route(s): /search
export function Search({ path = '/search' }: { path?: string }) { return <PageScreen path={path} />; }
