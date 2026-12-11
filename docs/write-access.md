# Write access

## 1. Get approval from Google

Google marks these v1beta methods as limited access: creating apps, ad units and ad unit mappings, creating and updating mediation groups, A/B experiments, and reading mediation groups and mappings.

Ask your AdMob account manager to enable them for your publisher ID. If you do not have one, try [AdMob support](https://support.google.com/admob). Google decides, and approval is not guaranteed.

To check, ask Claude to list your mediation groups. A 403 means you are not approved yet.

## 2. Sign in with edit permission

```bash
npx -y github:nicomoscoloni/admob-mcp auth --write
```

This adds the `admob.monetization` scope.

## 3. Turn on the tools

Claude Code:

```bash
claude mcp add admob --env ADMOB_MCP_ENABLE_WRITES=1 -- npx -y github:nicomoscoloni/admob-mcp
```

Claude Desktop: add `"env": { "ADMOB_MCP_ENABLE_WRITES": "1" }` next to `args`.

## How changes are protected

- Without the variable, the edit tools do not exist for the model.
- Every edit tool defaults to a preview. Only `confirm: true` sends the request. The model sets that value, so keep your client's approval prompts on for these tools.
- Updates carry a field mask, so only the fields you name change.
- New mediation groups are created disabled.
- Failed edits are never retried automatically, to avoid duplicates. Check the account before trying again.
- IDs from another publisher are rejected.

## Good to know

- Linking an app to its store listing cannot be undone.
- `ad_unit_ids` in `update_mediation_group` replaces the whole list.
- The API has no methods to delete apps or ad units.
- CPMs are in US dollars, whatever the account currency.
- The API cannot set eCPM floors, frequency caps or banner refresh.
- The edit tools have been tested only against a simulated API. Try them first on something low-risk.
