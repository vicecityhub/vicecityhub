/**
 * Usage: node --experimental-strip-types scripts/investigations-plan-to-sql.mjs <context.json> <plans.json>
 * Prints the validation report to stderr and the SQL to stdout. See docs/INVESTIGATIONS-CHAT-RUN.md.
 */
import { readFileSync } from 'node:fs';
import { nextFreePosition } from '../src/lib/investigations.ts';
import { plansToSql } from './lib/investigations-chat-sql.mjs';

const [ctxPath, plansPath] = process.argv.slice(2);
if (!ctxPath || !plansPath) { console.error('usage: investigations-plan-to-sql.mjs <context.json> <plans.json>'); process.exit(2); }
const { sql, report } = plansToSql(JSON.parse(readFileSync(plansPath, 'utf8')), JSON.parse(readFileSync(ctxPath, 'utf8')), nextFreePosition);
console.error(JSON.stringify(report, null, 2));
console.log(sql);
