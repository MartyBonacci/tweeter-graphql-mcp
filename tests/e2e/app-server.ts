/**
 * Build the app and serve it on a free port against the test database, so
 * end-to-end tests can talk to it over real HTTP. Nothing is stubbed.
 *
 *   const app = await startBuiltApp();   // in beforeAll
 *   await fetch(`${app.baseUrl}/api/graphql`, ...);
 *   await app.stop();                    // in afterAll
 *
 * Not a test file. It lives in tests/e2e/ because only these tests use it.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { readCheckedTestDatabaseUrl } from "../setup/test-database";

/** Building takes a few seconds: use this as the timeout of the beforeAll. */
export const START_TIMEOUT_MS = 60_000;

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const REACT_ROUTER_CLI = fileURLToPath(
  new URL("../../node_modules/@react-router/dev/bin.js", import.meta.url),
);
const SERVE_CLI = fileURLToPath(
  new URL("../../node_modules/@react-router/serve/bin.js", import.meta.url),
);
const SERVER_BUILD = "build/server/index.js";

const READY_TIMEOUT_MS = 20_000;
const STOP_GRACE_MS = 1_000;

export type RunningApp = {
  /** For example http://127.0.0.1:41237 */
  baseUrl: string;
  /** Stop the server and wait until its process has exited. */
  stop: () => Promise<void>;
};

/**
 * Build the app from the current source, then serve it. Always building
 * means a test never runs against a stale build, and `npm run test:db`
 * works on a fresh clone.
 */
export async function startBuiltApp(): Promise<RunningApp> {
  execFileSync(process.execPath, [REACT_ROUTER_CLI, "build"], { cwd: ROOT, stdio: "pipe" });

  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  // `node serve-cli`, not `npx` or `npm run`: the child is the server
  // itself, so the pid we stop is the server's.
  const server = spawn(process.execPath, [SERVE_CLI, SERVER_BUILD], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: readCheckedTestDatabaseUrl(),
      DATABASE_SSL: "disable",
      // react-router-serve sets NODE_ENV=production when it is unset, and
      // the app refuses DATABASE_SSL=disable in production (decision D5).
      NODE_ENV: "test",
      SESSION_SECRET: "e2e-session-secret-not-used-anywhere-real",
    },
  });

  // Keep the server's output: if it fails to start, the error says why.
  let output = "";
  server.stdout?.on("data", (chunk) => (output += chunk));
  server.stderr?.on("data", (chunk) => (output += chunk));

  try {
    await waitUntilReady(baseUrl, server);
  } catch (error) {
    await stopProcess(server);
    throw new Error(`The app did not start: ${(error as Error).message}\n${output}`, {
      cause: error,
    });
  }

  return { baseUrl, stop: () => stopProcess(server) };
}

/** Ask the operating system for a port nobody is using. */
async function findFreePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  await once(probe, "close");
  if (address === null || typeof address === "string") {
    throw new Error("Could not find a free port");
  }
  return address.port;
}

/** Poll until the server answers, or fail if it exits or takes too long. */
async function waitUntilReady(baseUrl: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`the server exited with code ${server.exitCode}`);
    }
    try {
      await fetch(baseUrl);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`no answer from ${baseUrl} within ${READY_TIMEOUT_MS} ms`);
}

/**
 * SIGTERM first, then SIGKILL after a short grace period, and wait for the
 * exit either way. On SIGTERM the server stops accepting connections but
 * waits for idle keep-alive ones to time out (5 seconds in Node). A test
 * server has nothing to flush, so it need not wait that long.
 */
async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;

  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const grace = setTimeout(() => child.kill("SIGKILL"), STOP_GRACE_MS);
  await exited;
  clearTimeout(grace);
}

export type GraphQLAnswer<Data> = {
  data?: Data | null;
  errors?: { message: string; extensions?: { code?: string } }[];
};

/**
 * Send a GraphQL operation to the running app over HTTP, as any client
 * would. With a token, it is sent as a bearer token.
 */
export async function postGraphQL<Data>(
  app: RunningApp,
  query: string,
  options: { variables?: Record<string, unknown>; token?: string } = {},
): Promise<{ status: number; answer: GraphQLAnswer<Data> }> {
  const response = await fetch(`${app.baseUrl}/api/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: JSON.stringify({ query, variables: options.variables }),
  });
  return { status: response.status, answer: (await response.json()) as GraphQLAnswer<Data> };
}
