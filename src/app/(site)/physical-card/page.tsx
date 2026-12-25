import { KeyPageView, keyMeta } from '@/features/site/KeyPageView';

const path = '/physical-card';
export const generateMetadata = () => keyMeta(path);
export default function Page() { return <KeyPageView path={path} />; }
