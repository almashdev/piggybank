import 'server-only';
import { earnedPages } from '@almash/kit/src/seo/earned.ts';
import { call } from '@/lib/db/repo';

/** Pages people found in search (REQ-112, pb.seo_earned): the gate that keeps weak pages out of search never hides them. A place where the
 *  card is not offered, and a page whose text breaks a rule, stay out whatever people found. */
export const found = earnedPages({ load: () => call<string[]>('seo_earned_paths') });
