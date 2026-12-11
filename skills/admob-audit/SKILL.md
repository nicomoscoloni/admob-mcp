---
name: admob-audit
description: Audit an AdMob account end to end with live data. Use when the user says "audit my AdMob", "review my account", "what is wrong with my monetization", or before any recommendation on pricing, networks or formats. Covers app status, earnings concentration, formats, countries, match and show rate, mediation and data gaps.
---

# AdMob account audit

Read-only. Change nothing during an audit.

## 1. Set the frame

Call `get_account` for the currency, the reporting time zone and today's date. Use the last 30 complete days, and the 30 before for trends. If the user only cares about one app, filter every report by its `APP` ID.

## 2. Collect

Run these. Keep `max_rows` modest and check `truncated` before quoting a total.

| Question | Call |
|---|---|
| How is the account trending? | `compare_periods` with no dimension, for `network` and for `mediation` |
| Which apps matter? | `compare_periods` by `APP` |
| Which formats earn? | `mediation_report` by `FORMAT`: earnings, eCPM, requests, match rate, impressions |
| Which countries earn? | `mediation_report` by `COUNTRY`, same metrics |
| Who buys the inventory? | `mediation_report` by `AD_SOURCE`, same metrics |
| Which ad units underperform? | `network_report` by `AD_UNIT` and `FORMAT`: requests, match rate, show rate, RPM |
| Is an old SDK or app version holding back revenue? | `network_report` by `GMA_SDK_VERSION`, then `APP_VERSION_NAME` |
| Is serving restricted? | `network_report` by `SERVING_RESTRICTION` |
| Are apps ready to serve? | `list_apps` with `approval_state: ACTION_REQUIRED`, then `IN_REVIEW` |
| How is mediation set up? | `list_mediation_groups`. A 403 means Google has not approved the account: note the gap and ask for a screenshot of the Mediation page |

Accounts can hold thousands of apps. Start from the apps that make up 80% of earnings and ignore the long tail unless asked.

## 3. Judge

Compare the account with itself: an app against its siblings, a country against its neighbours, this month against the last. Public benchmarks vary too much by genre and country to grade an account, so do not quote any.

The thresholds below are rules of thumb to decide where to look, not Google limits.

| Signal | Look closer when | Usual causes |
|---|---|---|
| Match rate | Well below the same format in similar countries | Floor too high, few ad sources, limited serving |
| Show rate | Under about 50% on full-screen formats | Ads preloaded and never shown, expired ads, no natural moment to show |
| Concentration | One ad source above about 80% of earnings | Too little competition for each impression |
| Price spread | High and low value countries share one manual floor | Floor wrong for both |
| Formats | All earnings from banners | No rewarded, interstitial or app open placements |
| CTR | One ad unit far above others of its format | Possible accidental clicks: an invalid traffic risk, treat as urgent |
| SDK | Meaningful traffic on old versions | Missing bidding, formats or adapters |

Multiply before ranking: a 30% problem on 1% of earnings matters less than a 5% problem on half of them.

## 4. Ask for what the API cannot show

Request only what changes the conclusion: floor settings of the top ad units, app-ads.txt status, policy center issues, the consent message for EEA and UK users, frequency caps, and retention.

## 5. Report

1. **Verdict**: two sentences on the state of the account.
2. **Key numbers**: period, earnings, eCPM, impressions, match rate, each with its change.
3. **Findings**: up to seven, most money first. Each has the evidence, the likely cause, your confidence and the action.
4. **What works**: so nobody breaks it.
5. **Not checked**: every gap from steps 2 and 4.
6. **Next step**: one action, and the skill that covers it.

Offer to save the report as `admob-audit.md`. It contains revenue data, so remind the user not to commit it to a public repository.
