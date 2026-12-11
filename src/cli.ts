#!/usr/bin/env node
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AdMobClient } from "./admob.js";
import { createTokenProvider, login } from "./auth.js";
import type { Config } from "./config.js";
import { loadConfig } from "./config.js";
import { createServer, VERSION } from "./server.js";

const HELP = `admob-mcp ${VERSION}

Usage:
  admob-mcp                              Start the MCP server on stdio
  admob-mcp auth                         Connect AdMob through Wortise, no OAuth client needed
  admob-mcp auth --client <file.json>    Sign in with your own OAuth client
  admob-mcp auth --adboard               Sign in with ADBoard's OAuth client
  admob-mcp auth --write                 Sign in again with edit permission
  admob-mcp serve                        Start the hosted connector (Streamable HTTP + OAuth)

Environment:
  ADMOB_MCP_ENABLE_WRITES=1   Offer the v1beta edit tools
  ADMOB_ACCOUNT_ID            Default publisher ID (pub-...)
  ADMOB_MCP_CONFIG_DIR        Where credentials live (default ~/.config/admob-mcp)
  ADMOB_MCP_CLIENT_FILE       OAuth client file
  ADMOB_MCP_TOKEN_FILE        Saved login file
  ADMOB_MCP_CONNECTOR_URL     Wortise connector page (default https://dashboard.wortise.com/connector)
  ADMOB_MCP_CONNECTOR_API_URL Wortise connector API (default https://api.pub.wortise.com/api/connector)

Hosted connector (serve):
  ADMOB_MCP_PUBLIC_URL        Public base URL, such as https://mcp.wortise.com
  ADMOB_MCP_SECRET            Key that seals the tokens Claude keeps (32+ random characters)
  PORT                        Port to listen on (default 8080)`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      client: { type: "string" },
      adboard: { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.version) return console.log(VERSION);

  const config = loadConfig();
  if (positionals[0] === "auth") {
    return login(config, {
      clientPath: values.client,
      adboard: values.adboard,
      write: values.write,
      openBrowser: true,
    });
  }
  if (positionals[0] === "serve") {
    const { startHttpServer } = await import("./http.js");
    return startHttpServer(config, process.env);
  }
  if (positionals.length) throw new Error(`Unknown command "${positionals[0]}". Try --help.`);

  // stdout carries the protocol, so nothing else may be printed there.
  const client = new AdMobClient(createTokenProvider(config), { accountId: config.accountId });
  await createServer(client, { writesEnabled: config.writesEnabled, connect: connector(config) })
    .connect(new StdioServerTransport());
}

/**
 * Sign-in for the connect_admob tool: one at a time, and a second call while one is waiting
 * returns the same link. The login finishes in the background and saves the token file, which
 * the tools read on their next call.
 */
function connector(config: Config): () => Promise<string> {
  let pending: Promise<string> | undefined;
  return () => {
    pending ??= new Promise<string>((resolve, reject) => {
      login(config, { write: config.writesEnabled, log: () => {}, onUrl: resolve, openBrowser: true })
        .catch((error: unknown) => {
          reject(error);
          console.error(error instanceof Error ? error.message : error);
        })
        .finally(() => {
          pending = undefined;
        });
    });
    return pending;
  };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
