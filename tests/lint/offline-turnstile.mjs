// Preloaded into the smoke server when PB_OFFLINE_TURNSTILE=1: answers the bot check for a machine with no route to
// Cloudflare, the way Cloudflare's published test keys do (only the dummy token passes). Never imported by the app.
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith('https://challenges.cloudflare.com/turnstile/')) return real(input, init);
  const body = String(init?.body ?? '');
  return Response.json({ success: body.includes('XXXX.DUMMY.TOKEN.XXXX'), 'error-codes': [], action: '', hostname: 'localhost' });
};
