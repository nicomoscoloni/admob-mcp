<h1 align="center">AdMob MCP: Google AdMob reports and monetization skills for Claude</h1>

<p align="center">Ask Claude how your apps are earning, get your AdMob account audited, and manage ad units and mediation from a chat.</p>

<p align="center">
  <a href="#ask-it-anything">Examples</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#tools">Tools</a> ·
  <a href="#edit-your-account">Editing</a> ·
  <a href="#faq">FAQ</a>
</p>

<p align="center">
  <a href="https://github.com/nicomoscoloni/admob-mcp/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/nicomoscoloni/admob-mcp/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-16a34a"></a>
  <a href="https://modelcontextprotocol.io"><img alt="Model Context Protocol" src="https://img.shields.io/badge/MCP-server-6b7280"></a>
</p>

An open source [Model Context Protocol](https://modelcontextprotocol.io) server for the [Google AdMob API](https://developers.google.com/admob/api), plus six Claude skills that turn it into a monetization analyst. It runs on your computer and talks directly to Google.

## Ask it anything

> **You:** Hey, how was my CPM this week?

Claude checks today's date in your account's time zone, compares this week with the last one and replies with something like this (made-up numbers):

> Your eCPM is **$2.41** from Monday to Thursday, **up 8%** on the same days last week ($2.23). Earnings grew 5%, less than eCPM, because impressions fell 3%. Most of the rise comes from rewarded ads in the United States. Want me to break it down by app?

More to try:

| You want to know | Ask |
|---|---|
| How things are going | *"How much did I earn yesterday, and is that normal?"* |
| Your best apps | *"Which five apps earned the most this month?"* |
| Why something changed | *"Why did my revenue drop on Tuesday?"* |
| Countries | *"What is my rewarded eCPM in Mexico, Brazil and the US?"* |
| Ad networks | *"Which ad source has the best eCPM, and which one wins the most impressions?"* |
| Where to start | *"Audit my AdMob account and tell me the three things to fix first."* |
| Prices | *"Suggest eCPM floors by country for my interstitials."* |
| New networks | *"Which networks should I add for my Android game in Southeast Asia?"* |

See [more examples](docs/examples.md), with the tools behind each answer.

## Quick start

You need [Node.js 22 or later](https://nodejs.org) and a Google user with access to the AdMob account.

**1. Sign in to AdMob**

With your own Google OAuth client, which is free and takes [about 10 minutes to create](docs/authentication.md#use-your-own-oauth-client):

```bash
npx -y github:nicomoscoloni/admob-mcp auth --client /path/to/client_secret.json
```

Open the URL it prints and approve access. It asks only for read and report permissions.

> **Coming soon: sign in with ADBoard.** `auth --adboard` will let you skip creating an OAuth client by using the one from [ADBoard](https://apps.apple.com/us/app/adboard-adsense-admob-app/id1536323593). The command is in place, but this version does not ship ADBoard's client yet. [Details](docs/authentication.md#sign-in-with-adboard).

**2. Add it to Claude**

Claude Code, with the server and the skills together:

```bash
claude plugin marketplace add nicomoscoloni/admob-mcp
claude plugin install admob-mcp@admob-mcp
```

Claude Code, with the server only:

```bash
claude mcp add admob -- npx -y github:nicomoscoloni/admob-mcp
```

Claude Desktop: open Settings > Developer > Edit Config, add this and restart the app.

```json
{
  "mcpServers": {
    "admob": {
      "command": "npx",
      "args": ["-y", "github:nicomoscoloni/admob-mcp"]
    }
  }
}
```

Any other MCP client that starts local servers can use the same command.

**3. Ask** *"How was my CPM this week?"*

## Skills

The plugin teaches Claude how to work on monetization. It audits your account before it recommends anything.

| Skill | What it does |
|---|---|
| `admob-monetization` | The expert. Starts with an audit, then picks the right skill and ends with a short plan |
| `admob-audit` | Reviews apps, formats, countries, ad sources, match and show rate, and ranks findings by money |
| `admob-ecpm-diagnosis` | Explains why eCPM or earnings moved, and separates price changes from traffic mix |
| `admob-pricing` | Price rules: eCPM floors by country, bidding floors and waterfall CPMs, with break-even math |
| `admob-networks` | Picks new ad networks from your data and walks through mapping and mediation |
| `admob-experiments` | Designs and reads mediation A/B tests |

They follow Google's published AdMob guidance and label rules of thumb as such. Not using Claude Code? Copy the folders in [`skills`](skills) to any agent that supports `SKILL.md`.

## Tools

| Tool | API | What it does |
|---|---|---|
| `network_report` | v1 | AdMob Network earnings, RPM, impressions, match and show rate |
| `mediation_report` | v1 | Earnings and observed eCPM across every ad source |
| `compare_periods` | v1 | Two periods side by side, in total or by app, country, format and more |
| `campaign_report` | v1beta | Results of campaigns run from AdMob |
| `list_accounts`, `get_account` | v1 | Publisher account, currency and time zone |
| `list_apps`, `list_ad_units` | v1 | Inventory, with search and filters |
| `list_ad_sources`, `list_adapters` | v1beta | Networks available for mediation and the settings they need |
| `list_mediation_groups`, `list_ad_unit_mappings` | v1beta, approval | Current mediation setup |
| `create_app`, `create_ad_unit` | v1beta, approval | New inventory |
| `create_ad_unit_mappings` | v1beta, approval | Connect ad units to networks, up to 100 at once |
| `create_mediation_group`, `update_mediation_group` | v1beta, approval | Mediation lines, prices and targeting |
| `create_mediation_ab_experiment`, `stop_mediation_ab_experiment` | v1beta, approval | Mediation A/B tests |

It also has three prompts: `weekly_review`, `explain_ecpm_change` and `mediation_audit`. [Full reference](docs/tools.md).

## Edit your account

Edit tools are off by default and need two things:

1. **Google's approval.** Methods marked "approval" are limited access in v1beta. Ask your AdMob account manager to enable them for your publisher ID. Without it, Google answers `403 PERMISSION_DENIED`. Reports do not need it.
2. **Your permission.** Sign in again with `auth --write` and set `ADMOB_MCP_ENABLE_WRITES=1`.

Each edit tool first returns a preview and changes nothing until it is called again with `confirm: true`. [Setup guide](docs/write-access.md).

## Privacy and security

- Your login is stored in `~/.config/admob-mcp`, readable only by your user.
- Data goes from Google to your computer and then to the AI client you use. There is no server in between and no telemetry.
- The default login cannot change your account.

[Report a vulnerability](SECURITY.md) in private.

## FAQ

<details>
<summary>Is this an official Google product?</summary>

No. It is an independent project that uses the public AdMob API. AdMob is a trademark of Google LLC.
</details>

<details>
<summary>Is it free?</summary>

Yes, under the MIT license. The AdMob API has no charge, only <a href="https://developers.google.com/admob/api/quotas">quotas</a>.
</details>

<details>
<summary>Can it change my eCPM floors?</summary>

No. The AdMob API has no method for floors. The <code>admob-pricing</code> skill works out the values from your data and gives you the steps for the console. With Google's approval, it can change the manual CPM of waterfall lines.
</details>

<details>
<summary>Why do the numbers differ from the AdMob console?</summary>

Check the dates, the time zone and the report type. Network reports cover only the AdMob Network, while mediation reports cover every source. Earnings are estimates until Google finalizes them.
</details>

<details>
<summary>Does it work with ChatGPT, Cursor or other clients?</summary>

It works with any MCP client that can start a local server over stdio. It is developed for Claude.
</details>

<details>
<summary>Has it been tested on a real account?</summary>

Reports and the open read tools have been run against a live AdMob account. The edit tools are tested against a simulated API built from Google's reference, not on a live account with write approval. If you have access, <a href="https://github.com/nicomoscoloni/admob-mcp/issues">tell us how it goes</a>.
</details>

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Made by [Wortise](https://wortise.com), the team behind [AdsGPT](https://adsgpt.dev), which connects Claude to your ad campaigns.
