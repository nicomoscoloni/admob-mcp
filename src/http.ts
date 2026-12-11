import { createHash } from "node:crypto";
import express from "express";
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AdMobClient } from "./admob.js";
import { connectorTokenProvider } from "./auth.js";
import type { Config } from "./config.js";
import { CONNECTOR_CALLBACK_PATH, HostedAuthProvider } from "./hosted-auth.js";
import { createServer } from "./server.js";

/** Google access tokens per user, so a conversation does not refresh on every call. */
const providers = new Map<string, { get: () => Promise<string>; lastUsed: number }>();

function tokenSourceFor(config: Config, refreshToken: string): () => Promise<string> {
  const key = createHash("sha256").update(refreshToken).digest("base64url");
  const now = Date.now();
  for (const [other, entry] of providers) if (now - entry.lastUsed > 2 * 60 * 60_000) providers.delete(other);
  let entry = providers.get(key);
  if (!entry) {
    entry = { get: connectorTokenProvider(config, refreshToken), lastUsed: now };
    providers.set(key, entry);
  }
  entry.lastUsed = now;
  return entry.get;
}

/**
 * The Express app of the hosted connector: OAuth metadata, registration, authorization and token
 * endpoints for Claude, the callback from Wortise's connector page, and the MCP endpoint at
 * `/mcp` (Streamable HTTP, stateless: a new server per request, built for the caller's token).
 */
export function createHttpApp(config: Config, options: { publicUrl: URL; secret: string; fetch?: typeof fetch }) {
  const { publicUrl } = options;
  const mcpUrl = new URL("/mcp", publicUrl);
  const provider = new HostedAuthProvider(config, options.secret, publicUrl, options.fetch);
  const app = express();
  // Behind one proxy (Cloud Run, a load balancer): the rate limits of the auth routes count real clients.
  app.set("trust proxy", 1);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: publicUrl,
      resourceServerUrl: mcpUrl,
      resourceName: "AdMob",
      serviceDocumentationUrl: new URL("https://github.com/nicomoscoloni/admob-mcp#readme"),
    }),
  );
  app.get(CONNECTOR_CALLBACK_PATH, (req, res, next) => {
    provider.handleConnectorCallback(req.query, res).catch(next);
  });

  const auth = requireBearerAuth({
    verifier: provider,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
  });
  app.post("/mcp", auth, express.json({ limit: "1mb" }), async (req, res, next) => {
    try {
      const refreshToken = req.auth?.extra?.refreshToken as string;
      const client = new AdMobClient(tokenSourceFor(config, refreshToken), { accountId: config.accountId });
      const server = createServer(client, { writesEnabled: config.writesEnabled });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      next(error);
    }
  });
  // Stateless: no stream to resume and no session to end.
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    });
  });
  return app;
}

/** Starts the hosted connector from the environment of `admob-mcp serve`. */
export async function startHttpServer(config: Config, env: NodeJS.ProcessEnv): Promise<void> {
  if (!env.ADMOB_MCP_PUBLIC_URL) throw new Error("Set ADMOB_MCP_PUBLIC_URL, such as https://mcp.pub.wortise.com");
  if (!env.ADMOB_MCP_SECRET) throw new Error("Set ADMOB_MCP_SECRET to 32 or more random characters.");
  const app = createHttpApp(config, { publicUrl: new URL(env.ADMOB_MCP_PUBLIC_URL), secret: env.ADMOB_MCP_SECRET });
  const port = Number(env.PORT || 8080);
  await new Promise<void>((resolve, reject) => {
    app.listen(port, (error) => (error ? reject(error) : resolve()));
  });
  console.error(`admob-mcp connector listening on port ${port}, public URL ${env.ADMOB_MCP_PUBLIC_URL}`);
}
