import { PageScreen } from './PageScreen';

// Site route(s): /reviews
export function Reviews({ path = '/reviews' }: { path?: string }) { return <PageScreen path={path} />; }
