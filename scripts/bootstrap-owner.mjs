#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// The first account, once: DATABASE_URL=... node scripts/bootstrap-owner.mjs owner@example.test "Name"
// Prints a first password once. The owner signs in, sets up the authenticator and saves the recovery codes.
import postgres from 'postgres';
import { hashPassword, newSetupPassword } from '../src/lib/auth/password.ts';

const [email, name] = process.argv.slice(2);
if (!email || !name || !process.env.DATABASE_URL) { console.error('usage: DATABASE_URL=... node scripts/bootstrap-owner.mjs <email> "<name>"'); process.exit(2); }
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const pw = process.env.PB_FIRST_PASSWORD || newSetupPassword();
try {
  await sql`select app.bootstrap_owner(p_email => ${email}, p_name => ${name}, p_password_hash => ${await hashPassword(pw)})`;
  console.log(process.env.PB_FIRST_PASSWORD ? 'Super admin created.' : `Super admin created. First password (shown once): ${pw}`);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await sql.end(); }
