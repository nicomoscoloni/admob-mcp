import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { AddressInfo } from "node:net";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { READ_SCOPES, WRITE_SCOPE, type Config } from "./config.js";

interface ClientKeys {
  client_id: string;
  client_secret: string;
}

export type ClientKind = "own" | "adboard";

interface StoredToken {
  refresh_token: string;
  /** A refresh token only works with the client that issued it. */
  client?: ClientKind;
  scope?: string;
}

async function readClient(file: string): Promise<ClientKeys> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    throw new Error(
      `OAuth client file not found at ${file}. Download a "Desktop app" OAuth client from Google Cloud and run: admob-mcp auth --client /path/to/client.json`,
    );
  }
  const json = JSON.parse(text) as { installed?: ClientKeys; web?: ClientKeys };
  if (!json.installed) {
    throw new Error(
      json.web
        ? 'This is a "Web application" OAuth client. Create one of type "Desktop app" instead.'
        : `${file} is not a Google OAuth client file.`,
    );
  }
  return json.installed;
}

async function readClientOf(kind: ClientKind, config: Config, ownFile = config.clientFile): Promise<ClientKeys> {
  if (kind === "own") return readClient(ownFile);
  if (!existsSync(config.adboardClientFile)) {
    throw new Error(
      "This build does not include the ADBoard sign-in yet. Use your own OAuth client: admob-mcp auth --client /path/to/client.json",
    );
  }
  return readClient(config.adboardClientFile);
}

/** An explicit choice wins, then a saved client of your own, then ADBoard. */
export function chooseClient(config: Config, options: { adboard?: boolean; clientPath?: string }): ClientKind {
  if (options.adboard && options.clientPath) throw new Error("Use either --adboard or --client, not both.");
  if (options.adboard) return "adboard";
  if (options.clientPath || existsSync(config.clientFile)) return "own";
  return existsSync(config.adboardClientFile) ? "adboard" : "own";
}

async function writePrivate(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

/** Interactive browser login on a loopback address, with PKCE. */
export async function login(
  config: Config,
  options: { clientPath?: string; adboard?: boolean; write: boolean; log?: (line: string) => void; timeoutMs?: number },
): Promise<void> {
  const log = options.log ?? ((line: string) => console.error(line));
  const kind = chooseClient(config, options);
  const keys = await readClientOf(kind, config, options.clientPath);
  const state = randomBytes(24).toString("hex");
  const scopes = options.write ? [...READ_SCOPES, WRITE_SCOPE] : READ_SCOPES;

  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = new OAuth2Client({
    clientId: keys.client_id,
    clientSecret: keys.client_secret,
    redirectUri,
  });
  const pkce = await client.generateCodeVerifierAsync();
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
    state,
    code_challenge_method: CodeChallengeMethod.S256,
    code_challenge: pkce.codeChallenge,
  });

  log(kind === "adboard" ? "Signing in with ADBoard." : "Signing in with your own OAuth client.");
  log(`Open this URL in your browser to authorize access:\n\n${url}\n`);

  let timer: NodeJS.Timeout | undefined;
  try {
    const code = await new Promise<string>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("Timed out waiting for authorization.")),
        options.timeoutMs ?? 10 * 60_000,
      );
      server.on("request", (req, res) => {
        const params = new URL(req.url ?? "/", redirectUri).searchParams;
        if (params.get("state") !== state) {
          res.writeHead(400).end("Invalid request.");
          return;
        }
        const error = params.get("error");
        const value = params.get("code");
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
        if (value) {
          res.end("AdMob MCP is authorized. You can close this tab.");
          resolve(value);
        } else {
          res.end("Authorization was not completed. You can close this tab.");
          reject(new Error(`Google returned: ${error ?? "no authorization code"}`));
        }
      });
    });
    const { tokens } = await client.getToken({ code, codeVerifier: pkce.codeVerifier });
    if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Run auth again.");
    if (options.clientPath) await writePrivate(config.clientFile, { installed: keys });
    await writePrivate(config.tokenFile, {
      refresh_token: tokens.refresh_token,
      scope: tokens.scope,
      client: kind,
    } satisfies StoredToken);
    log(`Saved credentials to ${config.tokenFile}`);
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

/** Returns a function that yields a fresh access token. */
export function createTokenProvider(config: Config): () => Promise<string> {
  let client: OAuth2Client | undefined;
  return async () => {
    if (!client) {
      let stored: StoredToken;
      try {
        stored = JSON.parse(await readFile(config.tokenFile, "utf8")) as StoredToken;
      } catch {
        throw new Error("Not signed in to AdMob. Run: admob-mcp auth");
      }
      const keys = await readClientOf(stored.client ?? "own", config);
      const next = new OAuth2Client({ clientId: keys.client_id, clientSecret: keys.client_secret });
      next.setCredentials({ refresh_token: stored.refresh_token });
      client = next;
    }
    try {
      const { token } = await client.getAccessToken();
      if (!token) throw new Error("empty access token");
      return token;
    } catch (error) {
      client = undefined;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not refresh the Google access token (${reason}). Run "admob-mcp auth" again.`);
    }
  };
}
