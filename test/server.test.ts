import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { AdMobClient } from "../src/admob.js";
import { createServer } from "../src/server.js";

interface Call { method: string; url: URL; body: any }
type Reply = { status?: number; body: unknown };

async function connect(reply: (call: Call) => Reply, writesEnabled = false) {
  const calls: Call[] = [];
  const fake = (async (url: URL, init: RequestInit) => {
    const call = { method: init.method!, url, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const { status = 200, body } = reply(call);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  const admob = new AdMobClient(async () => "token", { accountId: "pub-1", fetch: fake, retryDelayMs: 0 });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createServer(admob, { writesEnabled }).connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as any;
    const text = result.content[0].text as string;
    return { error: Boolean(result.isError), text, data: result.isError ? undefined : JSON.parse(text) };
  };
  return { client, calls, call };
}

const row = (dimensionValues: object, metricValues: object) => ({ row: { dimensionValues, metricValues } });
const range = { start_date: "2026-01-08", end_date: "2026-01-14" };

describe("tools", () => {
  it("offers write tools only when enabled", async () => {
    const names = async (on: boolean) =>
      (await (await connect(() => ({ body: {} }), on)).client.listTools()).tools.map((tool) => tool.name);
    const [read, all] = [await names(false), await names(true)];
    expect(read.filter((name) => /create|update|stop/.test(name))).toEqual([]);
    expect(all.length - read.length).toBe(7);
  });

  it("converts micros, keeps IDs and reports truncation", async () => {
    const { call, calls } = await connect(() => ({
      body: [
        { header: { localizationSettings: { currencyCode: "USD" } } },
        row({ APP: { value: "ca-app-pub-1~2", displayLabel: "Game" } }, { ESTIMATED_EARNINGS: { microsValue: "6500000" }, CLICKS: { integerValue: "3" } }),
        { footer: { matchingRowCount: "9" } },
      ],
    }));
    const { data } = await call("network_report", { ...range, dimensions: ["APP"], metrics: ["ESTIMATED_EARNINGS", "CLICKS"], max_rows: 1 });
    expect(data.rows).toEqual([{ APP: "Game", APP_ID: "ca-app-pub-1~2", ESTIMATED_EARNINGS: 6.5, CLICKS: 3 }]);
    expect(data).toMatchObject({ truncated: true, matching_row_count: 9, currency: "USD" });
    expect(calls[0]!.url.pathname).toBe("/v1/accounts/pub-1/networkReport:generate");
    expect(calls[0]!.body.reportSpec.sortConditions).toEqual([{ metric: "ESTIMATED_EARNINGS", order: "DESCENDING" }]);
  });

  it("rejects impossible dates and unrequested sort fields", async () => {
    const { call, calls } = await connect(() => ({ body: [] }));
    expect((await call("network_report", { ...range, end_date: "2026-02-30", metrics: ["CLICKS"] })).error).toBe(true);
    expect((await call("network_report", { ...range, metrics: ["CLICKS"], sort: [{ field: "APP", order: "ASCENDING" }] })).error).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("compares with the previous period, including rows that disappeared", async () => {
    const { call, calls } = await connect(({ body }) => {
      const now = body.reportSpec.dateRange.startDate.day === 8;
      const earn = (id: string, micros: number) => row({ APP: { value: id, displayLabel: id } }, { ESTIMATED_EARNINGS: { microsValue: String(micros) } });
      return { body: now ? [earn("a", 3e6)] : [earn("a", 2e6), earn("gone", 5e6)] };
    });
    const { data } = await call("compare_periods", { ...range, dimension: "APP", metrics: ["ESTIMATED_EARNINGS"] });
    expect(data.previous).toEqual({ start: "2026-01-01", end: "2026-01-07" });
    expect(data.rows[0]).toMatchObject({ APP: "gone", ESTIMATED_EARNINGS: { current: null, previous: 5, change: -5, change_pct: -100 } });
    expect(data.rows[1].ESTIMATED_EARNINGS.change_pct).toBe(50);
    expect(calls).toHaveLength(2);
    expect((await call("compare_periods", { ...range, dimension: "AD_SOURCE" })).error).toBe(true);
  });

  it("filters across pages", async () => {
    const unit = (id: number, displayName: string) => ({ name: `accounts/pub-1/adUnits/${id}`, adUnitId: `ca-app-pub-1/${id}`, displayName });
    const { call } = await connect(({ url }) => ({
      body: url.searchParams.get("pageToken")
        ? { adUnits: [unit(3, "Home banner")] }
        : { adUnits: [unit(1, "Banner"), unit(2, "Rewarded")], nextPageToken: "n" },
    }));
    const { data } = await call("list_ad_units", { search: "banner", limit: 1 });
    expect(data).toMatchObject({ total_matches: 2, returned: 1, has_more: true });
    expect((await call("list_ad_units", { search: "banner", limit: 1, offset: 1 })).data.items[0].adUnitId).toBe("ca-app-pub-1/3");
  });

  it("explains limited access", async () => {
    const { call } = await connect(() => ({ status: 403, body: { error: { status: "PERMISSION_DENIED", message: "no" } } }));
    expect((await call("list_mediation_groups")).text).toContain("AdMob account manager");
  });

  it("retries reads but never writes", async () => {
    const down = () => ({ status: 503, body: { error: { message: "down" } } });
    const read = await connect(down);
    await read.call("list_accounts");
    expect(read.calls).toHaveLength(3);
    const write = await connect(down, true);
    await write.call("create_app", { platform: "IOS", display_name: "X", confirm: true });
    expect(write.calls).toHaveLength(1);
  });

  it("previews writes without calling Google", async () => {
    const { call, calls } = await connect(() => ({ body: {} }), true);
    const args = { mediation_group_id: "7", update_lines: [{ id: "12", cpm_usd: 1.1, state: "ENABLED" }] };
    const { data } = await call("update_mediation_group", args);
    expect(data.preview).toBe(true);
    expect(calls).toHaveLength(0);

    await call("update_mediation_group", { ...args, confirm: true });
    expect(calls[0]!.method).toBe("PATCH");
    expect(calls[0]!.url.searchParams.get("updateMask")).toBe(
      'mediation_group_lines["12"].cpm_micros,mediation_group_lines["12"].state',
    );
    expect(calls[0]!.body).toEqual({ mediationGroupLines: { "12": { id: "12", cpmMicros: "1100000", state: "ENABLED" } } });
  });

  it("builds each create request as the v1beta reference describes", async () => {
    const { call, calls } = await connect(() => ({ body: {} }), true);
    const line = { display_name: "Net", ad_source_id: "5", cpm_mode: "MANUAL", cpm_usd: 2 };
    await call("create_ad_unit", { app_id: "ca-app-pub-1~2", display_name: "R", ad_format: "REWARDED", ad_types: ["VIDEO"], reward: { amount: 1, type: "coin" }, confirm: true });
    await call("create_ad_unit_mappings", { mappings: [{ ad_unit_id: "ca-app-pub-1/3", adapter_id: "4", configuration: { "1": "x" } }], confirm: true });
    await call("create_mediation_group", { display_name: "G", platform: "IOS", ad_format: "REWARDED", ad_unit_ids: ["ca-app-pub-1/3"], lines: [line, line], confirm: true });
    await call("create_mediation_ab_experiment", { mediation_group_id: "7", display_name: "T", treatment_traffic_percentage: 50, treatment_lines: [line], confirm: true });
    await call("stop_mediation_ab_experiment", { mediation_group_id: "7", winner: "B", confirm: true });
    expect(calls.map((c) => c.url.pathname.replace("/v1beta/accounts/pub-1/", ""))).toEqual([
      "adUnits", "adUnitMappings:batchCreate", "mediationGroups",
      "mediationGroups/7/mediationAbExperiments", "mediationGroups/7/mediationAbExperiments:stop",
    ]);
    expect(calls[1]!.body.requests[0].parent).toBe("accounts/pub-1/adUnits/3");
    expect(Object.keys(calls[2]!.body.mediationGroupLines).sort()).toEqual(["-1", "-2"]);
    expect(calls[2]!.body.state).toBe("DISABLED");
    expect(calls[4]!.body).toEqual({ variantChoice: "VARIANT_CHOICE_B" });
  });

  it("refuses IDs from another publisher and ambiguous apps", async () => {
    const { call, calls } = await connect(() => ({ body: {} }), true);
    const other = { app_id: "ca-app-pub-9~2", display_name: "R", ad_format: "BANNER", ad_types: ["VIDEO"], confirm: true };
    expect((await call("create_ad_unit", other)).error).toBe(true);
    expect((await call("create_app", { platform: "IOS", confirm: true })).error).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("connect_admob", () => {
  it("is offered by the local server and returns the sign-in link", async () => {
    const admob = new AdMobClient(async () => "token", { accountId: "pub-1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0" });
    const server = createServer(admob, {
      writesEnabled: false,
      connect: async () => "https://dashboard.wortise.com/connector?state=x",
    });
    await Promise.all([server.connect(a), client.connect(b)]);
    const result = (await client.callTool({ name: "connect_admob", arguments: {} })) as any;
    expect(result.content[0].text).toContain("https://dashboard.wortise.com/connector?state=x");
  });
});
