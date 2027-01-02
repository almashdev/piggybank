// How long the words of an email stay true, in minutes: a number, or the variable that carries it (pure). When the provider is away for longer, the
// outbox drops the email (0120): "10 minutes are left to pay" an hour late sends a person to a price that is gone. mail-limits.test.ts holds this
// list to every email that names a limit.
export const GOOD_FOR: Record<string, number | 'minutes'> = {
  cardholder_magic_link: 20, cardholder_pin_reset: 30, investor_sign_in: 30, cardholder_email_change: 60, concierge_quote_reminder: 'minutes', card_3ds: 'minutes',
  staff_holiday_greeting: 600   // a greeting of yesterday is not sent: written from 10 AM, gone by the evening
};
/** When the email is too late to send, or undefined when its words do not age. */
export function goodUntil(code: string, vars: Record<string, unknown>, now = Date.now()): string | undefined {
  const g = GOOD_FOR[code], m = g === 'minutes' ? Number(vars.minutes) || 5 : g;
  return m ? new Date(now + m * 60_000).toISOString() : undefined;
}
