// The card issuer adapter (CARD_SPEC 5.2). PiggyBank's issuer is Blowfish (blowfish.cards); its API is not shared yet,
// so this is the generic interface every issuer client implements, the Blowfish client is written against it, and the
// fake implements it in full. The conformance suite (./conformance.ts) is what we hand the issuer: implement these
// calls and events and it goes green. A card number, security code or PIN never crosses this interface: card details
// are shown only in the issuer's own secure view (createSecureDisplaySession returns a URL or a token, never a number).

export type Cents = number; // integer USD cents
export type FundingModel = 'prefunded' | 'jit'; // prefunded: the balance lives at the issuer; jit: the issuer asks us before each payment
export type CardKind = 'virtual' | 'physical' | 'disposable';
export type DeclineCode = 'insufficient_funds' | 'card_frozen' | 'limit_exceeded' | 'mcc_blocked_user' | 'mcc_blocked_program' | 'merchant_blocked' | 'channel_disabled'
  | 'wrong_cvv' | 'wrong_expiry' | 'wrong_pin' | '3ds_failed' | 'avs_mismatch' | 'preauth_hold' | 'fraud_suspected' | 'issuer_unavailable' | 'card_used' | 'currency_unsupported' | 'other';
export const DECLINE_CODES: readonly DeclineCode[] = ['insufficient_funds', 'card_frozen', 'limit_exceeded', 'mcc_blocked_user', 'mcc_blocked_program', 'merchant_blocked', 'channel_disabled',
  'wrong_cvv', 'wrong_expiry', 'wrong_pin', '3ds_failed', 'avs_mismatch', 'preauth_hold', 'fraud_suspected', 'issuer_unavailable', 'card_used', 'currency_unsupported', 'other'];
export type DisputeReason = 'not_me' | 'not_received' | 'not_as_described' | 'double_charge' | 'wrong_amount' | 'cancelled_subscription';
export type Channel = 'online' | 'pos' | 'contactless' | 'atm';

export interface IssuerCapabilities {
  fundingModel: FundingModel;
  virtualCards: boolean; physicalCards: boolean; disposableCards: boolean;
  pushProvisioning: { applePay: boolean; googlePay: boolean };
  mccControls: boolean; merchantControls: boolean; channelControls: boolean;
  outOfBand3ds: boolean; secureDisplay: 'iframe' | 'encrypted_token' | 'none';
  disputesApi: boolean; atm: boolean;
  /** the issuer takes crypto itself: a deposit address per person and coin, its rate, and a deposit webhook (the default funding path) */
  cryptoFunding?: boolean;
  /** the issuer screens inbound deposits on chain itself (our AMLBot check is then a second layer, setting card_screening_second_layer) */
  screensDeposits?: boolean;
}
export interface Limits { perTx: Cents; daily: Cents; monthly: Cents }
export interface Controls { online: boolean; inStore: boolean; contactless: boolean; atm: boolean; foreign: boolean; blockedMccs: number[]; blockedMerchantIds: string[] }
export interface Address { name: string; line1: string; line2?: string; city: string; region: string; postal: string; country: string }
/** What an issuer may tell us about a card: the last four digits and the expiry, never the number. */
export interface IssuedCard { cardId: string; last4: string; expMonth: number; expYear: number; status: 'active' | 'frozen' | 'terminated' | 'pending_ship' | 'shipped'; kind: CardKind; /** the issuer's stable fingerprint of the card number, if it gives one (never the number) */ fingerprint?: string }
export interface Merchant { name: string; id?: string; country?: string }
export interface IssuerTransaction { txId: string; authId?: string; cardId: string; amount: Cents; merchant: Merchant; mcc: number; status: 'pending' | 'settled' | 'declined' | 'reversed' | 'refund'; at: string }
export interface IssuerDispute { disputeId: string; txId: string; status: 'open' | 'representment' | 'won' | 'lost'; amount: Cents }

