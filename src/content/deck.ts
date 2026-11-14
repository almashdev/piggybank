import type { Deck } from '@kit/learn/index.ts';

// The investor deck's slides (kit learn): see docs/kit/guides-academy-deck.md in the platform repo. Every figure names
// its source; never a number, review or price that cannot be traced. The slides below are placeholders.
export const deck: Deck = {
  business: 'PiggyBank',
  title: 'PiggyBank: investor deck',
  slides: [
    { kind: 'title', title: 'PiggyBank', subtitle: 'The investor deck is being written.' },
    { kind: 'updates', title: 'Latest updates', count: 3 }
  ]
};
