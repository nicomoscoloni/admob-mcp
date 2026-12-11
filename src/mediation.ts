import { z } from "zod";

const adUnitId = z
  .string()
  .regex(/^ca-app-pub-\d+\/\d+$/, "Expected an ad unit ID like ca-app-pub-9876543210987654/0123456789");
const mappings = z
  .record(adUnitId, z.string().regex(/^accounts\/pub-\d+\/adUnits\/\d+\/adUnitMappings\/\d+$/))
  .describe("Ad unit ID to ad unit mapping resource name. Not needed for the AdMob Network source.");
const cpmUsd = z.number().min(0.01).describe("CPM in US dollars, the only currency the API supports. Used with MANUAL.");

export const newLineSchema = z
  .object({
    display_name: z.string().min(1).max(255),
    ad_source_id: z.string().regex(/^\d+$/).describe("From list_ad_sources."),
    cpm_mode: z.enum(["LIVE", "MANUAL"]),
    cpm_usd: cpmUsd.optional(),
    state: z.enum(["ENABLED", "DISABLED"]).default("ENABLED"),
    ad_unit_mappings: mappings.optional(),
  })
  .refine((line) => line.cpm_mode !== "MANUAL" || line.cpm_usd !== undefined, {
    message: "cpm_usd is required when cpm_mode is MANUAL",
  });
export type NewLine = z.infer<typeof newLineSchema>;

export const lineUpdateSchema = z.object({
  id: z.string().regex(/^\d+$/).describe("Existing mediation line ID."),
  display_name: z.string().min(1).max(255).optional(),
  cpm_mode: z.enum(["LIVE", "MANUAL"]).optional(),
  cpm_usd: cpmUsd.optional(),
  state: z.enum(["ENABLED", "DISABLED", "REMOVED"]).optional(),
  ad_unit_mappings: mappings.optional(),
});
export type LineUpdate = z.infer<typeof lineUpdateSchema>;

const micros = (usd: number) => String(Math.round(usd * 1_000_000));

/** The API wants distinct negative IDs as placeholders for lines that do not exist yet. */
export function buildNewLine(line: NewLine, index: number) {
  return {
    id: String(-(index + 1)),
    displayName: line.display_name,
    adSourceId: line.ad_source_id,
    cpmMode: line.cpm_mode,
    cpmMicros: line.cpm_usd === undefined ? undefined : micros(line.cpm_usd),
    state: line.state,
    adUnitMappings: line.ad_unit_mappings,
  };
}

export function buildNewLines(lines: NewLine[]) {
  return Object.fromEntries(lines.map(buildNewLine).map((line) => [line.id, line]));
}

/** Builds the PATCH body together with the field mask that limits what it can touch. */
export function buildGroupUpdate(input: {
  update_lines?: LineUpdate[];
  add_lines?: NewLine[];
  ad_unit_ids?: string[];
}) {
  const mask: string[] = [];
  const lines: Record<string, Record<string, unknown>> = {};

  for (const update of input.update_lines ?? []) {
    if (lines[update.id]) throw new Error(`Line ${update.id} appears twice in update_lines.`);
    const path = `mediation_group_lines["${update.id}"]`;
    const line: Record<string, unknown> = { id: update.id };
    const set = (field: string, key: string, value: unknown) => {
      if (value === undefined) return;
      line[key] = value;
      mask.push(`${path}.${field}`);
    };
    set("display_name", "displayName", update.display_name);
    set("cpm_mode", "cpmMode", update.cpm_mode);
    set("cpm_micros", "cpmMicros", update.cpm_usd === undefined ? undefined : micros(update.cpm_usd));
    set("state", "state", update.state);
    if (update.ad_unit_mappings) {
      line.adUnitMappings = update.ad_unit_mappings;
      for (const id of Object.keys(update.ad_unit_mappings)) mask.push(`${path}.ad_unit_mappings["${id}"]`);
    }
    lines[update.id] = line;
  }
  for (const [id, line] of Object.entries(buildNewLines(input.add_lines ?? []))) {
    lines[id] = line;
    mask.push(`mediation_group_lines["${id}"]`);
  }
  if (input.ad_unit_ids) mask.push("targeting.ad_unit_ids");
  if (!mask.length) throw new Error("Nothing to update.");

  return {
    updateMask: mask.join(","),
    body: {
      mediationGroupLines: Object.keys(lines).length ? lines : undefined,
      targeting: input.ad_unit_ids ? { adUnitIds: input.ad_unit_ids } : undefined,
    },
  };
}
