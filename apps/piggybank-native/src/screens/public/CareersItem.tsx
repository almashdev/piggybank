import { PageScreen } from './PageScreen';

// Site route(s): /careers/[slug]
export function CareersItem({ path }: { path: string }) { return <PageScreen path={path} />; }
