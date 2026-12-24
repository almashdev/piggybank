#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// The first account, once.
//   on a server:   pb admin create piggybank <email> "<name>"   (runs this file with --hash inside the app's container)
//   on a laptop:   DATABASE_URL=... node --experimental-strip-types scripts/bootstrap-owner.mjs owner@example.test "Name"
// Prints a first password once. The owner signs in, sets up the authenticator and saves the recovery codes.
import { hashPassword, newSetupPassword } from '../src/lib/auth/password.ts';

const [email, name] = process.argv.slice(2);
const pw = process.env.PB_FIRST_PASSWORD || newSetupPassword();
if (email === '--hash') { console.log(`${pw}\n${await hashPassword(pw)}`); process.exit(0); }
if (!email || !name || !process.env.DATABASE_URL) { console.error('usage: DATABASE_URL=... node scripts/bootstrap-owner.mjs <email> "<name>"'); process.exit(2); }
const { default: postgres } = await import('postgres');
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  await sql`select app.bootstrap_owner(p_email => ${email}, p_name => ${name}, p_password_hash => ${await hashPassword(pw)})`;
  console.log(process.env.PB_FIRST_PASSWORD ? 'Super admin created.' : `Super admin created. First password (shown once): ${pw}`);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await sql.end(); }
