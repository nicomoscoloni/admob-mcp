import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AdMobClient, ApiVersion, RequestOptions } from "../admob.js";
import { account, adUnitFragment, assertSameAccount, json } from "./shared.js";

const annotations = { readOnlyHint: true, openWorldHint: true };
const limit = z.number().int().min(1).max(1000).default(50).describe("Maximum items to return.");
const offset = z.number().int().min(0).default(0).describe("Matches to skip, to read the next batch.");
const search = z.string().optional().describe("Case-insensitive text to find in the name or ID.");

interface App {
  name: string;
  appId?: string;
  platform?: string;
  appApprovalState?: string;
  linkedAppInfo?: { displayName?: string; appStoreId?: string };
  manualAppInfo?: { displayName?: string };
}
interface AdUnit {
  name: string;
  adUnitId?: string;
  appId?: string;
  displayName?: string;
  adFormat?: string;
  adTypes?: string[];
}

const contains = (needle: string | undefined, ...values: (string | undefined)[]) =>
  !needle || values.some((value) => value?.toLowerCase().includes(needle.toLowerCase()));

/** The API has no search for these collections, so filter while paging and count every match. */
async function collect<T>(
  client: AdMobClient,
  version: ApiVersion,
  path: string,
  key: string,
  input: { limit: number; offset: number },
  keep: (item: T) => boolean = () => true,
  options?: RequestOptions,
) {
  const items: T[] = [];
  let matches = 0;
  for await (const page of client.pages<T>(version, path, key, options)) {
    for (const item of page) {
      if (!keep(item)) continue;
      if (matches >= input.offset && items.length < input.limit) items.push(item);
      matches++;
    }
  }
  return json({
    total_matches: matches,
    returned: items.length,
    has_more: input.offset + items.length < matches,
    items,
  });
}

export function registerReadTools(server: McpServer, client: AdMobClient): void {
  server.registerTool(
    "list_accounts",
    {
      title: "List AdMob accounts",
      description: "The AdMob publisher account of the signed-in user, with its currency and reporting time zone.",
      inputSchema: {},
      annotations,
    },
    async () => json(await client.request("v1", "accounts")),
  );

  server.registerTool(
    "get_account",
    {
      title: "Get account and today's date",
      description:
        "One publisher account, plus today's date in its reporting time zone. Call it to resolve relative ranges such as this week.",
      inputSchema: { account },
      annotations,
    },
    async (input) => {
      const found = await client.request<{ reportingTimeZone?: string }>("v1", await client.account(input.account));
      const now = new Date();
      const timeZone = found.reportingTimeZone || "America/Los_Angeles";
      return json({
        ...found,
        today: new Intl.DateTimeFormat("en-CA", { timeZone }).format(now),
        weekday: new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long" }).format(now),
      });
    },
  );

  server.registerTool(
    "list_apps",
    {
      title: "List apps",
      description: "Apps in the account, with platform, store ID and approval state.",
      inputSchema: {
        account,
        search,
        platform: z.enum(["ANDROID", "IOS"]).optional(),
        approval_state: z.enum(["ACTION_REQUIRED", "IN_REVIEW", "APPROVED"]).optional(),
        limit,
        offset,
      },
      annotations,
    },
    async (input) =>
      collect<App>(
        client, "v1", `${await client.account(input.account)}/apps`, "apps", input,
        (app) =>
          (!input.platform || app.platform === input.platform) &&
          (!input.approval_state || app.appApprovalState === input.approval_state) &&
          contains(
            input.search, app.appId, app.linkedAppInfo?.displayName, app.linkedAppInfo?.appStoreId,
            app.manualAppInfo?.displayName,
          ),
      ),
  );

  server.registerTool(
    "list_ad_units",
    {
      title: "List ad units",
      description: "Ad units in the account, optionally for one app or format.",
      inputSchema: {
        account,
        search,
        app_id: z.string().optional().describe("App ID such as ca-app-pub-9876543210987654~0123456789."),
        ad_format: z.string().optional().describe("For example BANNER, INTERSTITIAL, REWARDED, NATIVE, APP_OPEN."),
        limit,
        offset,
      },
      annotations,
    },
    async (input) =>
      collect<AdUnit>(
        client, "v1", `${await client.account(input.account)}/adUnits`, "adUnits", input,
        (unit) =>
          (!input.app_id || unit.appId === input.app_id) &&
          (!input.ad_format || unit.adFormat === input.ad_format.toUpperCase()) &&
          contains(input.search, unit.displayName, unit.adUnitId),
      ),
  );

  server.registerTool(
    "list_ad_sources",
    {
      title: "List ad sources",
      description: "Ad networks available for mediation, with the IDs mediation lines need. Uses v1beta.",
      inputSchema: { account, search, limit: limit.default(200), offset },
      annotations,
    },
    async (input) =>
      collect<{ title?: string; adSourceId?: string }>(
        client, "v1beta", `${await client.account(input.account)}/adSources`, "adSources", input,
        (source) => contains(input.search, source.title, source.adSourceId),
      ),
  );

  server.registerTool(
    "list_adapters",
    {
      title: "List adapters of an ad source",
      description:
        "Adapters of one ad source, with the configuration keys an ad unit mapping must provide. Uses v1beta.",
      inputSchema: { account, ad_source_id: z.string().regex(/^\d+$/), limit, offset },
      annotations,
    },
    async (input) =>
      collect(
        client, "v1beta",
        `${await client.account(input.account)}/adSources/${input.ad_source_id}/adapters`, "adapters", input,
      ),
  );

  server.registerTool(
    "list_mediation_groups",
    {
      title: "List mediation groups",
      description: "Mediation groups with their targeting and lines. v1beta method that requires Google's approval.",
      inputSchema: {
        account,
        filter: z
          .string()
          .optional()
          .describe('AdMob filter, for example: IN(PLATFORM, "ANDROID") AND CONTAINS_ANY(AD_UNIT_IDS, "ca-app-pub-1/2")'),
        limit,
        offset,
      },
      annotations,
    },
    async (input) =>
      collect(
        client, "v1beta", `${await client.account(input.account)}/mediationGroups`, "mediationGroups", input,
        undefined, { query: { filter: input.filter }, limitedAccess: true },
      ),
  );

  server.registerTool(
    "list_ad_unit_mappings",
    {
      title: "List ad unit mappings",
      description:
        "Third-party network settings attached to one ad unit. v1beta method that requires Google's approval.",
      inputSchema: {
        account,
        ad_unit_id: z.string(),
        filter: z.string().optional().describe('For example: IN(DISPLAY_NAME, "My mapping")'),
        limit,
        offset,
      },
      annotations,
    },
    async (input) => {
      const name = await client.account(input.account);
      assertSameAccount(name, input.ad_unit_id);
      return collect(
        client, "v1beta", `${name}/adUnits/${adUnitFragment(input.ad_unit_id)}/adUnitMappings`,
        "adUnitMappings", input, undefined,
        { query: { filter: input.filter }, limitedAccess: true },
      );
    },
  );
}
