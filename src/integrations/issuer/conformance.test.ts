// The conformance suite against the fake Blowfish issuer, in both funding models.
import { FakeBlowfish } from './fake.ts';
import { issuerConformance, type Harness } from './conformance.ts';

const SECRET = 'conformance-test-secret-0123456789';
for (const model of ['jit', 'prefunded'] as const) {
  issuerConformance(`fake blowfish (${model})`, async () => {
    const received: Harness['received'] = [];
    const sim = new FakeBlowfish({ model, secret: SECRET, deliver: async (headers, body) => { received.push({ headers, body }); },
      decide: { decide: async (r) => (r.amount > 100000 ? { approve: false, declineCode: 'insufficient_funds' } : { approve: true, holdId: r.authId }) } });
    return { adapter: sim, secret: SECRET, received, sim };
  });
}
