#!/usr/bin/env node
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AdMobClient } from "./admob.js";
import { createTokenProvider, login } from "./auth.js";
import { loadConfig } from "./config.js";
import { createServer, VERSION } from "./server.js";

const HELP = `admob-mcp ${VERSION}

Usage:
  admob-mcp                              Start the MCP server on stdio
  admob-mcp auth --adboard               Sign in through ADBoard, no OAuth client needed
  admob-mcp auth --client <file.json>    Sign in with your own OAuth client
  admob-mcp auth --write                 Sign in again with edit permission

Environment:
  ADMOB_MCP_ENABLE_WRITES=1   Offer the v1beta edit tools
  ADMOB_ACCOUNT_ID            Default publisher ID (pub-...)
  ADMOB_MCP_CONFIG_DIR        Where credentials live (default ~/.config/admob-mcp)
  ADMOB_MCP_CLIENT_FILE       OAuth client file
  ADMOB_MCP_TOKEN_FILE        Saved login file`;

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
    return login(config, { clientPath: values.client, adboard: values.adboard, write: values.write });
  }
  if (positionals.length) throw new Error(`Unknown command "${positionals[0]}". Try --help.`);

  // stdout carries the protocol, so nothing else may be printed there.
  const client = new AdMobClient(createTokenProvider(config), { accountId: config.accountId });
  await createServer(client, config).connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
