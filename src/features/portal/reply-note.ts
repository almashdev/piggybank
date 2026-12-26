/** Where a support reply arrives, as the database answers it (app._reply_reach, 0122). */
export type Reach = 'email' | 'telegram' | 'off' | 'none';
const NOTE: Record<Reach, string> = {
  email: 'Saved here and sent by email.', telegram: 'Saved here and sent by Telegram: no email reaches this person.',
  off: 'Saved in their account only: they switched these messages off.', none: 'Saved in their account only: no email or Telegram reaches this person.'
};
export const replyNote = (r: Reach | undefined): string => NOTE[r ?? 'email'];
