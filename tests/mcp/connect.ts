/**
 * Helpers for the MCP adapter tests (not a test file itself).
 *
 * The tests go through the door: an SDK client talks to the real server over
 * the SDK's in-memory transport, so what a test sees is what any MCP client
 * would receive, including the SDK's own input validation. Only the services
 * are stubs, so no test here can open a database connection.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { vi } from "vitest";

import { createTweeterServer, type TweeterServices } from "../../mcp/tools";

/** Stub services. Any service a test does not set fails loudly when called. */
export function stubServices(overrides: Partial<TweeterServices> = {}): TweeterServices {
  const notExpected = (name: string) =>
    vi.fn(async () => {
      throw new Error(`The test did not expect ${name} to be called`);
    });

  return {
    getFeed: notExpected("getFeed"),
    getProfile: notExpected("getProfile"),
    createTweet: notExpected("createTweet"),
    validateToken: notExpected("validateToken"),
    ...overrides,
  };
}

type ConnectOptions = {
  services: TweeterServices;
  token?: string;
  logError?: (error: unknown) => void;
};

/** Build the server with these stubs and connect a client to it. */
export async function connectClient({
  services,
  token,
  logError = () => {},
}: ConnectOptions): Promise<Client> {
  const server = createTweeterServer({ services, token, logError });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "adapter-test", version: "1.0.0" });

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

/** The text of a tool result's single text block. */
export function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as { type: string; text?: string }[];
  if (content.length !== 1 || content[0]?.type !== "text") {
    throw new Error(`Expected one text block, got ${JSON.stringify(content)}`);
  }
  return content[0].text ?? "";
}
