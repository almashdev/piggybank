import { redirect } from 'next/navigation';

// The old form is gone: Report a bug is the kit's button in the staff menu (0054). The address stays for the native app and old links.
export default function Page() {
  redirect('/staff/bug-reports');
}
