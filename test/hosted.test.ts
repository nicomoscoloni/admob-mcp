import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { createHttpApp } from "../src/http.js";

const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");

let server: Server;
let base: string;
const connectorCalls: { url: string; body: any }[] = [];

beforeAll(async () => {
  const fakeConnector = (async (url: string, init: RequestInit) => {
    connectorCalls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ accessToken: "google-access", refreshToken: "google-refresh", expiresIn: 3600 }));
  }) as unknown as typeof fetch;
  // The public URL is only known once the port is, so the app is built on the second listen.
  const probe = await new Promise<Server>((resolve) => {
    const s = createHttpApp(loadConfig({}), { publicUrl: new URL("http://127.0.0.1"), secret: "s".repeat(32) }).listen(
      0,
      "127.0.0.1",
      () => resolve(s),
    );
  });
  const port = (probe.address() as AddressInfo).port;
  await new Promise((resolve) => probe.close(resolve));
  base = `http://127.0.0.1:${port}`;
  const app = createHttpApp(loadConfig({}), { publicUrl: new URL(base), secret: "s".repeat(32), fetch: fakeConnector });
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(port, "127.0.0.1", () => resolve(s));
  });
});

afterAll(() => {
  server.close();
});

const form = (values: Record<string, string>) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(values),
});

async function signIn() {
  const registered = await fetch(`${base}/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ redirect_uris: [CLAUDE_CALLBACK], token_endpoint_auth_method: "none", client_name: "Claude" }),
  });
  const { client_id } = (await registered.json()) as { client_id: string };
  const authorize = await fetch(
    `${base}/authorize?${new URLSearchParams({
      response_type: "code",
      client_id,
      redirect_uri: CLAUDE_CALLBACK,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "claude-state",
    })}`,
    { redirect: "manual" },
  );
  const connector = new URL(authorize.headers.get("location")!);
  const callback = new URL(connector.searchParams.get("callback")!);
  callback.searchParams.set("state", connector.searchParams.get("state")!);
  callback.searchParams.set("code", "google-code");
  const back = new URL((await fetch(callback, { redirect: "manual" })).headers.get("location")!);
  return { client_id, connector, back };
}

describe("hosted connector", () => {
  it("signs in through Wortise's connector page and issues tokens that reach the MCP endpoint", async () => {
    const { client_id, connector, back } = await signIn();
    expect(`${connector.origin}${connector.pathname}`).toBe("https://dashboard.wortise.com/connector");
    expect(connector.searchParams.get("callback")).toBe(`${base}/oauth/callback`);
    expect(connector.searchParams.get("state")!.length).toBeLessThan(2048);
    expect(`${back.origin}${back.pathname}`).toBe(CLAUDE_CALLBACK);
    expect(back.searchParams.get("state")).toBe("claude-state");
    expect(connectorCalls.at(-1)).toMatchObject({ body: { code: "google-code" } });

    const code = back.searchParams.get("code")!;
    const exchange = { grant_type: "authorization_code", code, client_id, redirect_uri: CLAUDE_CALLBACK };
    expect((await fetch(`${base}/token`, form({ ...exchange, code_verifier: "w".repeat(43) }))).status).toBe(400);
    const tokens = (await (await fetch(`${base}/token`, form({ ...exchange, code_verifier: verifier }))).json()) as {
      access_token: string;
      refresh_token: string;
    };
    expect(tokens.access_token).not.toContain("google-refresh");
    expect((await fetch(`${base}/token`, form({ ...exchange, code_verifier: verifier }))).status).toBe(400);

    const mcp = (token: string) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
    const unauthorized = await mcp("forged");
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get("www-authenticate")).toContain("oauth-protected-resource");
    const listed = await mcp(tokens.access_token);
    expect(listed.status).toBe(200);
    const tools = await listed.text();
    expect(tools).toContain("network_report");
    expect(tools).not.toContain("connect_admob");

    const refreshed = await fetch(
      `${base}/token`,
      form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id }),
    );
    expect(refreshed.status).toBe(200);
  });

  it("returns a declined Google consent to Claude as an error", async () => {
    const registered = await fetch(`${base}/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirect_uris: [CLAUDE_CALLBACK], token_endpoint_auth_method: "none" }),
    });
    const { client_id } = (await registered.json()) as { client_id: string };
    const authorize = await fetch(
      `${base}/authorize?${new URLSearchParams({ response_type: "code", client_id, redirect_uri: CLAUDE_CALLBACK, code_challenge: challenge, code_challenge_method: "S256" })}`,
      { redirect: "manual" },
    );
    const connector = new URL(authorize.headers.get("location")!);
    const callback = new URL(connector.searchParams.get("callback")!);
    callback.searchParams.set("state", connector.searchParams.get("state")!);
    callback.searchParams.set("error", "access_denied");
    const back = new URL((await fetch(callback, { redirect: "manual" })).headers.get("location")!);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect((await fetch(`${base}/oauth/callback?state=forged&code=x`)).status).toBe(400);
  });
});
