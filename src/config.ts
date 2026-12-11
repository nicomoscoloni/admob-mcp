import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const READ_SCOPES = [
  "https://www.googleapis.com/auth/admob.readonly",
  "https://www.googleapis.com/auth/admob.report",
];
export const WRITE_SCOPE = "https://www.googleapis.com/auth/admob.monetization";

export interface Config {
  clientFile: string;
  tokenFile: string;
  /** ADBoard's public desktop client, when the build ships one. */
  adboardClientFile: string;
  accountId?: string;
  writesEnabled: boolean;
  /** Wortise dashboard page that runs the Google sign-in for the connector. */
  connectorUrl: string;
  /** Wortise API that trades the connector's codes and refresh tokens. */
  connectorApiUrl: string;
}

export const DEFAULT_CONNECTOR_URL = "https://dashboard.wortise.com/connector";
export const DEFAULT_CONNECTOR_API_URL = "https://api.pub.wortise.com/api/connector";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dir = env.ADMOB_MCP_CONFIG_DIR || join(homedir(), ".config", "admob-mcp");
  return {
    clientFile: env.ADMOB_MCP_CLIENT_FILE || join(dir, "client.json"),
    tokenFile: env.ADMOB_MCP_TOKEN_FILE || join(dir, "token.json"),
    adboardClientFile: fileURLToPath(new URL("../adboard-oauth-client.json", import.meta.url)),
    accountId: env.ADMOB_ACCOUNT_ID || undefined,
    writesEnabled: /^(1|true|yes)$/i.test(env.ADMOB_MCP_ENABLE_WRITES ?? ""),
    connectorUrl: env.ADMOB_MCP_CONNECTOR_URL || DEFAULT_CONNECTOR_URL,
    connectorApiUrl: (env.ADMOB_MCP_CONNECTOR_API_URL || DEFAULT_CONNECTOR_API_URL).replace(/\/+$/, ""),
  };
}
