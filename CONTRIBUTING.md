# Contributing

```bash
git clone https://github.com/nicomoscoloni/admob-mcp.git
cd admob-mcp
npm install
npm test
```

Run your copy in Claude Code with `claude mcp add admob-dev -- node /path/to/admob-mcp/dist/cli.js`. Run `npm run build` after each change.

- Tests use a simulated API. Do not add tests that need a real account.
- Never commit credentials, publisher IDs or real revenue data. Use IDs such as `ca-app-pub-9876543210987654`.
- Keep edit tools behind `ADMOB_MCP_ENABLE_WRITES`, with a preview by default.
- In skills, link Google's documentation for rules and label everything else as a rule of thumb.

## Code map

| File | Role |
|---|---|
| `src/auth.ts` | Google sign-in and tokens |
| `src/admob.ts` | HTTP client, paging, retries and error messages |
| `src/reports.ts` | Report requests, flat rows and comparisons |
| `src/mediation.ts` | Mediation lines and field masks |
| `src/tools/` | Tool definitions |
| `skills/` | Claude skills |

## Maintainers: ship the ADBoard client

`npm run set-adboard-client -- /path/to/client_secret.json` writes `adboard-oauth-client.json`. Committing that file publishes the client ID and secret. Before that, use an OAuth client made only for this project, confirm the consent screen is in production and verified for the AdMob scopes, and review the shared API quota. Then update the README and `docs/authentication.md`.
