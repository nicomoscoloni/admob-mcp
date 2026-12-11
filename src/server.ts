import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AdMobClient } from "./admob.js";
import { registerPrompts } from "./prompts.js";
import { registerReadTools } from "./tools/read.js";
import { registerReportTools } from "./tools/reports.js";
import { registerWriteTools } from "./tools/write.js";

export const VERSION = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }
).version;

const INSTRUCTIONS = `Tools for Google AdMob publisher accounts.
Reports: network_report covers AdMob Network earnings, mediation_report covers every ad source, campaign_report covers AdMob campaigns.
For "this week" or "yesterday", get today's date from get_account. Today's data is partial, so compare complete days.
When users say CPM or eCPM, use IMPRESSION_RPM in network reports and OBSERVED_ECPM in mediation reports. compare_periods answers "how did X do" questions in one call.
Money is in currency units, not micros, and rates go from 0 to 1. Report rows are capped by max_rows: check "truncated" before adding rows up, and drop dimensions to get exact totals.
Accounts can hold thousands of apps and ad units, so pass a search or filter when listing them.`;

const WRITE_INSTRUCTIONS = `
Write tools change the live account. Call them first without confirm to get a preview, show it to the user, and only pass confirm: true after the user agrees.`;

export interface ServerOptions {
  writesEnabled: boolean;
  /**
   * Starts a sign-in and resolves its URL. Only the local server has it: Wortise's hosted connector
   * signs in through Claude's own "Connect" button.
   */
  connect?: () => Promise<string>;
}

export function createServer(client: AdMobClient, options: ServerOptions): McpServer {
  const server = new McpServer(
    { name: "admob-mcp", version: VERSION },
    { instructions: INSTRUCTIONS + (options.writesEnabled ? WRITE_INSTRUCTIONS : "") },
  );
  registerReportTools(server, client);
  registerReadTools(server, client);
  registerPrompts(server);
  if (options.writesEnabled) registerWriteTools(server, client);
  const { connect } = options;
  if (connect) {
    server.registerTool(
      "connect_admob",
      {
        title: "Connect AdMob",
        description:
          "Starts the AdMob sign-in through Wortise and returns a link. Call it when another tool says AdMob is not connected, give the link to the user and wait until they say they approved access.",
        inputSchema: {},
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async () => ({
        content: [
          {
            type: "text" as const,
            text: `Ask the user to open this link, choose their AdMob Google account and approve access. It also opened in their browser if one is available. Afterwards AdMob tools work.\n\n${await connect()}`,
          },
        ],
      }),
    );
  }
  return server;
}
