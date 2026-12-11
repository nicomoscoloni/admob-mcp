import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AdMobClient } from "../admob.js";
import {
  CAMPAIGN_DIMENSIONS, CAMPAIGN_METRICS, MEDIATION_DIMENSIONS, MEDIATION_METRICS,
  NETWORK_DIMENSIONS, NETWORK_METRICS,
  buildReportSpec, compareRows, dateRange, flattenRow, formatReport, previousPeriod, type ReportChunk, type ReportRow,
} from "../reports.js";
import { account, json } from "./shared.js";

const annotations = { readOnlyHint: true, openWorldHint: true };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD, inclusive.");

function reportShape<D extends readonly [string, ...string[]], M extends readonly [string, ...string[]]>(
  dimensions: D,
  metrics: M,
) {
  return {
    account,
    start_date: date,
    end_date: date,
    dimensions: z.array(z.enum(dimensions)).default([]).describe("How to break rows down. Empty returns one total row."),
    metrics: z.array(z.enum(metrics)).min(1),
    filters: z
      .array(z.object({ dimension: z.enum(dimensions), values: z.array(z.string()).min(1) }))
      .optional()
      .describe("Keep rows matching any value. Use IDs, not names: an app ID, an ad unit ID, US. Values are case-sensitive, and a wrong one returns no rows instead of an error. FORMAT is lowercase here: rewarded, interstitial, banner, native, app_open. If unsure, run the report with that dimension and copy its value."),
    sort: z
      .array(
        z.object({
          field: z.enum([...dimensions, ...metrics] as [string, ...string[]]),
          order: z.enum(["ASCENDING", "DESCENDING"]),
        }),
      )
      .optional()
      .describe("Defaults to oldest first for time reports, otherwise the first metric, highest first."),
    currency: z.string().regex(/^[A-Z]{3}$/).optional().describe("ISO 4217 code. Defaults to the account currency."),
    max_rows: z.number().int().min(1).max(100_000).default(200),
  };
}

