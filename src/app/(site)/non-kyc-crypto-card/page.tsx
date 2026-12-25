import { KeyPageView, keyMeta } from '@/features/site/KeyPageView';

const path = '/non-kyc-crypto-card';
export const generateMetadata = () => keyMeta(path);
export default function Page() { return <KeyPageView path={path} />; }
