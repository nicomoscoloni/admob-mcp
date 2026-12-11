---
name: admob-ecpm-diagnosis
description: Explain why AdMob eCPM, CPM, RPM or earnings went up or down. Use for questions like "how was my CPM this week?", "why did my revenue drop?", "what happened yesterday?" or any sudden change in impressions, match rate or fill.
---

# Diagnose an eCPM or earnings change

## 1. Measure it

Get today's date from `get_account`, then call `compare_periods` on complete days. For "this week", compare the week so far, without today, with the same weekdays of the previous week. If the question was only how CPM did, answer now in one or two sentences with the number, the change and the period, and offer to dig deeper.

In this toolkit, CPM means `IMPRESSION_RPM` in network reports and `OBSERVED_ECPM` in mediation reports.

## 2. Find the broken link

Earnings = ad requests x match rate x show rate x eCPM / 1000. See which factor moved:

| What moved | Where to look |
|---|---|
| Ad requests | Users, app release, crashes, a removed placement. Usually not an ad problem |
| Match rate | Floors, a paused source, limited serving, an app in review |
| Show rate | App release, loading logic, changed placement |
| eCPM | Country mix, ad source mix, season, floors |

## 3. Locate it

Run `compare_periods` by `APP`, then `COUNTRY`, `FORMAT`, `PLATFORM` and, with `source: mediation`, `AD_SOURCE`. Stop when one or two rows explain most of the change. Use `network_report` by `DATE` to find the day it started, and by `APP_VERSION_NAME` if that matches a release.

## 4. Separate mix from price

eCPM can fall while every country pays the same, only because more impressions come from cheaper countries. For each segment:

- mix effect = (new impression share - old share) x old eCPM
- price effect = new share x (new eCPM - old eCPM)

Add each column. If mix dominates, the ad setup is fine and the cause is in user acquisition or a placement change.

## 5. Check the calendar

Advertisers spend more toward the end of a quarter and most of all in the fourth, then cut in January. Compare with the same weeks last year before blaming a setting.

## 6. Answer

Lead with the cause in one sentence. Then the numbers that prove it, the share of the change it explains, what stays unexplained, and one next step. If the data fits several causes, say which check would settle it. Correlation with a release or a floor change is a lead, not proof.