export function registerReportTools(server: McpServer, client: AdMobClient): void {
  server.registerTool(
    "network_report",
    {
      title: "AdMob Network report",
      description:
        "Earnings and performance of the AdMob Network: earnings, impressions, RPM, match rate, show rate, CTR. AD_REQUESTS and the rates based on it cannot be combined with AD_TYPE.",
      inputSchema: reportShape(NETWORK_DIMENSIONS, NETWORK_METRICS),
      annotations,
    },
    async (input) => {
      const name = await client.account(input.account);
      const chunks = await client.request<ReportChunk[]>("v1", `${name}/networkReport:generate`, {
        method: "POST",
        idempotent: true,
        body: { reportSpec: buildReportSpec(input) },
      });
      return json(formatReport(chunks));
    },
  );

  server.registerTool(
    "mediation_report",
    {
      title: "AdMob mediation report",
      description:
        "Earnings and performance across every mediated ad source, including third-party networks: earnings, observed eCPM, match rate, by ad source, mediation group, app or country.",
      inputSchema: reportShape(MEDIATION_DIMENSIONS, MEDIATION_METRICS),
      annotations,
    },
    async (input) => {
      const name = await client.account(input.account);
      const chunks = await client.request<ReportChunk[]>("v1", `${name}/mediationReport:generate`, {
        method: "POST",
        idempotent: true,
        body: { reportSpec: buildReportSpec(input) },
      });
      return json(formatReport(chunks));
    },
  );

  server.registerTool(
    "campaign_report",
    {
      title: "AdMob campaign report",
      description:
        "Results of campaigns run from AdMob, such as house and cross-promotion ads: impressions, clicks, installs, cost. Ranges of 30 days at most. Uses v1beta.",
      inputSchema: {
        account,
        start_date: date,
        end_date: date,
        dimensions: z.array(z.enum(CAMPAIGN_DIMENSIONS)).default([]),
        metrics: z.array(z.enum(CAMPAIGN_METRICS)).min(1),
        max_rows: z.number().int().min(1).max(100_000).default(200),
      },
      annotations,
    },
    async (input) => {
      const name = await client.account(input.account);
      const { rows = [] } = await client.request<{ rows?: ReportRow[] }>(
        "v1beta",
        `${name}/campaignReport:generate`,
        {
          method: "POST",
          idempotent: true,
          body: {
            reportSpec: {
              dateRange: dateRange(input.start_date, input.end_date),
              dimensions: input.dimensions,
              metrics: input.metrics,
            },
          },
        },
      );
      const kept = rows.slice(0, input.max_rows);
      return json({
        row_count: kept.length,
        matching_row_count: rows.length,
        truncated: rows.length > kept.length,
        rows: kept.map(flattenRow),
      });
    },
  );

  server.registerTool(
    "compare_periods",
    {
      title: "Compare two periods",
      description:
        "Compare a period with the previous one, in total or by one dimension, sorted by the biggest change in the first metric. Use it for questions like how CPM did this week or why earnings dropped.",
      inputSchema: {
        account,
        source: z
          .enum(["network", "mediation"])
          .default("network")
          .describe("network is the AdMob Network. mediation covers every ad source."),
        start_date: date,
        end_date: date,
        previous_start_date: date.optional().describe("Defaults to the equally long period right before."),
        previous_end_date: date.optional(),
        dimension: z
          .enum(["APP", "AD_UNIT", "COUNTRY", "FORMAT", "PLATFORM", "AD_SOURCE", "MEDIATION_GROUP"])
          .optional()
          .describe("AD_SOURCE and MEDIATION_GROUP need source: mediation."),
        metrics: z
          .array(z.enum([...new Set([...NETWORK_METRICS, ...MEDIATION_METRICS])] as [string, ...string[]]))
          .min(1)
          .optional()
          .describe("Defaults to earnings, eCPM, impressions and match rate."),
        currency: z.string().regex(/^[A-Z]{3}$/).optional(),
        max_rows: z.number().int().min(1).max(1000).default(25),
      },
      annotations,
    },
    async (input) => {
      const mediation = input.source === "mediation";
      const [dimensions, allowed]: [readonly string[], readonly string[]] = mediation
        ? [MEDIATION_DIMENSIONS, MEDIATION_METRICS]
        : [NETWORK_DIMENSIONS, NETWORK_METRICS];
      const metrics = input.metrics ?? [
        "ESTIMATED_EARNINGS", mediation ? "OBSERVED_ECPM" : "IMPRESSION_RPM", "IMPRESSIONS", "MATCH_RATE",
      ];
      const bad = [...metrics.filter((m) => !allowed.includes(m)), input.dimension].find(
        (field) => field && !allowed.includes(field) && !dimensions.includes(field),
      );
      if (bad) throw new Error(`${bad} is not available with source: ${input.source}.`);
      if (Boolean(input.previous_start_date) !== Boolean(input.previous_end_date)) {
        throw new Error("Provide both previous_start_date and previous_end_date, or neither.");
      }
      const before = input.previous_start_date
        ? { start: input.previous_start_date, end: input.previous_end_date! }
        : previousPeriod(input.start_date, input.end_date);

      const name = await client.account(input.account);
      const run = (start: string, end: string) =>
        client.request<ReportChunk[]>("v1", `${name}/${input.source}Report:generate`, {
          method: "POST",
          idempotent: true,
          body: {
            reportSpec: buildReportSpec({
              start_date: start,
              end_date: end,
              dimensions: input.dimension ? [input.dimension] : [],
              metrics,
              currency: input.currency,
              max_rows: 100_000,
            }),
          },
        });
      const [now, then] = await Promise.all([run(input.start_date, input.end_date), run(before.start, before.end)]);
      const rowsOf = (chunks: ReportChunk[]) => chunks.flatMap((chunk) => (chunk.row ? [chunk.row] : []));
      const rows = compareRows(rowsOf(now), rowsOf(then), input.dimension, metrics);
      const { currency, time_zone, warnings } = formatReport(now);
      return json({
        current: { start: input.start_date, end: input.end_date },
        previous: before,
        currency,
        time_zone,
        warnings,
        matching_row_count: rows.length,
        truncated: rows.length > input.max_rows,
        rows: rows.slice(0, input.max_rows),
      });
    },
  );
}
