// The live Blowfish (blowfish.cards, also called Pufferfish) client. Blowfish has not shared its API yet and publishes
// no developer documentation, so this follows the generic interface and fails closed: every call refuses and no webhook
// verifies until the endpoints, the signing scheme and the keys are filled in. docs/product/ISSUER_REQUIREMENTS.md is
// what we sent them; src/integrations/issuer/conformance.ts must go green against their sandbox before go-live.
import { IssuerDown, type IssuerAdapter, type IssuerEvent } from './adapter.ts';
import { normalizeEvent, verify, SIG_HEADER } from './normalize.ts';

export interface BlowfishConfig { baseUrl?: string; apiKey?: string; webhookSecret?: string }
export function blowfishIssuer(cfg: BlowfishConfig): IssuerAdapter {
  const no = async (): Promise<never> => { throw new IssuerDown('The Blowfish connection is not set up yet (its API is not shared).'); };
  return {
    name: 'blowfish',
    capabilities: async () => ({ fundingModel: 'jit', virtualCards: true, physicalCards: true, disposableCards: false, pushProvisioning: { applePay: false, googlePay: false },
      mccControls: false, merchantControls: false, channelControls: false, outOfBand3ds: false, secureDisplay: 'none', disputesApi: false, atm: false, cryptoFunding: true, screensDeposits: false }),
    // Blowfish funding is the default path: its deposit address per person and coin, its rate, its deposit webhook
    depositAddress: no, depositRate: no,
    createCardholder: no, issueCard: no, getCard: no, freezeCard: no, unfreezeCard: no, activateCard: no, terminateCard: no, replaceCard: no, setLimits: no, setControls: no,
    createSecureDisplaySession: no, creditCardholder: no, debitCardholder: no, getBalance: no, getProgramBalance: no, listTransactions: no,
    // until Blowfish names its own scheme the platform's signing applies; with no secret nothing verifies
    verifyWebhook: (headers, raw) => !!cfg.baseUrl && !!cfg.apiKey && verify(cfg.webhookSecret, headers[SIG_HEADER], raw),
    parseWebhook: (raw): IssuerEvent => normalizeEvent(JSON.parse(raw.toString('utf8')))
  };
}
