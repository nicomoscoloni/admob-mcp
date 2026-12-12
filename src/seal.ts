import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Authenticated encryption (AES-256-GCM) for the hosted connector's tokens and OAuth state. The
 * hosted server keeps no database: what it must remember travels inside sealed strings that only
 * it can open, and that expire on their own.
 */
export class Sealer {
  private readonly key: Buffer;

  constructor(secret: string) {
    if (secret.length < 32) throw new Error("ADMOB_MCP_SECRET must have at least 32 characters.");
    this.key = createHash("sha256").update(secret).digest();
  }

  /** Seals a value of one kind; `ttlSeconds` makes it expire. */
  seal(kind: string, value: object, ttlSeconds?: number): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const body = JSON.stringify({ k: kind, v: value, e: ttlSeconds ? Math.floor(Date.now() / 1000) + ttlSeconds : 0 });
    const data = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
  }

  /** Opens a sealed value of that kind; `undefined` when forged, of another kind or expired. */
  open<T>(kind: string, sealed: string): { value: T; expiresAt?: number } | undefined {
    try {
      const raw = Buffer.from(sealed, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", this.key, raw.subarray(0, 12));
      decipher.setAuthTag(raw.subarray(12, 28));
      const body = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as {
        k: string;
        v: T;
        e: number;
      };
      if (body.k !== kind) return undefined;
      if (body.e && body.e * 1000 < Date.now()) return undefined;
      return { value: body.v, expiresAt: body.e || undefined };
    } catch {
      return undefined;
    }
  }
}

/** A short, stable fingerprint, so sealed values can name a client without carrying its ID. */
export function fingerprint(value: string): string {
  return createHash("sha256").update(value).digest("base64url").slice(0, 22);
}
