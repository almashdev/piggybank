// Writes db/migrations/0021_ledger.sql: the hand-written head and tail around the rendered package block.
import { readFileSync, writeFileSync } from 'node:fs';
import { BEGIN, END, ledgerSql } from './ledger-params.mjs';
const { version, sql } = await ledgerSql();
const here = new URL('./sql/', import.meta.url);
const out = `${readFileSync(new URL('0021_head.sql', here), 'utf8')}${BEGIN}\n${sql.trim()}\n${END}\n${readFileSync(new URL('0021_tail.sql', here), 'utf8')}`;
writeFileSync(new URL('../db/migrations/0021_ledger.sql', import.meta.url), out);
console.log('wrote db/migrations/0021_ledger.sql');
