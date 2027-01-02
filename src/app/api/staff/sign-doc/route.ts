import { signDocs, signStaff } from '@/server/sign-docs';

// PDFs to sign, for the team: the search of a signer and the upload (src/server/sign-docs.ts).
export const dynamic = 'force-dynamic';
const run = async (req: Request) => signDocs.staffList(req, await signStaff());
export const GET = run, POST = run;
