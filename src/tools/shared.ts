import { z } from "zod";

export const account = z
  .string()
  .optional()
  .describe("Publisher ID such as pub-9876543210987654. Defaults to the signed-in account.");

export function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

/** Accepts a full ad unit ID, a resource name or the bare number, and returns the number. */
export function adUnitFragment(value: string): string {
  const id = value.split("/").pop() ?? "";
  if (!/^\d+$/.test(id)) throw new Error(`Invalid ad unit ID "${value}".`);
  return id;
}

/** "ca-app-pub-1/2" belongs to one publisher; refuse to use it with another. */
export function assertSameAccount(accountName: string, id: string): void {
  const publisher = /pub-\d+/.exec(id)?.[0];
  if (publisher && accountName !== `accounts/${publisher}`) {
    throw new Error(`${id} does not belong to ${accountName}.`);
  }
}
