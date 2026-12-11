---
name: admob-networks
description: Choose and add ad networks to AdMob mediation through bidding or waterfall. Use when the user asks which networks to add, wants more demand or competition, mentions Meta, AppLovin, Unity, Liftoff, Mintegral, Pangle, Moloco, InMobi or another ad source, or needs to create ad unit mappings and mediation groups.
---

# Add ad networks to AdMob mediation

Needs an account audit. If there is none, run `admob-audit` first.

## Decide whether to add one

Add a source when it brings demand the account lacks in the countries and formats that earn. Each SDK adds app size, maintenance, privacy disclosures and another payment threshold. A small app often gains more from a better placement than from a fifth network.

## Choose candidates

1. Find the gap: `mediation_report` by `COUNTRY`, then `FORMAT`, then `AD_SOURCE`. Look for valuable countries with a low match rate, or where one source wins nearly everything.
2. Check what AdMob supports today with `list_ad_sources`, then `list_adapters` for platforms, formats and required settings. Trust these over memory, because support changes.
3. Pick two or three at most, in this order:
   - **Bidding sources that need no extra SDK.** Least work: accept the partnership in AdMob and publish the app-ads.txt lines.
   - **Bidding sources with an SDK** whose demand fits the app's countries and formats.
   - **Waterfall sources** that support optimization.
   - **Custom events** last. They support neither bidding nor optimization.

Some starting points to check, not a ranking: Meta Audience Network takes part through bidding only. AppLovin, Unity Ads, Liftoff Monetize, Mintegral, Pangle and Moloco are common in games. maio and i-mobile focus on Japan. Confirm format, country and bidding support on Google's current page before recommending any of them.

Bidding sources do not serve child-directed apps or requests. Ask about the app's audience first.

## Set it up

1. **Account**: the user signs up with the network and gets approved. Never do this for them.
2. **Partnership**: for bidding, they accept it in AdMob under Mediation > Ad sources.
3. **App**: add the adapter and SDK from the official page for [Android](https://developers.google.com/admob/android/choose-networks) or [iOS](https://developers.google.com/admob/ios/choose-networks). Turn off banner refresh in the network's dashboard, or ads refresh twice.
4. **Compliance**: add the network's app-ads.txt lines, include it in the consent message's ad partners, and update the store privacy forms.
5. **Mapping**: `create_ad_unit_mappings` with the adapter ID and the configuration keys from `list_adapters`.
6. **Mediation**: add it with `update_mediation_group` and `add_lines`. `LIVE` is for bidding, `MANUAL` is for waterfall and needs a CPM. Create new groups `DISABLED`, check them, then enable.
7. **Verify**: test with the ad inspector and test devices, never by clicking live ads.

Steps 5 and 6 need Google's approval and write mode. Without them, give the same values as steps for the console: Mediation > the group > Add ad source.

Mediation groups are separate by platform and format, so list every group that needs the source.

## Measure

Wait for at least two weeks of data, or prove it with `admob-experiments`. Compare total earnings of the group, not the earnings of the new source: a network that only takes impressions from others at the same price adds nothing. Remove sources that stay near zero after a month.
