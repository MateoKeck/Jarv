# Health on your iPhone, Watch and Mac

## Start without Xcode

1. On the iPhone, open **Health**, tap your profile and choose **Export All Health Data**.
2. AirDrop the original ZIP to your own Mac. The file can contain sensitive data, including routes. Keep it out of shared folders, Git and chat.
3. Open **Health → Connect → Choose ZIP on this Mac** in the local Jarv app. The first read can take several minutes for a large archive.
4. Review the date range, supported fields and overlap count. **Import** fills gaps. Tick **Replace** if you want new totals to overwrite overlapping fields. Jarv leaves the ZIP where you saved it. Remove your copy when you no longer need it.

The Mac streams the single `export.xml` from the ZIP using the Python bundled with the Apple Command Line Tools. It does not extract routes, upload a file, or keep raw samples. It uses up to the last 90 days. The limits are 2 GiB for the ZIP and 6 GiB for the XML.

## Use the iPhone companion

1. Open `companions/JarvHealth/JarvHealth.xcodeproj` in Xcode on your Mac.
2. Connect an iPhone running iOS 17 or later. Select the JarvHealth target, then **Signing & Capabilities**. Keep automatic signing enabled, choose your own team and check the HealthKit capability. If the identifier is already in use, choose a unique one for your team.
3. Choose the connected phone as the run destination. Select **Run** and follow the device and signing prompts. This route needs a provisioning profile with HealthKit access. Use the ZIP path if your team cannot sign the app.
4. Open **Jarv Health → Connect Apple Health**. Choose fields and grant read access. Open the app or pull down to refresh. Tap a measurement and drag along the chart to inspect individual days.
5. Tap **Share summary**, choose the measurements to include, and select **Choose where to share → AirDrop**. Send the JSON to your own Mac.
6. In Jarv open **Health → Connect → Import summary**. Review and confirm. The phone reads current data when refreshed. The Mac gets a snapshot each time you import.

The companion displays the latest 30 days and also works without a Mac after installation. It requests no Health write permissions. Use **Stop reading Health** to stop queries and clear the app view. In Apple Health you can revoke system permissions. Previously shared files and Mac records remain until you remove them separately.

## Wearables and missing data

Apple Watch and other apps appear when they write supported measurements to Apple Health. Confirm the metric exists in Health and check read access there. Missing permission and missing measurements can look the same. A dash means no reading. Example values are never included in reports about you.

On the Mac, **Show Daybook brief** reads a separate fitness brief from a locally connected Daybook. If you already configured WHOOP there, its score may appear in that brief. It does not become a chart entry. Jarv has no direct wearable sign-in or background phone-to-Mac sync.

| Field | Unit | Source or calculation |
| --- | --- | --- |
| `steps` | count | Daily step count |
| `energy` | kcal | Active energy |
| `minutes` | min | Apple exercise time |
| `distance` | km | Walking and running distance |
| `sleep` | hours | Union of asleep intervals, grouped by wake date |
| `rhr` | bpm | Daily mean resting heart rate |
| `hrv` | ms | Daily mean HRV using SDNN |
| `workouts` | count | Distinct workout time intervals by start day |

The iPhone uses daily HealthKit statistics. The ZIP uses dates recorded in the export. For cumulative totals it takes the largest sum from one source name each day. Activity summaries take priority for active energy and exercise time. This approximation can undercount a day split between devices or differ from Health’s source ordering. Prefer the companion when both sources are available.

Sleep excludes awake and in-bed time. Overlapping asleep intervals count once. Stages up to 90 minutes apart share a wake date. The gap adds no sleep. Travel and timezone changes can shift dates. These charts track recorded activity and do not provide medical assessments.

## Summary format

Each record has a local calendar date and one or more numeric fields from the table. The object below is synthetic. No name, account, device identifier or sample location is needed.

```json
{
  "schema": "jarv.health.v1",
  "days": [
    { "date": "2026-12-01", "steps": 7120, "minutes": 35, "sleep": 7.4 }
  ]
}
```

Use **Health → Records** to inspect sources. Use **Manage records** to delete the selected day or all readings. **Data and backup** saves a different file type for restoring the full record history. Both files contain readable personal data.
