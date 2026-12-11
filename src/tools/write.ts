import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { AdMobClient, RequestOptions } from "../admob.js";
import {
  buildGroupUpdate, buildNewLine, buildNewLines, lineUpdateSchema, newLineSchema,
} from "../mediation.js";
import { account, adUnitFragment, assertSameAccount, json } from "./shared.js";

const confirm = z
  .boolean()
  .default(false)
  .describe("Leave false to preview the request. Set true only after the user approves the preview.");
const additive = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const changing = { ...additive, destructiveHint: true };
const groupId = z.string().regex(/^\d+$/).describe("Mediation group ID.");
const adUnitId = z.string().regex(/^ca-app-pub-\d+\/\d+$/).describe("For example ca-app-pub-9876543210987654/0123456789.");
const regions = z.array(z.string().regex(/^[A-Z]{2}$/)).optional();

const mapping = z.object({
  ad_unit_id: adUnitId,
  adapter_id: z.string().regex(/^\d+$/).describe("From list_adapters."),
  display_name: z.string().min(1).optional(),
  configuration: z
    .record(z.string(), z.string())
    .describe("Values for the adapter's configuration metadata IDs, from list_adapters."),
});

export function registerWriteTools(server: McpServer, client: AdMobClient): void {
  async function apply(
    confirmed: boolean,
    path: string,
    options: RequestOptions & { method: "POST" | "PATCH" },
    note?: string,
  ) {
    if (!confirmed) {
      return json({
        preview: true,
        message: "Nothing was changed. Show this to the user and repeat the call with confirm: true if they approve.",
        warning: note,
        request: { method: options.method, path: `v1beta/${path}`, query: options.query, body: options.body },
      });
    }
    const result = await client.request("v1beta", path, { ...options, limitedAccess: true });
    return json({ applied: true, result });
  }

  server.registerTool(
    "create_app",
    {
      title: "Create app",
      description:
        "Add an app to AdMob. Give app_store_id for a published app or display_name for an unpublished one. Requires Google's approval.",
      inputSchema: {
        account,
        platform: z.enum(["ANDROID", "IOS"]),
        app_store_id: z.string().min(1).optional().describe("Play package name or numeric App Store ID. Linking is irreversible."),
        display_name: z.string().min(1).max(80).optional().describe("Name for an app that is not linked to a store."),
        confirm,
      },
      annotations: additive,
    },
    async (input) => {
      if (Boolean(input.app_store_id) === Boolean(input.display_name)) {
        throw new Error("Provide exactly one of app_store_id or display_name.");
      }
      return apply(
        input.confirm,
        `${await client.account(input.account)}/apps`,
        {
          method: "POST",
          body: {
            platform: input.platform,
            linkedAppInfo: input.app_store_id ? { appStoreId: input.app_store_id } : undefined,
            manualAppInfo: input.display_name ? { displayName: input.display_name } : undefined,
          },
        },
        input.app_store_id ? "Linking an app to a store listing cannot be undone." : undefined,
      );
    },
  );

  server.registerTool(
    "create_ad_unit",
    {
      title: "Create ad unit",
      description: "Create an ad unit in an app. Requires Google's approval.",
      inputSchema: {
        account,
        app_id: z.string().regex(/^ca-app-pub-\d+~\d+$/),
        display_name: z.string().min(1).max(80),
        ad_format: z.enum(["APP_OPEN", "BANNER", "INTERSTITIAL", "NATIVE", "REWARDED", "REWARDED_INTERSTITIAL"]),
        ad_types: z.array(z.enum(["RICH_MEDIA", "VIDEO"])).min(1),
        reward: z
          .object({ amount: z.number().int().min(1), type: z.string().min(1) })
          .optional()
          .describe("Only for REWARDED."),
        confirm,
      },
      annotations: additive,
    },
    async (input) => {
      if (input.reward && input.ad_format !== "REWARDED") {
        throw new Error("reward can only be set when ad_format is REWARDED.");
      }
      const name = await client.account(input.account);
      assertSameAccount(name, input.app_id);
      return apply(input.confirm, `${name}/adUnits`, {
        method: "POST",
        body: {
          appId: input.app_id,
          displayName: input.display_name,
          adFormat: input.ad_format,
          adTypes: input.ad_types,
          rewardSettings: input.reward
            ? { unitAmount: String(input.reward.amount), unitType: input.reward.type }
            : undefined,
        },
      });
    },
  );

  server.registerTool(
    "create_ad_unit_mappings",
    {
      title: "Create ad unit mappings",
      description:
        "Connect ad units to third-party networks for mediation, up to 100 at once. Requires Google's approval.",
      inputSchema: { account, mappings: z.array(mapping).min(1).max(100), confirm },
      annotations: additive,
    },
    async (input) => {
      const name = await client.account(input.account);
      const requests = input.mappings.map((item) => {
        assertSameAccount(name, item.ad_unit_id);
        return {
          parent: `${name}/adUnits/${adUnitFragment(item.ad_unit_id)}`,
          adUnitMapping: {
            adapterId: item.adapter_id,
            displayName: item.display_name,
            adUnitConfigurations: item.configuration,
          },
        };
      });
      return apply(input.confirm, `${name}/adUnitMappings:batchCreate`, { method: "POST", body: { requests } });
    },
  );

  server.registerTool(
    "create_mediation_group",
    {
      title: "Create mediation group",
      description: "Create a mediation group with its targeting and lines. Requires Google's approval.",
      inputSchema: {
        account,
        display_name: z.string().min(1).max(120),
        state: z.enum(["ENABLED", "DISABLED"]).default("DISABLED").describe("Enabled groups start serving."),
        platform: z.enum(["ANDROID", "IOS"]),
        ad_format: z.string().min(1).describe("For example BANNER, INTERSTITIAL, REWARDED, NATIVE."),
        ad_unit_ids: z.array(adUnitId).min(1),
        targeted_regions: regions,
        excluded_regions: regions,
        idfa_targeting: z.enum(["ALL", "AVAILABLE", "NOT_AVAILABLE"]).optional().describe("iOS only."),
        lines: z.array(newLineSchema).min(1),
        confirm,
      },
      annotations: additive,
    },
    async (input) => {
      const name = await client.account(input.account);
      for (const id of input.ad_unit_ids) assertSameAccount(name, id);
      return apply(input.confirm, `${name}/mediationGroups`, {
        method: "POST",
        body: {
          displayName: input.display_name,
          state: input.state,
          targeting: {
            platform: input.platform,
            format: input.ad_format,
            adUnitIds: input.ad_unit_ids,
            targetedRegionCodes: input.targeted_regions,
            excludedRegionCodes: input.excluded_regions,
            idfaTargeting: input.idfa_targeting,
          },
          mediationGroupLines: buildNewLines(input.lines),
        },
      });
    },
  );

  server.registerTool(
    "update_mediation_group",
    {
      title: "Update mediation group",
      description:
        "Change lines of a mediation group (CPM, mode, state, name, mappings), add lines, or replace its ad units. Only the fields you pass change. Requires Google's approval.",
      inputSchema: {
        account,
        mediation_group_id: groupId,
        update_lines: z.array(lineUpdateSchema).optional(),
        add_lines: z.array(newLineSchema).optional(),
        ad_unit_ids: z
          .array(adUnitId)
          .min(1)
          .optional()
          .describe("The complete new list. Ad units left out stop being targeted."),
        confirm,
      },
      annotations: changing,
    },
    async (input) => {
      const name = await client.account(input.account);
      for (const id of input.ad_unit_ids ?? []) assertSameAccount(name, id);
      const { updateMask, body } = buildGroupUpdate(input);
      return apply(
        input.confirm,
        `${name}/mediationGroups/${input.mediation_group_id}`,
        { method: "PATCH", query: { updateMask }, body },
        input.ad_unit_ids ? "This replaces the group's whole ad unit list." : undefined,
      );
    },
  );

  server.registerTool(
    "create_mediation_ab_experiment",
    {
      title: "Create mediation A/B experiment",
      description:
        "Start an A/B test on a mediation group: variant A keeps the current lines, variant B uses the given ones. Requires Google's approval.",
      inputSchema: {
        account,
        mediation_group_id: groupId,
        display_name: z.string().min(1),
        treatment_traffic_percentage: z
          .union([z.literal(1), z.literal(10), z.literal(50)])
          .describe("Share of users sent to variant B. The API accepts 1, 10 or 50."),
        treatment_lines: z.array(newLineSchema).min(1),
        confirm,
      },
      annotations: changing,
    },
    async (input) =>
      apply(
        input.confirm,
        `${await client.account(input.account)}/mediationGroups/${input.mediation_group_id}/mediationAbExperiments`,
        {
          method: "POST",
          body: {
            displayName: input.display_name,
            treatmentTrafficPercentage: String(input.treatment_traffic_percentage),
            treatmentMediationLines: input.treatment_lines.map((line, index) => ({
              mediationGroupLine: buildNewLine(line, index),
            })),
          },
        },
      ),
  );

  server.registerTool(
    "stop_mediation_ab_experiment",
    {
      title: "Stop mediation A/B experiment",
      description:
        "End the running experiment of a mediation group and keep the chosen variant. Requires Google's approval.",
      inputSchema: {
        account,
        mediation_group_id: groupId,
        winner: z.enum(["A", "B"]).describe("A is the original setup, B is the treatment."),
        confirm,
      },
      annotations: changing,
    },
    async (input) =>
      apply(
        input.confirm,
        `${await client.account(input.account)}/mediationGroups/${input.mediation_group_id}/mediationAbExperiments:stop`,
        { method: "POST", body: { variantChoice: `VARIANT_CHOICE_${input.winner}` } },
        "The experiment ends and the chosen variant stays in place.",
      ),
  );
}
