/**
 * Unit tests for prodGuard.ts — Node built-in test runner.
 * Run: npx tsx --test scripts/lib/prodGuard.test.ts
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertNotProd, assertExternalProd } from './prodGuard.js';

const PROD_URL = 'https://breqmmlcaxsvxcqlcmqc.supabase.co';
const OTHER_REMOTE_URL = 'https://other-project.supabase.co';
// The port of this checkout's own stack, whatever it is (55321 on main, e.g. 59321 on a lane).
const CONFIG = readFileSync(join(__dirname, '..', '..', 'supabase', 'config.toml'), 'utf8');
const LOCAL_PORT = /^\[api\]$[^[]*?^port = (\d+)$/m.exec(CONFIG)?.[1] ?? 'missing';
const LOCALHOST_URL = `http://localhost:${LOCAL_PORT}`;
const LOOPBACK_URL = `http://127.0.0.1:${LOCAL_PORT}`;
// Supabase default ports — another project's local stack on the same machine (HA-2.29).
const FOREIGN_API_URL = 'http://127.0.0.1:54321';
const FOREIGN_DB_PORT_URL = 'http://localhost:54322';

function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
}

function cleanEnv() {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.HA_ALLOW_PROD;
}

describe('assertNotProd', () => {
  beforeEach(cleanEnv);

  test('prod URL → throws', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: PROD_URL });
    assert.throws(() => assertNotProd(), /prod-guard/);
  });

  test('other remote URL → throws', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: OTHER_REMOTE_URL });
    assert.throws(() => assertNotProd(), /prod-guard/);
  });

  test('localhost URL → passes silently', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: LOCALHOST_URL });
    assert.doesNotThrow(() => assertNotProd());
  });

  test('127.0.0.1 URL → passes silently', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: LOOPBACK_URL });
    assert.doesNotThrow(() => assertNotProd());
  });

  test("127.0.0.1:54321 (another project's stack) → throws naming the port", () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: FOREIGN_API_URL });
    assert.throws(
      () => assertNotProd(),
      (err: Error) => /54321/.test(err.message) && /another project's local stack\?/.test(err.message)
    );
  });

  test('localhost:54322 → throws naming the port', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: FOREIGN_DB_PORT_URL });
    assert.throws(
      () => assertNotProd(),
      (err: Error) => /54322/.test(err.message) && /another project's local stack\?/.test(err.message)
    );
  });

  test('localhost without a port (default 80) → throws', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: 'http://localhost' });
    assert.throws(() => assertNotProd(), /another project's local stack\?/);
  });

  test('wrong local port + prod override → still throws (not a prod switch)', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: FOREIGN_API_URL, HA_ALLOW_PROD: '1' });
    assert.throws(() => assertNotProd(), /another project's local stack\?/);
  });

  test('prod URL + HA_ALLOW_PROD=1 → passes with warning', () => {
    setEnv({ NEXT_PUBLIC_SUPABASE_URL: PROD_URL, HA_ALLOW_PROD: '1' });
    assert.doesNotThrow(() => assertNotProd());
  });

  test('URL not set → throws', () => {
    cleanEnv();
    assert.throws(() => assertNotProd(), /NEXT_PUBLIC_SUPABASE_URL is not set/);
  });
});

/**
 * The port comes from the config of the checkout the guard file belongs to: a copy of the
 * guard in a throw-away checkout must follow that checkout's config, not this one's.
 */
describe('assertNotProd — port from supabase/config.toml', () => {
  beforeEach(cleanEnv);

  /** Runs `fn` with the guard loaded from a temporary checkout holding this config (null = no file). */
  async function inCheckout(config: string | null, fn: (guard: () => void) => void) {
    const root = mkdtempSync(join(tmpdir(), 'prod-guard-'));
    try {
      mkdirSync(join(root, 'scripts', 'lib'), { recursive: true });
      const file = join(root, 'scripts', 'lib', 'prodGuard.ts');
      cpSync(join(__dirname, 'prodGuard.ts'), file);
      if (config !== null) {
        mkdirSync(join(root, 'supabase'));
        writeFileSync(join(root, 'supabase', 'config.toml'), config);
      }
      const mod = await import(file);
      fn((mod.assertNotProd ?? mod.default.assertNotProd) as () => void);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  const LANE = '[api]\nenabled = true\n# port = 1\nport = 59321 # lane\n\n[db]\nport = 59322\n';

  test('lane config 59321: 59321 passes; 55321, 54321, the db port and prod are refused', async () => {
    await inCheckout(LANE, (guard) => {
      setEnv({ NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:59321' });
      assert.doesNotThrow(guard);
      for (const port of ['55321', '54321', '59322']) {
        setEnv({ NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${port}` });
        assert.throws(guard, /another project's local stack\?/, port);
      }
      setEnv({ NEXT_PUBLIC_SUPABASE_URL: PROD_URL });
      assert.throws(guard, /not a local database/);
    });
  });

  for (const [name, config] of [
    ['no config file', null],
    ['no port in [api] (the [db] port does not count)', '[api]\nenabled = true\n\n[db]\nport = 59321\n'],
    ['port is not a number', '[api]\nport = "59321"\n'],
    ['empty config', ''],
  ] as const) {
    test(`${name} → every target refused, prod override included`, async () => {
      await inCheckout(config, (guard) => {
        for (const url of ['http://127.0.0.1:59321', 'http://127.0.0.1:55321', PROD_URL]) {
          setEnv({ NEXT_PUBLIC_SUPABASE_URL: url, HA_ALLOW_PROD: '1' });
          assert.throws(guard, /local API port is unknown/, url);
        }
      });
    });
  }
});

describe('assertExternalProd', () => {
  beforeEach(cleanEnv);

  test('no HA_ALLOW_PROD → throws naming the system', () => {
    assert.throws(
      () => assertExternalProd('BaseLinker'),
      (err: Error) => /BaseLinker/.test(err.message)
    );
  });

  test('HA_ALLOW_PROD=1 → passes with warning', () => {
    setEnv({ HA_ALLOW_PROD: '1' });
    assert.doesNotThrow(() => assertExternalProd('Sanity'));
  });

  test('system name appears in error message', () => {
    assert.throws(
      () => assertExternalProd('Sanity'),
      (err: Error) => /Sanity/.test(err.message)
    );
  });
});
