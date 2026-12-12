# Tool reference

Money is in currency units, not micros. Rates go from 0 to 1. Dates are inclusive and follow the reporting time zone. Lists return `total_matches` and `has_more`; reports return `matching_row_count` and `truncated`.

## Reports and reading

### `network_report`

Earnings and performance of the AdMob Network: earnings, impressions, RPM, match rate, show rate, CTR. AD_REQUESTS and the rates based on it cannot be combined with AD_TYPE.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `start_date` (required) | string | YYYY-MM-DD, inclusive. |
| `end_date` (required) | string | YYYY-MM-DD, inclusive. |
| `dimensions` | list of: `DATE`, `MONTH`, `WEEK`, `AD_UNIT`, `APP`, `AD_TYPE`, `COUNTRY`, `FORMAT`, `PLATFORM`, `MOBILE_OS_VERSION`, `GMA_SDK_VERSION`, `APP_VERSION_NAME`, `SERVING_RESTRICTION` | How to break rows down. Empty returns one total row. |
| `metrics` (required) | list of: `AD_REQUESTS`, `CLICKS`, `ESTIMATED_EARNINGS`, `IMPRESSIONS`, `IMPRESSION_CTR`, `IMPRESSION_RPM`, `MATCHED_REQUESTS`, `MATCH_RATE`, `SHOW_RATE` |  |
| `filters` | list of objects | Keep rows matching any value. Use IDs, not names: an app ID, an ad unit ID, US. Values are case-sensitive, and a wrong one returns no rows instead of an error. FORMAT is lowercase here: rewarded, interstitial, banner, native, app_open. If unsure, run the report with that dimension and copy its value. |
| `sort` | list of objects | Defaults to oldest first for time reports, otherwise the first metric, highest first. |
| `currency` | string | ISO 4217 code. Defaults to the account currency. |
| `max_rows` | integer | Default: `200`. |

Fields of `filters`: `dimension`, `values`.

Fields of `sort`: `field`, `order`.

### `mediation_report`

Earnings and performance across every mediated ad source, including third-party networks: earnings, observed eCPM, match rate, by ad source, mediation group, app or country.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `start_date` (required) | string | YYYY-MM-DD, inclusive. |
| `end_date` (required) | string | YYYY-MM-DD, inclusive. |
| `dimensions` | list of: `DATE`, `MONTH`, `WEEK`, `AD_SOURCE`, `AD_SOURCE_INSTANCE`, `AD_UNIT`, `APP`, `MEDIATION_GROUP`, `COUNTRY`, `FORMAT`, `PLATFORM`, `MOBILE_OS_VERSION`, `GMA_SDK_VERSION`, `APP_VERSION_NAME`, `SERVING_RESTRICTION` | How to break rows down. Empty returns one total row. |
| `metrics` (required) | list of: `AD_REQUESTS`, `CLICKS`, `ESTIMATED_EARNINGS`, `IMPRESSIONS`, `IMPRESSION_CTR`, `MATCHED_REQUESTS`, `MATCH_RATE`, `OBSERVED_ECPM`, `AD_LOAD_LATENCY` |  |
| `filters` | list of objects | Keep rows matching any value. Use IDs, not names: an app ID, an ad unit ID, US. Values are case-sensitive, and a wrong one returns no rows instead of an error. FORMAT is lowercase here: rewarded, interstitial, banner, native, app_open. If unsure, run the report with that dimension and copy its value. |
| `sort` | list of objects | Defaults to oldest first for time reports, otherwise the first metric, highest first. |
| `currency` | string | ISO 4217 code. Defaults to the account currency. |
| `max_rows` | integer | Default: `200`. |

Fields of `filters`: `dimension`, `values`.

Fields of `sort`: `field`, `order`.

### `campaign_report`

