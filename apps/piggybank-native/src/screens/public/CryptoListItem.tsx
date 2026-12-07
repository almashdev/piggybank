import { PageScreen } from './PageScreen';

// Site route(s): /crypto-list/[letter]
export function CryptoListItem({ path }: { path: string }) { return <PageScreen path={path} />; }
