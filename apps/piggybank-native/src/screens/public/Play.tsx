import { PageScreen } from './PageScreen';

// Site route(s): /play
export function Play({ path = '/play' }: { path?: string }) { return <PageScreen path={path} />; }
