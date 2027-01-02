import { signDocs, signStaff } from '@/server/sign-docs';

// One PDF to sign, for the team: the file, and save, send, remind, link, withdraw, reopen and copy.
export const dynamic = 'force-dynamic';
const run = async (req: Request, { params }: { params: Promise<{ id: string }> }) => signDocs.staffDoc(req, await signStaff(), (await params).id);
export const GET = run, POST = run;
