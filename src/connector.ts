import { createHash, randomBytes } from "node:crypto";
import type { Config } from "./config.js";

/**
 * Wortise's AdMob connector. The dashboard page (`/connector`) runs Google's consent with Wortise's
 * OAuth client and hands the code to a `callback` of ours; Wortise's API trades that code, and
 * later refresh tokens, for Google tokens, so the client secret never ships in this package.
 * The code is bound to our PKCE verifier, which never leaves this process.
 */

export interface ConnectorTokens {
  accessToken: string;
  refreshToken?: string;
  /** Seconds until the access token expires. */
  expiresIn?: number;
  scope?: string;
}

/** A PKCE pair (RFC 7636, S256). */
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/** The dashboard address that starts a sign-in and hands Google's answer to `callback`. */
export function connectorSignInUrl(
  config: Config,
  options: { callback: string; state: string; codeChallenge: string; write: boolean },
): string {
  const url = new URL(config.connectorUrl);
  url.searchParams.set("callback", options.callback);
  url.searchParams.set("state", options.state);
  url.searchParams.set("code_challenge", options.codeChallenge);
  if (options.write) url.searchParams.set("write", "true");
  return url.toString();
}

async function post(config: Config, path: string, body: object, fetchImpl: typeof fetch): Promise<ConnectorTokens> {
  const response = await fetchImpl(`${config.connectorApiUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const reason =
      response.status === 401
        ? "Google refused the authorization"
        : response.status === 429
          ? "too many attempts, try again in a minute"
          : `status ${response.status}`;
    throw new Error(`Wortise connector ${path}: ${reason}.`, { cause: { status: response.status } });
  }
  return (await response.json()) as ConnectorTokens;
}

/** Trades the code Google gave the connector page, with our PKCE verifier, for tokens. */
export function exchangeConnectorCode(
  config: Config,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ConnectorTokens> {
  // The page itself is the redirect URI Google saw.
  return post(config, "/token", { code, codeVerifier, redirectUri: config.connectorUrl }, fetchImpl);
}

/** A fresh Google access token for a refresh token the connector issued. */
export function refreshConnectorToken(
  config: Config,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ConnectorTokens> {
  return post(config, "/refresh", { refreshToken }, fetchImpl);
}