interface Base { eventId: string; at: string }
export type IssuerEvent = Base & (
  | { type: 'authorization.approved'; authId: string; cardId: string; amount: Cents; merchant: Merchant; mcc: number; channel?: Channel }
  | { type: 'authorization.declined'; authId: string; cardId: string; amount: Cents; merchant: Merchant; mcc: number; issuerCode: string; declineCode: DeclineCode; channel?: Channel }
  | { type: 'authorization.reversed'; authId: string; amount: Cents }
  | { type: 'transaction.cleared'; txId: string; authId?: string; cardId: string; amount: Cents; merchant?: Merchant; mcc?: number; /** the last settlement of this payment: true releases what is left of the hold, false keeps it */ final?: boolean }
  | { type: 'transaction.refund'; txId: string; originalTxId?: string; cardId: string; amount: Cents; merchant?: Merchant }
  | { type: 'chargeback.opened' | 'chargeback.won' | 'chargeback.lost' | 'chargeback.representment'; disputeId: string; txId: string; amount: Cents }
  | { type: 'card.status_changed'; cardId: string; status: 'active' | 'frozen' | 'terminated'; by: 'issuer' | 'program'; reason?: string }
  | { type: 'card.shipped' | 'card.delivered' | 'card.activated'; cardId: string; tracking?: string }
  | { type: '3ds.challenge'; challengeId: string; cardId: string; amount: Cents; merchant: Merchant; expiresAt: string }
  | { type: 'balance.adjusted'; /** below zero takes money off */ cardholderId: string; amount: Cents; reason: string }
  | { type: 'fee.charged'; cardholderId: string; amount: Cents; kind: string }
  | { type: 'deposit.seen'; depositId: string; cardholderId: string; asset: string; address: string; txHash: string; /** which output of the transfer, when it has several */ outputIndex?: number; amount: string; confirmations: number; from?: string; screening?: 'clear' | 'review' | 'blocked' }
);
export type IssuerEventType = IssuerEvent['type'];
export const EVENT_TYPES: readonly IssuerEventType[] = ['authorization.approved', 'authorization.declined', 'authorization.reversed', 'transaction.cleared', 'transaction.refund',
  'chargeback.opened', 'chargeback.won', 'chargeback.lost', 'chargeback.representment', 'card.status_changed', 'card.shipped', 'card.delivered', 'card.activated', '3ds.challenge',
  'balance.adjusted', 'fee.charged', 'deposit.seen'];

export interface AuthRequest { authId: string; cardId: string; amount: Cents; currency: string; merchant: Merchant; mcc: number; channel: Channel; country: string; /** what the cardholder is billed, when currency is not USD */ billingAmount?: Cents; billingCurrency?: string }
export interface AuthDecision { approve: boolean; declineCode?: DeclineCode; holdId?: string }
/** JIT: the issuer calls us before each payment and needs an answer inside its budget (target p99 under 300 ms). */
export interface AuthDecisionHandler { decide(req: AuthRequest): Promise<AuthDecision> }

export interface IssuerAdapter {
  readonly name: string;
  capabilities(): Promise<IssuerCapabilities>;
  createCardholder(input: { externalUserId: string; tier: string; shipping?: Address }): Promise<{ cardholderId: string }>;
  issueCard(input: { cardholderId: string; type: CardKind; design: string; limits: Limits; shipping?: Address; idempotencyKey: string }): Promise<IssuedCard>;
  getCard(cardId: string): Promise<IssuedCard>;
  freezeCard(cardId: string, reason: 'user' | 'admin' | 'fraud'): Promise<void>;
  unfreezeCard(cardId: string): Promise<void>;
  /** A physical card that reached its owner: from now on it can pay. */
  activateCard(cardId: string): Promise<void>;
  terminateCard(cardId: string, reason: 'lost' | 'stolen' | 'closed' | 'disposable_used'): Promise<void>;
  replaceCard(cardId: string, reason: 'lost' | 'stolen' | 'damaged'): Promise<IssuedCard>;
  setLimits(cardId: string, limits: Limits): Promise<void>;
  /** the picture in the wallet, when the issuer keeps one (a tier change) */
  setDesign?(cardId: string, design: string): Promise<void>;
  setControls(cardId: string, controls: Controls): Promise<void>;
  /** The issuer-hosted view of the card details, valid for ttlSeconds. The number never comes back here. */
  createSecureDisplaySession(cardId: string, viewer: { userId: string; ttlSeconds: number }): Promise<{ url?: string; token?: string; expiresAt: string }>;
  shipmentStatus?(cardId: string): Promise<{ status: string; carrier?: string; tracking?: string }>;
  creditCardholder(input: { cardholderId: string; amount: Cents; idempotencyKey: string; memo: string }): Promise<{ transferId: string }>;
  debitCardholder(input: { cardholderId: string; amount: Cents; idempotencyKey: string; memo: string }): Promise<{ transferId: string }>;
  getBalance(cardholderId: string): Promise<{ available: Cents; pending: Cents }>;
  getProgramBalance(): Promise<{ available: Cents }>;
  listTransactions(input: { cardholderId?: string; since: string; cursor?: string }): Promise<{ items: IssuerTransaction[]; next?: string }>;
  createDispute?(input: { transactionId: string; reason: DisputeReason; evidence: string[]; idempotencyKey: string }): Promise<{ disputeId: string }>;
  getDispute?(disputeId: string): Promise<IssuerDispute>;
  respond3ds?(challengeId: string, approve: boolean): Promise<void>;
  /** crypto funding at the issuer (capabilities.cryptoFunding): one deposit address per cardholder and asset, and the rate it credits at */
  depositAddress?(input: { cardholderId: string; asset: string }): Promise<{ address: string; ref: string }>;
  depositRate?(symbol: string): Promise<{ usd: number; source: string }>;
  /** The signature on the raw body, with a 5-minute timestamp tolerance. Fails closed. */
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): boolean;
  parseWebhook(rawBody: Buffer): IssuerEvent;
}

export class IssuerDown extends Error {}
export class IssuerRefused extends Error {}
