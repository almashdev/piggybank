import { PageScreen } from './PageScreen';

// Site route(s): /[...rest]
export function NotFound({ path = '/not-found-page' }: { path?: string }) { return <PageScreen path={path} />; }
