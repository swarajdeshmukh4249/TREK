# MongoDB Design

PostgreSQL stores facts that must stay consistent (who booked what, who is
assigned to which incident). MongoDB stores data that is **high volume**,
**append-only**, **geospatial** or **shaped differently from document to
document**.

| Collection | Type | Why MongoDB | Key indexes |
|---|---|---|---|
| `location_pings` | Time-series (`ts`, `meta`) | A ping every few seconds per trekker; queried by time and location | `{meta.booking_id, ts}`, `2dsphere(loc)`, auto-expire 30 days |
| `vitals` | Time-series | Wearable readings, same access pattern as pings | `{meta.booking_id, ts}`, expire 30 days |
| `risk_history` | Time-series | Every risk-engine evaluation, for trend charts | `{meta.booking_id, ts}`, expire 90 days |
| `trail_reports` | `$jsonSchema`-validated | `details` differs per report (snow depth vs. water level vs. landslide size) | `{trek_id, created_at}`, text index, `2dsphere(location)` |
| `incident_timeline` | Validated, append-only | Event log with a different payload per event type | `{incident_id, ts}` |
| `rescue_team_locations` | Validated | Live team positions for nearest-team search | unique `team_id`, `2dsphere(location)` |
| `weather_zones` | Validated | Polygons for `$geoWithin` against live pings | unique `zone_id`, `2dsphere(area)` |
| `weather_snapshots` | Plain | Raw weather API JSON | TTL index: deleted after 7 days |

## Linking the two databases

Documents carry the PostgreSQL keys (`booking_id`, `trekker_id`, `batch_id`,
`trek_id`, `incident_id`, `team_id`, `zone_id`). PostgreSQL is the source of
truth for those entities; MongoDB never invents them.

## Example documents

```js
// location_pings
{ ts: ISODate("2026-12-01T10:15:00Z"),
  meta: { booking_id: 1201, trekker_id: 15, batch_id: 41, trek_id: 5 },
  loc: { type: "Point", coordinates: [78.1747, 31.0228] },   // [lng, lat]
  altitude_m: 3790, accuracy_m: 8, battery: 71 }

// trail_reports
{ trek_id: 5, checkpoint_id: 23, condition: "hazardous",
  author: { user_id: 3, name: "Rohan Patil", role: "guide" },
  title: "Fresh snow above base camp", body: "...", tags: ["snow", "microspikes"],
  details: { snow_depth_cm: 35, recommended_gear: ["microspikes", "gaiters"] },
  location: { type: "Point", coordinates: [78.1795, 31.0365] },
  upvotes: 12, created_at: ISODate("2026-11-20T08:00:00Z") }
```

## Showcase queries

```js
// Nearest available rescue teams to a trekker
db.rescue_team_locations.aggregate([
  { $geoNear: { near: { type: "Point", coordinates: [73.7097, 19.6011] },
                distanceField: "meters", spherical: true, query: { status: "available" } } },
  { $limit: 3 }
])

// Pings inside an active weather zone
const zone = db.weather_zones.findOne({ valid_to: { $gt: new Date() } })
db.location_pings.find({ loc: { $geoWithin: { $geometry: zone.area } } })

// Average SpO2 per 1,000 m altitude band
db.vitals.aggregate([
  { $bucket: { groupBy: "$altitude_m", boundaries: [0, 1000, 2000, 3000, 4000, 5000],
               output: { avg_spo2: { $avg: "$spo2" }, readings: { $sum: 1 } } } }
])

// Full-text search over trail reports
db.trail_reports.find({ $text: { $search: "snow microspikes" } })
```
