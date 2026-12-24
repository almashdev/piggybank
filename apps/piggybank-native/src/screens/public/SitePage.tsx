import { PageScreen } from './PageScreen';

// Any public page the app has no screen name for: the server answers with its blocks (or "page not found") by its address. A
// new page on the website opens here with no app update.
export function SitePage({ path }: { path: string }) { return <PageScreen path={path} />; }
