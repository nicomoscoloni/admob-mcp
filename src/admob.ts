const BASE_URL = "https://admob.googleapis.com";

export type ApiVersion = "v1" | "v1beta";

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH";
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Mark methods Google only opens to approved accounts, to explain a 403. */
  limitedAccess?: boolean;
  /** Safe to repeat after a transient failure. Never set on writes. */
  idempotent?: boolean;
}

interface GoogleError {
  code?: number;
  message?: string;
  status?: string;
  details?: { reason?: string }[];
}

export class AdMobError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly status?: string,
  ) {
    super(message);
    this.name = "AdMobError";
  }
}

const LIMITED_ACCESS_HELP =
  "Google limits this v1beta method to approved accounts. Ask your AdMob account manager to enable it for your publisher ID.";

function explain(error: GoogleError, httpStatus: number, limitedAccess: boolean): string {
  const base = `AdMob API error ${httpStatus}${error.status ? ` ${error.status}` : ""}: ${error.message ?? "unknown error"}`;
  const reasons = (error.details ?? []).map((detail) => detail.reason);
  if (reasons.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
    return `${base}\nThe saved login lacks the required permission. For write tools, run "admob-mcp auth --write".`;
  }
  if (reasons.includes("SERVICE_DISABLED")) {
    return `${base}\nEnable the AdMob API in the Google Cloud project that owns your OAuth client.`;
  }
  if (httpStatus === 403 && limitedAccess) return `${base}\n${LIMITED_ACCESS_HELP}`;
  return base;
}

export class AdMobClient {
  private defaultAccount?: string;

  constructor(
    private readonly getToken: () => Promise<string>,
    private readonly options: {
      accountId?: string;
      fetch?: typeof fetch;
      retryDelayMs?: number;
    } = {},
  ) {}

  async request<T>(version: ApiVersion, path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? "GET";
    const url = new URL(`${BASE_URL}/${version}/${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const attempts = method === "GET" || options.idempotent ? 3 : 1;
    const doFetch = this.options.fetch ?? fetch;

    for (let attempt = 1; ; attempt++) {
      const response = await doFetch(url, {
        method,
        headers: {
          authorization: `Bearer ${await this.getToken()}`,
          ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(120_000),
      });
      const text = await response.text();
      if (response.ok) return (text ? JSON.parse(text) : {}) as T;

      if (attempt < attempts && [429, 500, 502, 503, 504].includes(response.status)) {
        await new Promise((resolve) =>
          setTimeout(resolve, (this.options.retryDelayMs ?? 1000) * 2 ** (attempt - 1)),
        );
        continue;
      }
      throw new AdMobError(
        explain(parseError(text), response.status, options.limitedAccess ?? false),
        response.status,
        parseError(text).status,
      );
    }
  }

  /** Resolves to "accounts/pub-...", from the argument, the environment or the signed-in user. */
  async account(accountId?: string): Promise<string> {
    const explicit = accountId ?? this.options.accountId;
    if (explicit) return normalizeAccount(explicit);
    if (!this.defaultAccount) {
      const { account } = await this.request<{ account?: { name: string }[] }>("v1", "accounts");
      const first = account?.[0]?.name;
      if (!first) throw new Error("This Google user has no AdMob account.");
      this.defaultAccount = first;
    }
    return this.defaultAccount;
  }

  /** Reads every page of a collection. */
  async *pages<T>(
    version: ApiVersion,
    path: string,
    key: string,
    options: RequestOptions = {},
  ): AsyncGenerator<T[]> {
    let pageToken: string | undefined;
    do {
      const page = await this.request<Record<string, unknown>>(version, path, {
        ...options,
        query: { pageSize: 10_000, ...options.query, pageToken },
      });
      yield (page[key] as T[] | undefined) ?? [];
      pageToken = (page.nextPageToken as string | undefined) || undefined;
    } while (pageToken);
  }
}

function parseError(text: string): GoogleError {
  try {
    const json = JSON.parse(text) as { error?: GoogleError } | { error?: GoogleError }[];
    return (Array.isArray(json) ? json[0]?.error : json.error) ?? {};
  } catch {
    return { message: text.slice(0, 300) || undefined };
  }
}

export function normalizeAccount(value: string): string {
  const id = value.replace(/^accounts\//, "").replace(/^ca-app-/, "");
  if (!/^pub-\d+$/.test(id)) {
    throw new Error(`Invalid AdMob account "${value}". Expected something like pub-9876543210987654.`);
  }
  return `accounts/${id}`;
}
