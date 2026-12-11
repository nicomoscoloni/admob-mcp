import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { chooseClient, login } from "../src/auth.js";
import { loadConfig } from "../src/config.js";

const client = JSON.stringify({ installed: { client_id: "id.apps.googleusercontent.com", client_secret: "test" } });

/** A fake Wortise connector API that records what it receives. */
async function fakeConnectorApi() {
  const received: { path: string; body: any }[] = [];
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    received.push({ path: req.url!, body: JSON.parse(text) });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ accessToken: "access", refreshToken: "refresh", expiresIn: 3600, scope: "s" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, received, close: () => server.close() };
}

async function setup(connectorApiUrl = "http://127.0.0.1:9") {
  const dir = await mkdtemp(join(tmpdir(), "admob-mcp-"));
  return {
    ...loadConfig({ ADMOB_MCP_CONFIG_DIR: dir, ADMOB_MCP_CONNECTOR_API_URL: connectorApiUrl }),
    adboardClientFile: join(dir, "adboard.json"),
  };
}

/** Starts a login and resolves its URL and how it ends, after `answer` talks to the loopback. */
async function startLogin(
  config: Awaited<ReturnType<typeof setup>>,
  options: { write?: boolean; adboard?: boolean },
  answer: (url: URL) => Promise<unknown>,
) {
  let url: URL | undefined;
  let intro = "";
  const done = login(config, {
    write: options.write ?? false,
    adboard: options.adboard,
    log: (line) => {
      if (!/https?:\/\//.test(line)) intro ||= line;
    },
    onUrl: (value) => {
      url = new URL(value);
    },
  }).then(
    () => "ok",
    (error: Error) => error.message,
  );
  while (!url) await new Promise((resolve) => setTimeout(resolve, 5));
  const extra = await answer(url);
  return { url, intro, extra, outcome: await done };
}

describe("sign-in", () => {
  it("defaults to Wortise's connector unless there is a client of your own", async () => {
    const config = await setup();
    expect(chooseClient(config, {})).toBe("wortise");
    expect(chooseClient(config, { adboard: true })).toBe("adboard");
    await writeFile(config.clientFile, client);
    expect(chooseClient(config, {})).toBe("own");
    expect(() => chooseClient(config, { adboard: true, clientPath: "x" })).toThrow("either");
  });

  it("explains a build without the ADBoard client", async () => {
    await expect(login(await setup(), { adboard: true, write: false })).rejects.toThrow("--client");
  });

  it("connects through Wortise with PKCE and saves the refresh token", async () => {
    const api = await fakeConnectorApi();
    const config = await setup(api.url);
    const run = await startLogin(config, {}, async (url) => {
      const callback = new URL(url.searchParams.get("callback")!);
      const forged = await fetch(`${callback}?state=wrong&code=x`);
      await fetch(`${callback}?state=${url.searchParams.get("state")}&code=google-code`);
      return forged.status;
    });
    api.close();
    expect(run.intro).toContain("Wortise");
    expect(`${run.url.origin}${run.url.pathname}`).toBe("https://dashboard.wortise.com/connector");
    expect(run.url.searchParams.get("callback")).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    expect(run.url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(run.url.searchParams.has("write")).toBe(false);
    expect(run.extra).toBe(400);
    expect(run.outcome).toBe("ok");
    expect(api.received).toEqual([
      {
        path: "/token",
        body: {
          code: "google-code",
          codeVerifier: expect.stringMatching(/^[\w-]{43}$/),
          redirectUri: "https://dashboard.wortise.com/connector",
        },
      },
    ]);
    expect(JSON.parse(await readFile(config.tokenFile, "utf8"))).toMatchObject({
      refresh_token: "refresh",
      client: "wortise",
    });
  });

  it("asks the connector for edit access only with --write", async () => {
    const config = await setup();
    const decline = (url: URL) =>
      fetch(`${url.searchParams.get("callback")}?state=${url.searchParams.get("state")}&error=access_denied`);
    const run = await startLogin(config, { write: true }, decline);
    expect(run.url.searchParams.get("write")).toBe("true");
    expect(run.outcome).toContain("access_denied");
  });

  it("signs in with an OAuth client directly when asked", async () => {
    const config = await setup();
    await writeFile(config.adboardClientFile, client);
    const decline = (url: URL) =>
      fetch(`${url.searchParams.get("redirect_uri")}/?state=${url.searchParams.get("state")}&error=access_denied`);
    const read = await startLogin(config, { adboard: true }, decline);
    expect(read.intro).toContain("ADBoard");
    expect(read.url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(read.url.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(read.url.searchParams.get("scope")).not.toContain("monetization");
    expect(read.outcome).toContain("access_denied");
    const write = await startLogin(config, { adboard: true, write: true }, decline);
    expect(write.url.searchParams.get("scope")).toContain("admob.monetization");
  });
});
