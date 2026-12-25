import { KeyPageView, keyMeta } from '@/features/site/KeyPageView';

const path = '/licensing';
export const generateMetadata = () => keyMeta(path);
export default function Page() { return <KeyPageView path={path} ask />; }
