// =====================================================================
// TrailGuard | MongoDB 02: indexes
// Run after 01_collections.js:
//   mongosh trailguard database/mongo/02_indexes.js
//
// Each index exists for a specific query in 03_queries.js / the backend.
// =====================================================================
(() => {
  const dbName = (typeof TG_DB !== 'undefined') ? TG_DB : 'trailguard';
  const tg = db.getSiblingDB(dbName);
  const DAY = 24 * 3600;

  // --- location_pings ------------------------------------------------
  // "latest pings of one trekker": incident page track, risk engine
  tg.location_pings.createIndex({ 'meta.booking_id': 1, ts: -1 });
  // geo queries on positions ($geoWithin storm zones)
  tg.location_pings.createIndex({ loc: '2dsphere' });

  // --- vitals / risk_history ------------------------------------------
  // "SpO2 and heart-rate history of one trekker": incident page chart
  tg.vitals.createIndex({ 'meta.booking_id': 1, ts: -1 });
  // "risk score history of one trekker"
  tg.risk_history.createIndex({ 'meta.booking_id': 1, ts: -1 });

  // --- trail_reports ----------------------------------------------------
  // "latest reports for this trek": trek detail page
  tg.trail_reports.createIndex({ trek_id: 1, created_at: -1 });
  // full-text search; a word in the title counts 5x, a tag 3x, the body 1x
  tg.trail_reports.createIndex(
    { title: 'text', body: 'text', tags: 'text' },
    { weights: { title: 5, tags: 3, body: 1 }, name: 'report_text' });
  // reports near a point; sparse because not every report has a location
  tg.trail_reports.createIndex({ location: '2dsphere' }, { sparse: true });

  // --- incident_timeline -----------------------------------------------
  // "all events of one incident in order": incident page timeline
  tg.incident_timeline.createIndex({ incident_id: 1, ts: 1 });

  // --- rescue_team_locations --------------------------------------------
  tg.rescue_team_locations.createIndex({ team_id: 1 }, { unique: true });   // one document per team
  tg.rescue_team_locations.createIndex({ location: '2dsphere' });           // required by $geoNear

  // --- weather_zones ----------------------------------------------------
  tg.weather_zones.createIndex({ zone_id: 1 }, { unique: true });
  tg.weather_zones.createIndex({ area: '2dsphere' });
  tg.weather_zones.createIndex({ valid_to: 1 });                            // "zones active now"

  // --- weather_snapshots ------------------------------------------------
  // TTL index: MongoDB deletes each snapshot 7 days after fetched_at
  tg.weather_snapshots.createIndex({ fetched_at: 1 }, { expireAfterSeconds: 7 * DAY });
  tg.weather_snapshots.createIndex({ trek_id: 1, fetched_at: -1 });

  const total = tg.getCollectionNames().filter((n) => !n.startsWith('system.'))
    .reduce((n, c) => n + tg.getCollection(c).getIndexes().length, 0);
  print(`02 indexes ready in '${dbName}': ${total} indexes (including _id and time-series defaults)`);
})();
