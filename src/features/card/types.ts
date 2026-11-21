// Shapes shared by the Admin and staff screens of the card program.
export type Ship = { id: string; card: string; holder: string; tier: string; vault_number: number | null; card_status: string; status: string; country: string | null; tracking: string | null; fee_cents: number; has_address: boolean; at: string; shipped_at: string | null; delivered_at: string | null };
