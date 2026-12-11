import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chooseClient, login } from "../src/auth.js";
import { loadConfig } from "../src/config.js";

const client = JSON.stringify({ installed: { client_id: "id.apps.googleusercontent.com", client_secret: "test" } });

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "admob-mcp-"));
  return { ...loadConfig({ ADMOB_MCP_CONFIG_DIR: dir }), adboardClientFile: join(dir, "adboard.json") };
}

/** Starts a login, hands its URL to `check`, then declines it on the loopback address. */
async function startLogin(config: Awaited<ReturnType<typeof setup>>, write: boolean) {
  let url: URL | undefined;
  let intro = "";
  const done = login(config, {
    write,
    log: (line) => {
      const match = /https:\/\/\S+/.exec(line);
      if (match) url = new URL(match[0]);
      else intro = line;
    },
  }).catch((error: Error) => error.message);
  while (!url) await new Promise((resolve) => setTimeout(resolve, 5));
  const back = new URL(url.searchParams.get("redirect_uri")!);
  const forged = await fetch(`${back.origin}/?state=wrong&code=x`);
  await fetch(`${back.origin}/?state=${url.searchParams.get("state")}&error=access_denied`);
  return { url, intro, forged: forged.status, outcome: await done };
}

describe("sign-in", () => {
  it("uses ADBoard when there is no client of your own", async () => {
    const config = await setup();
    expect(chooseClient(config, {})).toBe("own");
    await writeFile(config.adboardClientFile, client);
    expect(chooseClient(config, {})).toBe("adboard");
    await writeFile(config.clientFile, client);
    expect(chooseClient(config, {})).toBe("own");
    expect(chooseClient(config, { adboard: true })).toBe("adboard");
  });

  it("explains a build without the ADBoard client", async () => {
    await expect(login(await setup(), { adboard: true, write: false })).rejects.toThrow("--client");
  });

  it("uses PKCE on loopback, rejects a forged state and asks only for what it needs", async () => {
    const config = await setup();
    await writeFile(config.adboardClientFile, client);
    const read = await startLogin(config, false);
    expect(read.intro).toContain("ADBoard");
    expect(read.url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(read.url.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(read.url.searchParams.get("scope")).not.toContain("monetization");
    expect(read.forged).toBe(400);
    expect(read.outcome).toContain("access_denied");
    expect((await startLogin(config, true)).url.searchParams.get("scope")).toContain("admob.monetization");
  });
});
