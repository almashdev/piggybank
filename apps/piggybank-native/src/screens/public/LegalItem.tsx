import { PageScreen } from './PageScreen';

// Site route(s): /legal/[doc]
export function LegalItem({ path }: { path: string }) { return <PageScreen path={path} />; }