Results of campaigns run from AdMob, such as house and cross-promotion ads: impressions, clicks, installs, cost. Ranges of 30 days at most. Uses v1beta.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `start_date` (required) | string | YYYY-MM-DD, inclusive. |
| `end_date` (required) | string | YYYY-MM-DD, inclusive. |
| `dimensions` | list of: `DATE`, `CAMPAIGN_ID`, `CAMPAIGN_NAME`, `AD_ID`, `AD_NAME`, `PLACEMENT_ID`, `PLACEMENT_NAME`, `PLACEMENT_PLATFORM`, `COUNTRY`, `FORMAT` |  |
| `metrics` (required) | list of: `IMPRESSIONS`, `CLICKS`, `CLICK_THROUGH_RATE`, `INSTALLS`, `ESTIMATED_COST`, `AVERAGE_CPI`, `INTERACTIONS` |  |
| `max_rows` | integer | Default: `200`. |

### `compare_periods`

Compare a period with the previous one, in total or by one dimension, sorted by the biggest change in the first metric. Use it for questions like how CPM did this week or why earnings dropped.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `source` | `network`, `mediation` | network is the AdMob Network. mediation covers every ad source. Default: `network`. |
| `start_date` (required) | string | YYYY-MM-DD, inclusive. |
| `end_date` (required) | string | YYYY-MM-DD, inclusive. |
| `previous_start_date` | string | Defaults to the equally long period right before. |
| `previous_end_date` | string | YYYY-MM-DD, inclusive. |
| `dimension` | `APP`, `AD_UNIT`, `COUNTRY`, `FORMAT`, `PLATFORM`, `AD_SOURCE`, `MEDIATION_GROUP` | AD_SOURCE and MEDIATION_GROUP need source: mediation. |
| `metrics` | list of: `AD_REQUESTS`, `CLICKS`, `ESTIMATED_EARNINGS`, `IMPRESSIONS`, `IMPRESSION_CTR`, `IMPRESSION_RPM`, `MATCHED_REQUESTS`, `MATCH_RATE`, `SHOW_RATE`, `OBSERVED_ECPM`, `AD_LOAD_LATENCY` | Defaults to earnings, eCPM, impressions and match rate. |
| `currency` | string |  |
| `max_rows` | integer | Default: `25`. |

### `list_accounts`

The AdMob publisher account of the signed-in user, with its currency and reporting time zone.

No parameters.

### `get_account`

One publisher account, plus today's date in its reporting time zone. Call it to resolve relative ranges such as this week.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |

### `list_apps`

Apps in the account, with platform, store ID and approval state.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `search` | string | Case-insensitive text to find in the name or ID. |
| `platform` | `ANDROID`, `IOS` |  |
| `approval_state` | `ACTION_REQUIRED`, `IN_REVIEW`, `APPROVED` |  |
| `limit` | integer | Maximum items to return. Default: `50`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

### `list_ad_units`

Ad units in the account, optionally for one app or format.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `search` | string | Case-insensitive text to find in the name or ID. |
| `app_id` | string | App ID such as ca-app-pub-9876543210987654~0123456789. |
| `ad_format` | string | For example BANNER, INTERSTITIAL, REWARDED, NATIVE, APP_OPEN. |
| `limit` | integer | Maximum items to return. Default: `50`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

### `list_ad_sources`

Ad networks available for mediation, with the IDs mediation lines need. Uses v1beta.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `search` | string | Case-insensitive text to find in the name or ID. |
| `limit` | integer | Maximum items to return. Default: `200`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

### `list_adapters`

Adapters of one ad source, with the configuration keys an ad unit mapping must provide. Uses v1beta.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `ad_source_id` (required) | string |  |
| `limit` | integer | Maximum items to return. Default: `50`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

### `list_mediation_groups`

Mediation groups with their targeting and lines. v1beta method that requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `filter` | string | AdMob filter, for example: IN(PLATFORM, "ANDROID") AND CONTAINS_ANY(AD_UNIT_IDS, "ca-app-pub-1/2") |
| `limit` | integer | Maximum items to return. Default: `50`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

### `list_ad_unit_mappings`

Third-party network settings attached to one ad unit. v1beta method that requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `ad_unit_id` (required) | string |  |
| `filter` | string | For example: IN(DISPLAY_NAME, "My mapping") |
| `limit` | integer | Maximum items to return. Default: `50`. |
| `offset` | integer | Matches to skip, to read the next batch. Default: `0`. |

## Connecting

### `connect_admob`

