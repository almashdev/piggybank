import { PageScreen } from './PageScreen';

// Site route(s): /contact
export function Contact({ path = '/contact' }: { path?: string }) { return <PageScreen path={path} />; }
