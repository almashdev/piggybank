import { PageScreen } from './PageScreen';

// Site route(s): /crypto/[coin]/[[...rest]]
export function CryptoItemRest({ path }: { path: string }) { return <PageScreen path={path} />; }
