import { PageScreen } from './PageScreen';

// Site route(s): /crypto
export function Crypto({ path = '/crypto' }: { path?: string }) { return <PageScreen path={path} />; }
