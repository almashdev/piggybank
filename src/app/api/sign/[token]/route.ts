import { signDocs } from '@/server/sign-docs';

// The person who signs: the PDF to read, their answers and signature, and the signed copy. The private link is the key.
export const dynamic = 'force-dynamic';
const run = async (req: Request, { params }: { params: Promise<{ token: string }> }) => signDocs.signer(req, (await params).token);
export const GET = run, POST = run;
