import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { AddressInfo } from "node:net";
import { spawn } from "node:child_process";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { READ_SCOPES, WRITE_SCOPE, type Config } from "./config.js";
import { connectorSignInUrl, createPkce, exchangeConnectorCode, refreshConnectorToken } from "./connector.js";

interface ClientKeys {
  client_id: string;
  client_secret: string;
}

/** `wortise` signs in through Wortise's connector, with no OAuth client of your own. */
export type ClientKind = "wortise" | "own" | "adboard";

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

/** An explicit choice wins, then a saved client of your own, then Wortise's connector. */
export function chooseClient(config: Config, options: { adboard?: boolean; clientPath?: string }): ClientKind {
  if (options.adboard && options.clientPath) throw new Error("Use either --adboard or --client, not both.");
  if (options.adboard) return "adboard";
  if (options.clientPath || existsSync(config.clientFile)) return "own";
  return "wortise";
}

async function writePrivate(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

export interface LoginOptions {
  clientPath?: string;
  adboard?: boolean;
  write: boolean;
  log?: (line: string) => void;
  /** Called with the sign-in URL as soon as it is known. */
  onUrl?: (url: string) => void;
  /** Try to open the URL in the default browser. */
  openBrowser?: boolean;
  timeoutMs?: number;
}

/** Opens a URL in the default browser, if there is one. Failing is fine: the URL is printed too. */
function openInBrowser(url: string): void {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url.replace(/&/g, "^&")]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(command, args as string[], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
  } catch {
    // No browser on this machine: the printed URL is the way in.
  }
}

/**
 * Listens on a random loopback port until a request carries `state` and a code. A request with
 * another state is refused, so a page cannot inject a code of its own.
 */
async function waitForCode(
  onListening: (redirectUri: string) => Promise<void> | void,
  state: string,
  timeoutMs: number,
): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let timer: NodeJS.Timeout | undefined;
  try {
    const code = new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out waiting for authorization.")), timeoutMs);
      server.on("request", (req, res) => {
        const params = new URL(req.url ?? "/", origin).searchParams;
        if (params.get("state") !== state) {
          res.writeHead(400).end("Invalid request.");
          return;
        }
        const error = params.get("error");
        const value = params.get("code");
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
        if (value) {
          res.end("AdMob is connected to Claude. You can close this tab.");
          resolve(value);
        } else {
          res.end("Authorization was not completed. You can close this tab.");
          reject(new Error(`Google returned: ${error ?? "no authorization code"}`));
        }
      });
    });
    await onListening(origin);
    return await code;
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

/**
 * Interactive browser login on a loopback address, with PKCE. By default it goes through Wortise's
 * connector page; with `--client` or `--adboard` it talks to Google with that OAuth client.
 */
export async function login(config: Config, options: LoginOptions): Promise<void> {
  const log = options.log ?? ((line: string) => console.error(line));
  const kind = chooseClient(config, options);
  const state = randomBytes(24).toString("hex");
  const timeoutMs = options.timeoutMs ?? 10 * 60_000;
  const show = (url: string, intro: string) => {
    log(intro);
    log(`Open this URL in your browser to authorize access:\n\n${url}\n`);
    options.onUrl?.(url);
    if (options.openBrowser) openInBrowser(url);
  };

  if (kind === "wortise") {
    const pkce = createPkce();
    const code = await waitForCode(
      (origin) =>
        show(
          connectorSignInUrl(config, {
            callback: `${origin}/callback`,
            state,
            codeChallenge: pkce.challenge,
            write: options.write,
          }),
          "Connecting AdMob through Wortise.",
        ),
      state,
      timeoutMs,
    );
    const tokens = await exchangeConnectorCode(config, code, pkce.verifier);
    if (!tokens.refreshToken) throw new Error("Wortise did not return a refresh token. Run auth again.");
    await writePrivate(config.tokenFile, {
      refresh_token: tokens.refreshToken,
      scope: tokens.scope,
      client: kind,
    } satisfies StoredToken);
    log(`Saved credentials to ${config.tokenFile}`);
    return;
  }

  const keys = await readClientOf(kind, config, options.clientPath);
  const scopes = options.write ? [...READ_SCOPES, WRITE_SCOPE] : READ_SCOPES;
  let client: OAuth2Client | undefined;
  let codeVerifier = "";
  const code = await waitForCode(
    async (redirectUri) => {
      client = new OAuth2Client({ clientId: keys.client_id, clientSecret: keys.client_secret, redirectUri });
      const pkce = await client.generateCodeVerifierAsync();
      codeVerifier = pkce.codeVerifier;
      const url = client.generateAuthUrl({
        access_type: "offline",
        prompt: "consent",
        scope: scopes,
        state,
        code_challenge_method: CodeChallengeMethod.S256,
        code_challenge: pkce.codeChallenge,
      });
      show(url, kind === "adboard" ? "Signing in with ADBoard." : "Signing in with your own OAuth client.");
    },
    state,
    timeoutMs,
  );
  const { tokens } = await client!.getToken({ code, codeVerifier });
  if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Run auth again.");
  if (options.clientPath) await writePrivate(config.clientFile, { installed: keys });
  await writePrivate(config.tokenFile, {
    refresh_token: tokens.refresh_token,
    scope: tokens.scope,
    client: kind,
  } satisfies StoredToken);
  log(`Saved credentials to ${config.tokenFile}`);
}

/** Access tokens from a refresh token of Wortise's connector, cached until shortly before expiry. */
export function connectorTokenProvider(
  config: Config,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): () => Promise<string> {
  let cached: { token: string; expiresAt: number } | undefined;
  return async () => {
    if (cached && cached.expiresAt > Date.now()) return cached.token;
    const tokens = await refreshConnectorToken(config, refreshToken, fetchImpl);
    cached = { token: tokens.accessToken, expiresAt: Date.now() + ((tokens.expiresIn ?? 3600) - 120) * 1000 };
    return tokens.accessToken;
  };
}

/** Returns a function that yields a fresh access token. */
export function createTokenProvider(config: Config): () => Promise<string> {
  let source: (() => Promise<string>) | undefined;
  return async () => {
    if (!source) {
      let stored: StoredToken;
      try {
        stored = JSON.parse(await readFile(config.tokenFile, "utf8")) as StoredToken;
      } catch {
        throw new Error(
          'AdMob is not connected yet. Call the connect_admob tool to get a sign-in link, or run "admob-mcp auth" in a terminal.',
        );
      }
      if (stored.client === "wortise") {
        source = connectorTokenProvider(config, stored.refresh_token);
      } else {
        const keys = await readClientOf(stored.client ?? "own", config);
        const client = new OAuth2Client({ clientId: keys.client_id, clientSecret: keys.client_secret });
        client.setCredentials({ refresh_token: stored.refresh_token });
        source = async () => {
          const { token } = await client.getAccessToken();
          if (!token) throw new Error("empty access token");
          return token;
        };
      }
    }
    try {
      return await source();
    } catch (error) {
      source = undefined;
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Could not refresh the Google access token (${reason}). Call connect_admob, or run "admob-mcp auth", to connect again.`,
      );
    }
  };
}
