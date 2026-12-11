export const NETWORK_DIMENSIONS = [
  "DATE", "MONTH", "WEEK", "AD_UNIT", "APP", "AD_TYPE", "COUNTRY", "FORMAT", "PLATFORM",
  "MOBILE_OS_VERSION", "GMA_SDK_VERSION", "APP_VERSION_NAME", "SERVING_RESTRICTION",
] as const;
export const NETWORK_METRICS = [
  "AD_REQUESTS", "CLICKS", "ESTIMATED_EARNINGS", "IMPRESSIONS", "IMPRESSION_CTR",
  "IMPRESSION_RPM", "MATCHED_REQUESTS", "MATCH_RATE", "SHOW_RATE",
] as const;
export const MEDIATION_DIMENSIONS = [
  "DATE", "MONTH", "WEEK", "AD_SOURCE", "AD_SOURCE_INSTANCE", "AD_UNIT", "APP", "MEDIATION_GROUP",
  "COUNTRY", "FORMAT", "PLATFORM", "MOBILE_OS_VERSION", "GMA_SDK_VERSION", "APP_VERSION_NAME",
  "SERVING_RESTRICTION",
] as const;
export const MEDIATION_METRICS = [
  "AD_REQUESTS", "CLICKS", "ESTIMATED_EARNINGS", "IMPRESSIONS", "IMPRESSION_CTR",
  "MATCHED_REQUESTS", "MATCH_RATE", "OBSERVED_ECPM", "AD_LOAD_LATENCY",
] as const;
export const CAMPAIGN_DIMENSIONS = [
  "DATE", "CAMPAIGN_ID", "CAMPAIGN_NAME", "AD_ID", "AD_NAME", "PLACEMENT_ID", "PLACEMENT_NAME",
  "PLACEMENT_PLATFORM", "COUNTRY", "FORMAT",
] as const;
export const CAMPAIGN_METRICS = [
  "IMPRESSIONS", "CLICKS", "CLICK_THROUGH_RATE", "INSTALLS", "ESTIMATED_COST", "AVERAGE_CPI",
  "INTERACTIONS",
] as const;

const TIME_DIMENSIONS = ["DATE", "WEEK", "MONTH"];

export interface ReportInput {
  start_date: string;
  end_date: string;
  dimensions: readonly string[];
  metrics: readonly string[];
  filters?: { dimension: string; values: string[] }[];
  sort?: { field: string; order: "ASCENDING" | "DESCENDING" }[];
  currency?: string;
  max_rows: number;
}

