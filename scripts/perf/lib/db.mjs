// Statement counts and database time from pg_stat_statements, and bytes sent to the server from `ss`.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { assertLocalDatabase } from './safety.mjs';

const run = promisify(execFile);
const EMPTY = { statements: null, dbTimeMs: null, rows: null, queries: [] };

export async function openDatabaseStats(env) {
  const client = new pg.Client(assertLocalDatabase(env));
  await client.connect();
  let available = true;
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    await client.query('SELECT count(*) FROM pg_stat_statements');
  } catch (error) {
    available = false;
    console.warn(`Statement counts are off: ${error.message}. See "Bench database" in scripts/perf/README.md.`);
  }
  return {
    available,
    async reset() {
      if (available) await client.query('SELECT pg_stat_statements_reset()');
    },
    /** Everything the database ran since reset(), without this module's own statements. */
    async read() {
      if (!available) return EMPTY;
      const { rows } = await client.query(
        `SELECT query, calls::int, rows::int, total_exec_time + total_plan_time AS ms
           FROM pg_stat_statements
          WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND query NOT ILIKE '%pg_stat_statements%'
          ORDER BY calls DESC, query`,
      );
      return {
        statements: rows.reduce((sum, row) => sum + row.calls, 0),
        dbTimeMs: rows.reduce((sum, row) => sum + row.ms, 0),
        rows: rows.reduce((sum, row) => sum + row.rows, 0),
        queries: rows.map((row) => ({ calls: row.calls, query: row.query.replace(/\s+/g, ' ').slice(0, 300) })),
      };
    },
    close: () => client.end(),
  };
}

/** Bytes the process has received on its open database sockets (database egress), or null without `ss`. */
export async function databaseBytesReceived(pid, databasePort) {
  try {
    const { stdout } = await run('ss', ['-tinpH', 'state', 'established', `dport = :${databasePort}`]);
    let total = 0;
    // Each socket is one line with the owner, then an indented line with its counters.
    for (const entry of stdout.split(/\n(?=\S)/)) {
      if (!entry.includes(`pid=${pid},`)) continue;
      total += Number(/bytes_received:(\d+)/.exec(entry)?.[1] ?? 0);
    }
    return total;
  } catch {
    return null;
  }
}

/** A connection for the probes that add rows while a server runs, and remove them again. */
export async function openBenchDatabase(env) {
  const client = new pg.Client(assertLocalDatabase(env));
  await client.connect();
  return client;
}
