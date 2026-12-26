'use client';
import { useEffect } from 'react';
import { CaptureForm, forgetUnsent, LeadsSetup } from '@almash/kit/leads/capture';

const declined = () => /(?:^|; )pb_c=no(?:;|$)/.test(document.cookie);
const Setup = () => <LeadsSetup brand="PiggyBank" endpoint="/api/lead/typed" allowed={() => !declined()} />;
/** Once, beside the cookie notice, on every page: what a visitor typed before they declined the cookie is deleted, also when they decline it
 *  on a page with no form. */
export function UnsentSetup() {
  useEffect(() => {
    const chose = () => { if (declined()) forgetUnsent(); };
    window.addEventListener('pb:cookie-choice', chose);
    return () => window.removeEventListener('pb:cookie-choice', chose);
  }, []);
  return <Setup />;
}
/** In an email form: the address of a person who leaves before sending is kept, so somebody can help them finish. It brings
 *  the setup itself, because the cookie notice loads later than the form. */
export function Unsent({ form, path }: { form: string; path: string }) { return <><Setup /><CaptureForm form={form} about={path} /></>; }
