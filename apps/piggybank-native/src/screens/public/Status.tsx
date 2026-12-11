import { PageScreen } from './PageScreen';

// Site route(s): /status
export function Status({ path = '/status' }: { path?: string }) { return <PageScreen path={path} />; }
