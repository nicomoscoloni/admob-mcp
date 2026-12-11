// Maintainers only. Copies ADBoard's "Desktop app" OAuth client into the package, so users can
// run "admob-mcp auth --adboard" without creating a client. The result is public once committed.
import { readFileSync, writeFileSync } from "node:fs";

const source = process.argv[2];
if (!source) {
  console.error("Usage: npm run set-adboard-client -- /path/to/client_secret.json");
  process.exit(1);
}
const { installed } = JSON.parse(readFileSync(source, "utf8"));
if (!installed?.client_id || !installed.client_secret) {
  console.error('Expected a "Desktop app" OAuth client file.');
  process.exit(1);
}
const { client_id, client_secret } = installed;
const target = new URL("../adboard-oauth-client.json", import.meta.url);
writeFileSync(target, `${JSON.stringify({ installed: { client_id, client_secret } }, null, 2)}\n`);
console.log("Wrote adboard-oauth-client.json. Review it, then commit it to publish the client.");
