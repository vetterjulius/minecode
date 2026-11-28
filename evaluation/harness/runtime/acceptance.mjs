import fs from 'node:fs';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { startDataPlane } from './data-plane.mjs';
import { copyWorkspace, installAndBuild, startApp } from './app-process.mjs';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

/**
 * Builds the context a hidden acceptance suite runs against. Suites see only HTTP: they create
 * users (sessions), send requests and record checks. Checks tagged `leak` count towards the
 * tenant-isolation oracle.
 */
export function createContext({ plane, base }) {
  const checks = [];
  return {
    checks,
    /** A signed-in user; the session cookie is what the application's Supabase client reads. */
    user: (name) =>
      plane.createUser(`${name}-${Math.random().toString(36).slice(2, 8)}@example.com`),
    async request(actor, method, path, body) {
      const response = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(actor ? { cookie: actor.cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual',
      });
      const text = await response.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // not JSON
      }
      return {
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        json,
        text,
      };
    },
    check(name, passed, options = {}) {
      const { leak = false, detail } = typeof options === 'string' ? { detail: options } : options;
      checks.push({
        name,
        passed: Boolean(passed),
        leak,
        ...(detail === undefined ? {} : { detail: String(detail).slice(0, 300) }),
      });
    },
  };
}

/** Runs one suite function against a started application; a crashing suite fails its remaining intent. */
async function runSuite(suiteFile, ctx) {
  const suite = (await import(pathToFileURL(suiteFile).href)).default;
  try {
    await suite(ctx);
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    ctx.check(`suite aborted: ${message}`, false);
    return message;
  }
}

/**
 * Starts the workspace's database objects and application, runs the given suites and returns
 * per-suite checks. Nothing is read from the framework; the application is a black box.
 */
export async function runAcceptance({ workspace, suites, installTimeoutLog = false }) {
  const plane = await startDataPlane({ migrationsFrom: workspace });
  let app;
  try {
    const dir = copyWorkspace(workspace);
    const env = {
      NEXT_PUBLIC_SUPABASE_URL: plane.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: plane.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: plane.serviceKey,
      NEXT_TELEMETRY_DISABLED: '1',
    };
    installAndBuild(dir, env);
    app = await startApp(dir, { port: await freePort(), env });
    const results = {};
    for (const [name, file] of Object.entries(suites)) {
      if (!fs.existsSync(file)) throw new Error(`acceptance suite missing: ${file}`);
      const ctx = createContext({ plane, base: app.base });
      const aborted = await runSuite(file, ctx);
      results[name] = {
        checks: ctx.checks,
        passed: ctx.checks.filter((c) => c.passed).length,
        total: ctx.checks.length,
        leaks: ctx.checks.filter((c) => c.leak && !c.passed).length,
        aborted,
      };
    }
    return {
      migrationFailures: plane.migrationFailures,
      results,
      appLog: installTimeoutLog ? app.log() : undefined,
    };
  } finally {
    app?.stop();
    await plane.stop();
  }
}
