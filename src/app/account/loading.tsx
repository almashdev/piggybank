import { PageSkeleton } from '@/components/Skeleton';

// Shown the instant a route starts loading, so the page responds at once (skeleton shaped like the content).
export default function Loading() {
  return <PageSkeleton table={false} />;
}
