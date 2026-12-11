import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const ask = (text: string) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "weekly_review",
    { title: "Weekly AdMob review", description: "Earnings and eCPM of the last 7 complete days against the 7 before." },
    () =>
      ask(
        "Review my AdMob performance. Compare the last 7 complete days with the 7 days before: earnings, eCPM, impressions and match rate. Then break the change down by app, country and ad format, name the three biggest causes with numbers, and say what to check next.",
      ),
  );
  server.registerPrompt(
    "explain_ecpm_change",
    {
      title: "Explain an eCPM change",
      description: "Find out where an eCPM rise or drop comes from.",
      argsSchema: { app: z.string().optional().describe("App name. Leave empty for the whole account.") },
    },
    ({ app }) =>
      ask(
        `Explain how eCPM changed ${app ? `in my app "${app}"` : "across my AdMob account"} over the last 7 complete days compared with the 7 before. Separate a real eCPM change within each country, format and ad source from a shift in the traffic mix. Give numbers for each cause and say so when the data cannot settle it.`,
      ),
  );
  server.registerPrompt(
    "mediation_audit",
    { title: "Mediation audit", description: "Compare ad sources and find weak spots in the waterfall." },
    () =>
      ask(
        "Audit my AdMob mediation over the last 30 complete days. Compare ad sources by earnings, observed eCPM, match rate and impressions, point out sources with a high match rate and low eCPM or the opposite, and suggest changes. Do not change anything in the account.",
      ),
  );
}
