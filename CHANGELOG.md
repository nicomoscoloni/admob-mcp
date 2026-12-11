# Changelog

## Unreleased

- Connect AdMob through Wortise's connector (`dashboard.wortise.com/connector`) with no OAuth client of your own. It is now the default for `auth`.
- `connect_admob` tool: Claude starts the sign-in and gives you the link.
- Hosted connector: `admob-mcp serve` runs AdMob MCP over Streamable HTTP with OAuth for Claude's custom connectors, signing in through the same page. Stateless, with a Dockerfile.

## 0.1.0

- Network, mediation and campaign reports, and period comparison.
- Tools to read accounts, apps, ad units, ad sources, adapters, mediation groups and mappings.
- Opt-in v1beta edit tools with previews.
- Sign-in with your own OAuth client, and support for ADBoard's client, which is not shipped yet.
- Six Claude skills and a Claude Code plugin.
