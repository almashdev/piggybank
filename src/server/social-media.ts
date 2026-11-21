import 'server-only';
import { env } from '@/lib/server/env';
import { signMediaToken } from '@/integrations/social/media';

// The link a platform fetches a post's file from: signed, one file, short-lived. Nothing in the bucket is ever public.
export const mediaSecret = () => `${env.cookieSecret()}:social-media`;
export const signedMediaUrl = (key: string, ttlSecs: number) => `${env.origin()}/api/social-media/${signMediaToken(mediaSecret(), key, ttlSecs)}`;
