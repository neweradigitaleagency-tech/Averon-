// Scratch-PostgreSQL test harness for the Averon migrations (no Docker/Supabase needed).
// Usage: node scripts/test-db.mjs   (env: PG_BIN_DIR, KEEP_AVERON_PG=1 to keep the cluster)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
function findBinDir() {
  if (process.env.PG_BIN_DIR) return process.env.PG_BIN_DIR;
  const candidates = [
    ...['19', '18', '17', '16'].map((v) => `C:\\Program Files\\PostgreSQL\\${v}\\bin`),
    '/usr/lib/postgresql/17/bin',
    '/usr/lib/postgresql/16/bin',
    '/usr/local/pgsql/bin',
    '/usr/bin',
  ];
  const hit = candidates.find((p) => existsSync(join(p, 'psql.exe')) || existsSync(join(p, 'psql')));
  return hit ?? null;
}
const binDir = findBinDir();
const exe = (name) => join(binDir, process.platform === 'win32' ? `${name}.exe` : name);
if (!binDir) {
  console.error('PostgreSQL binaries not found. Set PG_BIN_DIR to the folder containing psql/pg_ctl.');
  process.exit(2);
}

const port = 55539;
const dataDir = mkdtempSync(join(process.env.AVERON_TEST_TMP || tmpdir(), 'averon-pg-'));
const socketDir = dataDir; // unix-socket dir on POSIX; ignored on Windows (uses TCP)
const run = (bin, args, opts = {}) =>
  execFileSync(exe(bin), args, { stdio: 'inherit', ...opts });
const psql = (args) =>
  run('psql', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args]);

let started = false;
try {
  console.log(`[test-db] PG binaries: ${binDir}`);
  console.log(`[test-db] data dir:    ${dataDir} (port ${port})`);
  run('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
  run('pg_ctl', [
    '-D', dataDir, '-l', join(dataDir, 'server.log'), '-w',
    'start', '-o', `-p ${port} -h 127.0.0.1 -k "${socketDir}"`,
  ]);
  started = true;
  psql(['-c', 'create database averon_test']);
  const db = ['-d', 'averon_test'];

  // Supabase-shaped stubs so policies/functions compile on plain PostgreSQL.
  const stub = `
    create role anon; create role authenticated; create role service_role;
    grant anon, authenticated, service_role to postgres;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('averon.actor_auth_id', true), '')::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$ select 'authenticated' $$;
    -- Fake legacy blueprint footprint: the production migration must reconcile
    -- (drop empty legacy tables/enums) instead of colliding with their shapes.
    create type event_status as enum ('Active','Closure Proposed','Closed');
    create table public.organizations (id uuid primary key, owner_user_id uuid not null);
    create table public.user_profiles (user_id uuid primary key, email text);
    create table public.events (id uuid primary key, organization_id uuid, status event_status);
  `;
  const stubFile = join(dataDir, 'supabase-stub.sql');
  writeFileSync(stubFile, stub);
  psql([...db, '-f', stubFile]);

  // A pre-existing stray `todos` table proves the drop migration works.
  psql([...db, '-c', 'create table public.todos(id bigint primary key, title text)']);

  const migrations = readdirSync(join(root, 'supabase', 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of migrations) {
    console.log(`[test-db] applying ${f}`);
    psql([...db, '-f', join(root, 'supabase', 'migrations', f)]);
  }
  console.log('[test-db] applying seed.sql');
  psql([...db, '-f', join(root, 'supabase', 'seed.sql')]);
  console.log('[test-db] running assertions');
  psql([...db, '-f', join(root, 'scripts', 'test-db-assertions.sql')]);
  console.log('[test-db] OK — all database assertions passed');
} catch (err) {
  console.error('[test-db] FAILED:', err.message);
  process.exitCode = 1;
} finally {
  if (started) {
    try { run('pg_ctl', ['-D', dataDir, '-w', 'stop', '-m', 'fast']); } catch { /* already stopped */ }
  }
  if (process.env.KEEP_AVERON_PG === '1') {
    console.log(`[test-db] kept cluster at ${dataDir}`);
  } else {
    try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}