export function parseDate(value: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = new Date(`${value}T00:00:00Z`);
  if (!match || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`Invalid date "${value}". Use YYYY-MM-DD.`);
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function dateRange(start: string, end: string) {
  const range = { startDate: parseDate(start), endDate: parseDate(end) };
  if (start > end) throw new Error("start_date must not be after end_date.");
  return range;
}

export function buildReportSpec(input: ReportInput): Record<string, unknown> {
  // The API leaves row order undefined without a sort, which makes a capped report arbitrary.
  const time = input.dimensions.find((dimension) => TIME_DIMENSIONS.includes(dimension));
  const sort = input.sort?.length
    ? input.sort
    : time
      ? [{ field: time, order: "ASCENDING" as const }]
      : [{ field: input.metrics[0]!, order: "DESCENDING" as const }];

  for (const { field } of sort) {
    if (!input.dimensions.includes(field) && !input.metrics.includes(field)) {
      throw new Error(`Cannot sort by ${field}: add it to dimensions or metrics first.`);
    }
  }
  return {
    dateRange: dateRange(input.start_date, input.end_date),
    dimensions: input.dimensions,
    metrics: input.metrics,
    dimensionFilters: input.filters?.map(({ dimension, values }) => ({
      dimension,
      matchesAny: { values },
    })),
    sortConditions: sort.map(({ field, order }) =>
      input.dimensions.includes(field) ? { dimension: field, order } : { metric: field, order },
    ),
    localizationSettings: input.currency ? { currencyCode: input.currency } : undefined,
    maxReportRows: input.max_rows,
  };
}

interface MetricValue {
  integerValue?: string;
  doubleValue?: number;
  microsValue?: string;
}
export interface ReportRow {
  dimensionValues?: Record<string, { value?: string; displayLabel?: string }>;
  metricValues?: Record<string, MetricValue>;
}
export type ReportChunk = {
  header?: { localizationSettings?: { currencyCode?: string }; reportingTimeZone?: string };
  row?: ReportRow;
  footer?: { matchingRowCount?: string; warnings?: unknown[] };
};

function metricNumber(value: MetricValue): number | null {
  if (value.microsValue !== undefined) return Number(value.microsValue) / 1_000_000;
  if (value.integerValue !== undefined) return Number(value.integerValue);
  return value.doubleValue ?? null;
}

/** Turns the API's nested row into a flat one: labels, plain IDs and numbers in currency units. */
export function flattenRow(row: ReportRow): Record<string, string | number | null> {
  const flat: Record<string, string | number | null> = {};
  for (const [name, { value, displayLabel }] of Object.entries(row.dimensionValues ?? {})) {
    flat[name] = displayLabel ?? value ?? null;
    if (displayLabel !== undefined && value !== undefined && displayLabel !== value) {
      flat[`${name}_ID`] = value;
    }
  }
  for (const [name, value] of Object.entries(row.metricValues ?? {})) flat[name] = metricNumber(value);
  return flat;
}

export function formatReport(chunks: ReportChunk[]) {
  const header = chunks.find((chunk) => chunk.header)?.header;
  const footer = chunks.find((chunk) => chunk.footer)?.footer;
  const rows = chunks.flatMap((chunk) => (chunk.row ? [flattenRow(chunk.row)] : []));
  const matching = Number(footer?.matchingRowCount ?? rows.length);
  return {
    currency: header?.localizationSettings?.currencyCode,
    time_zone: header?.reportingTimeZone,
    row_count: rows.length,
    matching_row_count: matching,
    truncated: matching > rows.length,
    warnings: footer?.warnings,
    rows,
  };
}

/** The equally long period that ends the day before this one starts. */
export function previousPeriod(start: string, end: string): { start: string; end: string } {
  dateRange(start, end);
  const day = 86_400_000;
  const first = Date.parse(`${start}T00:00:00Z`);
  const length = Date.parse(`${end}T00:00:00Z`) - first;
  const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { start: iso(first - day - length), end: iso(first - day) };
}

type Change = { current: number | null; previous: number | null; change: number; change_pct: number | null };

/** Joins two reports on one dimension. A row missing from a period counts as zero there. */
export function compareRows(
  current: ReportRow[],
  previous: ReportRow[],
  dimension: string | undefined,
  metrics: readonly string[],
) {
  const keyOf = (row: ReportRow) => (dimension ? (row.dimensionValues?.[dimension]?.value ?? "") : "");
  const index = (rows: ReportRow[]) => new Map(rows.map((row) => [keyOf(row), row]));
  const [now, before] = [index(current), index(previous)];

  const rows = [...new Set([...now.keys(), ...before.keys()])].map((key) => {
    const row: Record<string, string | null | Change> = {};
    if (dimension) {
      const value = (now.get(key) ?? before.get(key))?.dimensionValues?.[dimension];
      row[dimension] = value?.displayLabel ?? value?.value ?? null;
      if (value?.displayLabel !== undefined && value.displayLabel !== value.value) row[`${dimension}_ID`] = key;
    }
    for (const metric of metrics) {
      const read = (source: ReportRow | undefined) => {
        const value = source?.metricValues?.[metric];
        return value ? metricNumber(value) : null;
      };
      const [a, b] = [read(now.get(key)), read(before.get(key))];
      const change = (a ?? 0) - (b ?? 0);
      row[metric] = { current: a, previous: b, change, change_pct: b ? (change / b) * 100 : null };
    }
    return row;
  });
  const size = (row: (typeof rows)[number]) => Math.abs((row[metrics[0]!] as Change).change);
  return rows.sort((a, b) => size(b) - size(a));
}
