# Examples

Ask in your own words, in any language. The figures below are made up to show the shape of an answer.

## Quick questions

**"Hey, how was my CPM this week?"**

Claude calls `get_account` for today's date, then `compare_periods`:

```json
{
  "start_date": "2026-03-09",
  "end_date": "2026-03-12",
  "previous_start_date": "2026-03-02",
  "previous_end_date": "2026-03-05",
  "metrics": ["IMPRESSION_RPM", "ESTIMATED_EARNINGS", "IMPRESSIONS"]
}
```

It leaves today out because the day is not over, and compares the same weekdays. The tool returns:

```json
{
  "currency": "USD",
  "rows": [{
    "IMPRESSION_RPM": { "current": 2.41, "previous": 2.23, "change": 0.18, "change_pct": 8.07 }
  }]
}
```

> Your eCPM is $2.41 from Monday to Thursday, up 8% on the same days last week.

In reports, CPM is `IMPRESSION_RPM` for the AdMob Network and `OBSERVED_ECPM` for mediation.

**"How much did I earn yesterday, and is that normal?"** uses `network_report` by `DATE` for the last two weeks.

**"Which five apps earned the most this month?"** uses `network_report` by `APP` with `max_rows: 5`.

**"What is my rewarded eCPM in Mexico, Brazil and the US?"** uses `mediation_report` by `COUNTRY`, filtered by `FORMAT` and country.

## Find out why

- *"Why did my revenue drop on Tuesday?"*
- *"My eCPM fell 15%. Is it price, or did my traffic mix change?"*
- *"Did the last app version hurt my show rate?"*

## Improve

- *"Audit my AdMob account and tell me the three things to fix first."*
- *"Suggest eCPM floors by country for my interstitials, and show the math."*
- *"One network takes almost everything. Which ones should I add?"*
- *"Design an A/B test for adding a bidder to my rewarded group."*

## Edit, with Google's approval

- *"Create a rewarded ad unit called Extra life in my Android game."*
- *"Pause the second line of my banner mediation group."*

Claude shows the exact request first and waits for your approval.

## Recurring reports

> Every Monday, send me last week's earnings, eCPM and match rate against the week before, and the three apps that changed most.

Scheduling depends on your client, not on this server.
