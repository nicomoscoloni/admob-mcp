---
name: admob-pricing
description: Set AdMob price rules - eCPM floors by country, Google optimized floors, bidding floors and manual CPMs in the waterfall. Use when the user asks about eCPM floors, floor prices, price rules, waterfall tiers, low CPM or what minimum CPM to set.
---

# AdMob price rules

Needs an account audit. If there is none, run `admob-audit` first.

## Know which price does what

| Setting | Applies to | Where |
|---|---|---|
| Ad unit eCPM floor | AdMob Network and bidding sources. Not third-party waterfall sources | Console only |
| Country floor | Overrides the ad unit floor in that country | Console only |
| Bidding floor on a mediation group | Every bidder in the group. Overrides the ad unit floor for bidding traffic | Console only |
| Manual CPM of a waterfall line | The order in which that source is called. It is not a floor by itself | `update_mediation_group`, with Google's approval |

Floors are best effort: for CPC ads AdMob predicts the eCPM, so some impressions land below the floor.

## Choose a strategy

1. **Start from Google optimized floors.** They are the default and adjust by country, traffic and history. "All prices" favours fill, "Medium" balances and "High" favours price. Medium and High are in beta.
2. **Use a manual floor when there is a reason**: a backup source that really pays more than the discarded impressions, a premium country worth protecting, or a test that proved it.
3. **Do not add a manual floor to fix low fill.** A floor can only lower the match rate.

## Set a manual floor from data

1. Pull 30 complete days of `mediation_report` by `COUNTRY` for the ad unit: `OBSERVED_ECPM`, `IMPRESSIONS`, `MATCH_RATE`, `ESTIMATED_EARNINGS`.
2. Group countries into three or four tiers by their own eCPM, not by a generic tier list. Leave countries with little volume on Google optimized.
3. Start conservative. As a rule of thumb, begin at 50 to 70% of the tier's observed average. An average hides a wide spread of prices, so a floor at the average already rejects many good impressions.
4. Work out the break-even before changing anything:

   `impressions you can afford to lose = 1 - (old eCPM / expected new eCPM)`

   Going from $2.00 to $2.50 only pays if fewer than 20% of impressions are lost.
5. Change one tier or one ad unit, then wait. AdMob may need a week or more to apply a new floor accurately, so leave the first week out.
6. Compare earnings per thousand ad requests before and after, using `compare_periods`. Keep the floor only if that rose.

Move in steps of 10 to 20%, and undo a step that lowers earnings.

## Price the waterfall

- Prefer bidding where a source supports it: every bidder competes at once and there is nothing to order by hand.
- For waterfall sources that support optimization, turn it on in the console. AdMob then updates the eCPM by country.
- For the rest, set the manual CPM to what the source actually paid in the last 30 days, according to its own dashboard. An inflated CPM puts a weak source first and adds latency.
- Review manual CPMs monthly and after seasonal changes. Prices usually peak in the fourth quarter and fall in January.
- Keep the waterfall short. Every extra call before a fill adds delay and lowers show rate.

CPMs in the API are in US dollars only.

## Deliver

A table with the ad unit or group, country tier, current setting, proposed price, the data behind it, the break-even loss and the review date. Then the console steps: Apps > the app > Ad units > the ad unit > Advanced settings > eCPM floor.

Sources: [eCPM floors](https://support.google.com/admob/answer/3418058), [bidding floors](https://support.google.com/admob/answer/15260210), [optimization](https://support.google.com/admob/answer/7374110).
