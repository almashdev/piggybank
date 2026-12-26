'use client';
import { useEffect } from 'react';
import { CaptureForm, forgetUnsent, LeadsSetup } from '@almash/kit/leads/capture';

const declined = () => /(?:^|; )pb_c=no(?:;|$)/.test(document.cookie);
/** In an email form: the address of a person who leaves before sending is kept, so somebody can help them finish. Not for a visitor who
 *  declined the cookie: what they typed before that is deleted. */
export function Unsent({ form, path }: { form: string; path: string }) {
  useEffect(() => {
    const chose = () => { if (declined()) forgetUnsent(); };
    window.addEventListener('pb:cookie-choice', chose);
    return () => window.removeEventListener('pb:cookie-choice', chose);
  }, []);
  return <><LeadsSetup brand="PiggyBank" endpoint="/api/lead/typed" allowed={() => !declined()} /><CaptureForm form={form} about={path} /></>;
}
