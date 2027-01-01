import Link from 'next/link';
import { Head } from '@/features/portal/ui';

export const metadata = { title: 'Not found' };
// A record that is gone or a mistyped address inside the portal: the menu stays, and the way back is the first page.
export default function NotFound() { return (<><Head title="We could not find that" purpose="The record may be removed, or the address is mistyped." /><p>Pick a page in the menu, or search for it by name or number.</p><p className="row"><Link className="btn btn--primary" href="/admin">Back to your first page</Link></p></>); }
