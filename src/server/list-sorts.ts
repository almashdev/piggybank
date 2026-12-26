import 'server-only';
import { savedSorts, type ListSort, type SavedSorts } from '@almash/kit/list';
import { call } from '@/lib/db/repo';

/** The sort this person chose for each list (0110); none when the database does not answer: a list then opens in its own order. */
export const sortsOf = async (staff: string): Promise<SavedSorts> => savedSorts(await call('list_sorts', { p_person: staff }).catch(() => null));
export const saveSort = (staff: string, list: string, sort: ListSort): Promise<unknown> => call('list_sort_save', { p_person: staff, p_list: list, p_sort: sort });
