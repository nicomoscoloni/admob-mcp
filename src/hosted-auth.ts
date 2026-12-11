import type { Response } from "express";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { InvalidGrantError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthClientInformationFull, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { Config } from "./config.js";
import { connectorSignInUrl, createPkce, exchangeConnectorCode } from "./connector.js";
import { fingerprint, Sealer } from "./seal.js";

/** Path of the hosted server that receives Google's answer from Wortise's connector page. */
export const CONNECTOR_CALLBACK_PATH = "/oauth/callback";

const STATE_TTL = 15 * 60;
const CODE_TTL = 5 * 60;
const ACCESS_TTL = 60 * 60;

/** A sign-in waiting on Google, sealed into the `state` that travels through the connector page. */
interface PendingSignIn {
  /** Fingerprint of the Claude client that asked. */
  client: string;
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  /** Our PKCE verifier for the Google code, bound by the connector page. */
  verifier: string;
}

/** What an authorization code, access token or refresh token of ours carries. */
interface Grant {
  client: string;
  /** The Google refresh token, which only Wortise's connector API can use. */
  refreshToken: string;
}

interface SealedCode extends Grant {
  codeChallenge: string;
  redirectUri: string;
}

/**
 * OAuth authorization server of the hosted connector, for Claude's "Connect" button. Claude
 * registers itself and starts a sign-in here; we send the user to Wortise's `/connector` page,
 * which runs Google's consent and comes back to `CONNECTOR_CALLBACK_PATH`; we trade that code at
 * Wortise for a Google refresh token and give Claude our own code, then tokens. Everything is
 * stateless: client registrations, state, codes and tokens are sealed strings, and the Google
 * refresh token lives only inside the tokens Claude keeps.
 */
export class HostedAuthProvider implements OAuthServerProvider {
  private readonly sealer: Sealer;
  /** Codes already redeemed by this instance, so a code works once here. */
  private readonly usedCodes = new Map<string, number>();

  constructor(
    private readonly config: Config,
    secret: string,
    private readonly publicUrl: URL,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.sealer = new Sealer(secret);
  }

  /** Registrations are sealed into the client ID itself. */
  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: (clientId) => {
        const opened = this.sealer.open<Omit<OAuthClientInformationFull, "client_id">>("client", clientId);
        return opened && { ...opened.value, client_id: clientId };
      },
      registerClient: (client) => {
        const { client_id: _ignored, ...metadata } = client as OAuthClientInformationFull;
        return { ...metadata, client_id: this.sealer.seal("client", metadata) };
      },
    };
  }

  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response): Promise<void> {
    const pkce = createPkce();
    const pending: PendingSignIn = {
      client: fingerprint(client.client_id),
      redirectUri: params.redirectUri,
      state: params.state,
      codeChallenge: params.codeChallenge,
      verifier: pkce.verifier,
    };
    res.redirect(
      connectorSignInUrl(this.config, {
        callback: new URL(CONNECTOR_CALLBACK_PATH, this.publicUrl).toString(),
        state: this.sealer.seal("state", pending, STATE_TTL),
        codeChallenge: pkce.challenge,
        write: this.config.writesEnabled,
      }),
    );
  }

  /**
   * Finishes a sign-in when the connector page comes back with Google's answer: trades the code
   * at Wortise and sends the user back to Claude with a code of ours, or with the error.
   */
  async handleConnectorCallback(query: Record<string, unknown>, res: Response): Promise<void> {
    const opened =
      typeof query.state === "string" ? this.sealer.open<PendingSignIn>("state", query.state) : undefined;
    if (!opened) {
      res.status(400).type("text/plain").send("This sign-in expired. Start it again from Claude.");
      return;
    }
    const pending = opened.value;
    const back = new URL(pending.redirectUri);
    if (pending.state) back.searchParams.set("state", pending.state);

    const code = typeof query.code === "string" ? query.code : undefined;
    if (!code) {
      back.searchParams.set("error", "access_denied");
      res.redirect(back.toString());
      return;
    }
    const tokens = await exchangeConnectorCode(this.config, code, pending.verifier, this.fetchImpl).catch(
      () => undefined,
    );
    if (!tokens?.refreshToken) {
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("error_description", "Google did not authorize AdMob access.");
      res.redirect(back.toString());
      return;
    }
    const sealed: SealedCode = {
      client: pending.client,
      refreshToken: tokens.refreshToken,
      codeChallenge: pending.codeChallenge,
      redirectUri: pending.redirectUri,
    };
    back.searchParams.set("code", this.sealer.seal("code", sealed, CODE_TTL));
    res.redirect(back.toString());
  }

  private openCode(client: OAuthClientInformationFull, code: string): SealedCode {
    const opened = this.sealer.open<SealedCode>("code", code);
    if (!opened || opened.value.client !== fingerprint(client.client_id)) {
      throw new InvalidGrantError("Invalid or expired authorization code");
    }
    return opened.value;
  }

  async challengeForAuthorizationCode(client: OAuthClientInformationFull, code: string): Promise<string> {
    return this.openCode(client, code).codeChallenge;
  }

  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    code: string,
    _codeVerifier?: string,
    redirectUri?: string,
  ): Promise<OAuthTokens> {
    const sealed = this.openCode(client, code);
    if (redirectUri && redirectUri !== sealed.redirectUri) throw new InvalidGrantError("redirect_uri mismatch");
    this.forgetOldCodes();
    if (this.usedCodes.has(code)) throw new InvalidGrantError("Authorization code already used");
    this.usedCodes.set(code, Date.now() + CODE_TTL * 1000);
    return this.issueTokens({ client: sealed.client, refreshToken: sealed.refreshToken });
  }

  async exchangeRefreshToken(client: OAuthClientInformationFull, refreshToken: string): Promise<OAuthTokens> {
    const opened = this.sealer.open<Grant>("refresh", refreshToken);
    if (!opened || opened.value.client !== fingerprint(client.client_id)) {
      throw new InvalidGrantError("Invalid refresh token");
    }
    return this.issueTokens(opened.value);
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const opened = this.sealer.open<Grant>("access", token);
    if (!opened) throw new InvalidTokenError("Invalid or expired access token");
    return {
      token,
      clientId: opened.value.client,
      scopes: [],
      expiresAt: opened.expiresAt,
      extra: { refreshToken: opened.value.refreshToken },
    };
  }

  private issueTokens(grant: Grant): OAuthTokens {
    return {
      access_token: this.sealer.seal("access", grant, ACCESS_TTL),
      token_type: "bearer",
      expires_in: ACCESS_TTL,
      refresh_token: this.sealer.seal("refresh", grant),
    };
  }

  private forgetOldCodes(): void {
    const now = Date.now();
    for (const [code, until] of this.usedCodes) if (until < now) this.usedCodes.delete(code);
  }
}