Only on the local server. Starts the sign-in through Wortise's connector and returns the link, which also opens in the browser when there is one. Other tools ask Claude to call it when AdMob is not connected. It takes no parameters; the login finishes in the background and the next tool call uses it. The hosted connector does not have it: Claude's **Connect** button signs in.

## Editing

Only available with [write access](write-access.md).

### `create_app`

Add an app to AdMob. Give app_store_id for a published app or display_name for an unpublished one. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `platform` (required) | `ANDROID`, `IOS` |  |
| `app_store_id` | string | Play package name or numeric App Store ID. Linking is irreversible. |
| `display_name` | string | Name for an app that is not linked to a store. |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

### `create_ad_unit`

Create an ad unit in an app. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `app_id` (required) | string |  |
| `display_name` (required) | string |  |
| `ad_format` (required) | `APP_OPEN`, `BANNER`, `INTERSTITIAL`, `NATIVE`, `REWARDED`, `REWARDED_INTERSTITIAL` |  |
| `ad_types` (required) | list of: `RICH_MEDIA`, `VIDEO` |  |
| `reward` | object | Only for REWARDED. |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

### `create_ad_unit_mappings`

Connect ad units to third-party networks for mediation, up to 100 at once. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `mappings` (required) | list of objects |  |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

Fields of `mappings`: `ad_unit_id`, `adapter_id`, `display_name` (optional), `configuration`.

### `create_mediation_group`

Create a mediation group with its targeting and lines. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `display_name` (required) | string |  |
| `state` | `ENABLED`, `DISABLED` | Enabled groups start serving. Default: `DISABLED`. |
| `platform` (required) | `ANDROID`, `IOS` |  |
| `ad_format` (required) | string | For example BANNER, INTERSTITIAL, REWARDED, NATIVE. |
| `ad_unit_ids` (required) | list |  |
| `targeted_regions` | list |  |
| `excluded_regions` | list |  |
| `idfa_targeting` | `ALL`, `AVAILABLE`, `NOT_AVAILABLE` | iOS only. |
| `lines` (required) | list of objects |  |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

Fields of `lines`: `display_name`, `ad_source_id`, `cpm_mode`, `cpm_usd` (optional), `state` (optional), `ad_unit_mappings` (optional).

### `update_mediation_group`

Change lines of a mediation group (CPM, mode, state, name, mappings), add lines, or replace its ad units. Only the fields you pass change. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `mediation_group_id` (required) | string | Mediation group ID. |
| `update_lines` | list of objects |  |
| `add_lines` | list of objects |  |
| `ad_unit_ids` | list | The complete new list. Ad units left out stop being targeted. |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

Fields of `update_lines`: `id`, `display_name` (optional), `cpm_mode` (optional), `cpm_usd` (optional), `state` (optional), `ad_unit_mappings` (optional).

Fields of `add_lines`: `display_name`, `ad_source_id`, `cpm_mode`, `cpm_usd` (optional), `state` (optional), `ad_unit_mappings` (optional).

### `create_mediation_ab_experiment`

Start an A/B test on a mediation group: variant A keeps the current lines, variant B uses the given ones. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `mediation_group_id` (required) | string | Mediation group ID. |
| `display_name` (required) | string |  |
| `treatment_traffic_percentage` (required) | 1, 10, 50 | Share of users sent to variant B. The API accepts 1, 10 or 50. |
| `treatment_lines` (required) | list of objects |  |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |

Fields of `treatment_lines`: `display_name`, `ad_source_id`, `cpm_mode`, `cpm_usd` (optional), `state` (optional), `ad_unit_mappings` (optional).

### `stop_mediation_ab_experiment`

End the running experiment of a mediation group and keep the chosen variant. Requires Google's approval.

| Parameter | Value | Notes |
|---|---|---|
| `account` | string | Publisher ID such as pub-9876543210987654. Defaults to the signed-in account. |
| `mediation_group_id` (required) | string | Mediation group ID. |
| `winner` (required) | `A`, `B` | A is the original setup, B is the treatment. |
| `confirm` | boolean | Leave false to preview the request. Set true only after the user approves the preview. Default: `false`. |
