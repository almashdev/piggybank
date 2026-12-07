import { PageScreen } from './PageScreen';

// Site route(s): /in/[place]
export function InItem({ path }: { path: string }) { return <PageScreen path={path} />; }
