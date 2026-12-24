// The PiggyBank staff agreement, shown before the academy opens. Plain words. The version is the setting
// staff_agreement_version: change the wording, change the setting, and everybody signs again.
// DRAFT: have a lawyer read it before the first hire signs it (docs/handoff/GO_LIVE.md).
export interface Clause { id: string; title: string; body: string; contractorOnly?: boolean }
export const AGREEMENT: Clause[] = [
  { id: 'nda', title: 'Keep PiggyBank information private', body: 'You will not share or use what you learn here for anything but your work for PiggyBank: cardholder details, the team portal, prices, partners, plans and how the systems work. This continues after you stop working with us.' },
  { id: 'data', title: 'Cardholder data', body: 'Never ask for or keep identity documents, card numbers, CVV codes, PINs, seed phrases or private keys. Open a cardholder account only to help that person.' },
  { id: 'nonsolicit', title: 'Do not take our people or customers', body: 'For 12 months after you stop, you will not ask PiggyBank cardholders, partners or team members to leave or to work for someone else because of what you learned here.' },
  { id: 'noncompete', title: 'No competing work while engaged', body: 'While you work with us as a contractor, and for 6 months after, you will not run or work for a competing crypto card service in the same markets.', contractorOnly: true }
];
export const clausesFor = (engagement: 'employee' | 'contractor') => AGREEMENT.filter((c) => !c.contractorOnly || engagement === 'contractor');
