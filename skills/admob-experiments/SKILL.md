---
name: admob-experiments
description: Design, start, read and finish AdMob mediation A/B tests. Use when the user wants to test a floor, a new ad network, a waterfall order or any mediation change, or asks whether a test result is conclusive.
---

# AdMob mediation A/B tests

Needs an account audit. If there is none, run `admob-audit` first.

## Design

Write this down before starting:

- **Hypothesis**: "Adding X to rewarded on Android raises earnings, because Y".
- **One change** between A and B. With several, the result cannot be attributed.
- **Group**: pick one with enough traffic. AdMob needs at least 10,000 ad requests to decide. Estimate the days from `mediation_report`.
- **Allocation**: the API accepts 1, 10 or 50% for variant B, and it cannot be changed later. Use 50% for a low-risk change and 10% for a risky one.
- **Decision rule**: earnings decide. eCPM and match rate only explain.

A group runs one test at a time, and its setup is locked meanwhile. Use separate ad unit mappings for a source present in both variants, so reports stay clean.

## Start

`create_mediation_ab_experiment` takes the **complete** list of lines for variant B, including the ones that stay the same. Read the current lines with `list_mediation_groups` and copy them, or variant B will miss sources. Show the preview as a table of A against B and wait for approval.

It needs Google's approval and write mode. Bidding floors cannot be set through the API. In both cases give the console steps: Mediation > hover over the group > Set up A/B test.

## Read

- Leave it running for at least two weeks. Tests last 90 days by default.
- AdMob starts showing scaled monthly earnings after 4 days and 10,000 impressions. Those early numbers are not a result.
- The console names a leading variant when the difference is consistent and large enough. The API does not return earnings per variant, so ask the user for the numbers on the test page.
- No leader after several weeks means no proven difference. Keep A, the simpler setup.

## Finish

`stop_mediation_ab_experiment` ends the test and applies the chosen variant to everyone. Confirm the winner with the user first. Record the hypothesis, dates, numbers and decision, then check earnings again two weeks later.

Sources: [set up a test](https://support.google.com/admob/answer/9572326), [read the results](https://support.google.com/admob/answer/9654808), [API guide](https://developers.google.com/admob/api/v1/mediation-ab-experiment).
