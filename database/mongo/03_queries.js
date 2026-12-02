// =====================================================================
// TrailGuard | MongoDB 03: the queries the application runs
// Run (after the demo data is seeded and the backend has run a while):
//   mongosh trailguard database/mongo/03_queries.js
//
// Read-only. Each query below is the same one the FastAPI backend sends
// from Python (pymongo); the comment names the file and the screen.
// Query 12 tries one invalid insert to show the validator rejecting it;
// nothing is written.
// =====================================================================
(() => {
  const dbName = (typeof TG_DB !== 'undefined') ? TG_DB : 'trailguard';
  const tg = db.getSiblingDB(dbName);
  const now = new Date();
  const minutesAgo = (m) => new Date(now.getTime() - m * 60 * 1000);
  const show = (n, title, rows) => {
    print(`\n=== ${n}. ${title} ===`);
    if (!rows.length) print('(no rows; run the backend for a few minutes to generate live data)');
    rows.forEach((r) => printjson(r));
  };

  // A real trekker to use as the example: whoever sent the latest GPS ping.
  const latest = tg.location_pings.find().sort({ ts: -1 }).limit(1).toArray()[0];
  const bookingId = latest ? latest.meta.booking_id : -1;
  const here = latest ? latest.loc : { type: 'Point', coordinates: [73.7114, 19.6012] }; // Kalsubai summit

  // -------------------------------------------------------------------
  // 1. $geoNear: nearest rescue teams to a trekker
  //    backend/app/services/geo.py  nearest_teams()
  //    Used by: control room incident panel, dispatch_team.
  //    Needs the 2dsphere index on rescue_team_locations.location.
  // -------------------------------------------------------------------
  show(1, '$geoNear: nearest rescue teams', tg.rescue_team_locations.aggregate([
    { $geoNear: { near: here, distanceField: 'meters', spherical: true } },
    { $limit: 4 },
    { $project: { _id: 0, team_id: 1, name: 1, status: 1,
                  km: { $round: [{ $divide: ['$meters', 1000] }, 2] } } },
  ]).toArray());

  // -------------------------------------------------------------------
  // 2. Active storm zones
  //    backend/app/services/geo.py  active_zones()
  // -------------------------------------------------------------------
  const zones = tg.weather_zones.find(
    { valid_from: { $lte: now }, valid_to: { $gt: now } },
    { _id: 0, zone_id: 1, name: 1, hazard: 1, severity: 1 }).toArray();
  show(2, 'Weather zones active now', zones);

  // -------------------------------------------------------------------
  // 3. $geoWithin: which trekkers are inside a storm zone right now
  //    backend/app/services/geo.py  latest_positions_in_zone()
  //    Used by: risk engine (weather rule), control room storm alert.
  //    Each trekker's LATEST ping in the last 15 minutes ($sort + $group/$first),
  //    then keep only the points inside the polygon.
  // -------------------------------------------------------------------
  const zone = tg.weather_zones.findOne({ valid_from: { $lte: now }, valid_to: { $gt: now } });
  show(3, '$geoWithin: trekkers inside the active storm zone', !zone ? [] : tg.location_pings.aggregate([
    { $match: { ts: { $gte: minutesAgo(15) } } },
    { $sort: { ts: -1 } },
    { $group: { _id: '$meta.booking_id', loc: { $first: '$loc' }, altitude_m: { $first: '$altitude_m' } } },
    { $match: { loc: { $geoWithin: { $geometry: zone.area } } } },
    { $project: { _id: 0, booking_id: '$_id', altitude_m: 1, zone: { $literal: zone.name } } },
  ]).toArray());

  // -------------------------------------------------------------------
  // 4. Height climbed in 24 h (altitude-sickness rule)
  //    backend/app/services/risk_engine.py  _ascent_24h()
  //    Lowest altitude per trekker in the last day; the engine compares it
  //    with the current altitude. Runs every 10 seconds.
  // -------------------------------------------------------------------
  show(4, 'Lowest altitude in the last 24 h, per trekker (first 5)', tg.location_pings.aggregate([
    { $match: { ts: { $gte: minutesAgo(24 * 60) }, altitude_m: { $ne: null } } },
    { $group: { _id: '$meta.booking_id', min_alt: { $min: '$altitude_m' }, max_alt: { $max: '$altitude_m' } } },
    { $sort: { _id: 1 } }, { $limit: 5 },
  ]).toArray());

  // -------------------------------------------------------------------
  // 5. One trekker's GPS track and vitals
  //    backend/app/routers/incidents.py  incident detail
  //    Used by: incident page map trail and SpO2 / heart-rate chart.
  //    Uses the { meta.booking_id, ts } index.
  // -------------------------------------------------------------------
  show(5, `Last 3 GPS pings of booking ${bookingId}`, tg.location_pings.find(
    { 'meta.booking_id': bookingId },
    { _id: 0, ts: 1, loc: 1, altitude_m: 1, battery: 1 }).sort({ ts: -1 }).limit(3).toArray());
  show('5b', `Last 3 vitals of booking ${bookingId}`, tg.vitals.find(
    { 'meta.booking_id': bookingId },
    { _id: 0, ts: 1, spo2: 1, heart_rate: 1, altitude_m: 1 }).sort({ ts: -1 }).limit(3).toArray());

  // -------------------------------------------------------------------
  // 6. Explainable risk: score history with reasons
  //    Written by backend/app/services/risk_engine.py  _record_history()
  // -------------------------------------------------------------------
  show(6, `Risk history of booking ${bookingId}`, tg.risk_history.find(
    { 'meta.booking_id': bookingId },
    { _id: 0, ts: 1, score: 1, band: 1, reasons: 1 }).sort({ ts: -1 }).limit(3).toArray());

  // -------------------------------------------------------------------
  // 7. $bucket: average SpO2 per 500 m altitude band
  //    backend/app/routers/analytics.py  (Analytics page chart)
  //    Shows oxygen dropping with height, which is why the medical rule exists.
  // -------------------------------------------------------------------
  show(7, '$bucket: SpO2 by altitude band', tg.vitals.aggregate([
    { $match: { spo2: { $ne: null }, altitude_m: { $ne: null } } },
    { $bucket: { groupBy: '$altitude_m', boundaries: [0, 500, 1000, 1500, 2000, 2500, 3000],
                 default: '3000+',
                 output: { avg_spo2: { $avg: '$spo2' }, min_spo2: { $min: '$spo2' }, readings: { $sum: 1 } } } },
    { $project: { _id: 0, from_m: '$_id', readings: 1, min_spo2: 1, avg_spo2: { $round: ['$avg_spo2', 1] } } },
  ]).toArray());

  // -------------------------------------------------------------------
  // 8. Trail reports by condition, and most common tags ($unwind)
  //    backend/app/routers/analytics.py
  // -------------------------------------------------------------------
  show(8, 'Trail reports per condition', tg.trail_reports.aggregate([
    { $group: { _id: '$condition', count: { $sum: 1 } } },
    { $project: { _id: 0, condition: '$_id', count: 1 } }, { $sort: { count: -1 } },
  ]).toArray());
  show('8b', 'Top 8 report tags ($unwind)', tg.trail_reports.aggregate([
    { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 } } },
    { $sort: { count: -1 } }, { $limit: 8 },
    { $project: { _id: 0, tag: '$_id', count: 1 } },
  ]).toArray());

  // -------------------------------------------------------------------
  // 9. Full-text search, ranked by relevance
  //    backend/app/routers/reports.py  list_reports(q=...)
  //    Uses the weighted text index (title 5, tags 3, body 1).
  // -------------------------------------------------------------------
  show(9, 'Text search: "slippery rock"', tg.trail_reports.find(
    { $text: { $search: 'slippery rock' } },
    { _id: 0, trek_id: 1, condition: 1, title: 1, score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } }).limit(5).toArray());

  // -------------------------------------------------------------------
  // 10. Latest reports for one trek
  //     backend/app/routers/public.py  (trek detail page)
  // -------------------------------------------------------------------
  show(10, 'Latest 3 reports for trek 1', tg.trail_reports.find(
    { trek_id: 1 }, { _id: 0, title: 1, condition: 1, created_at: 1 })
    .sort({ created_at: -1 }).limit(3).toArray());

  // -------------------------------------------------------------------
  // 11. Incident response times from the event log
  //     backend/app/lab_queries.py  (DB Lab page)
  //     $cond inside $group picks out the 'opened' and 'dispatched' events.
  // -------------------------------------------------------------------
  show(11, 'Slowest 5 incidents: minutes from opened to dispatched', tg.incident_timeline.aggregate([
    { $group: { _id: '$incident_id',
                opened: { $min: { $cond: [{ $eq: ['$event', 'opened'] }, '$ts', null] } },
                dispatched: { $min: { $cond: [{ $eq: ['$event', 'dispatched'] }, '$ts', null] } },
                events: { $sum: 1 } } },
    { $match: { opened: { $ne: null }, dispatched: { $ne: null } } },
    { $project: { _id: 0, incident_id: '$_id', events: 1,
                  minutes_to_dispatch: { $round: [{ $divide: [{ $subtract: ['$dispatched', '$opened'] }, 60000] }, 1] } } },
    { $sort: { minutes_to_dispatch: -1 } }, { $limit: 5 },
  ]).toArray());

  // -------------------------------------------------------------------
  // 12. Schema validation: a bad document is rejected
  //     backend/app/routers/lab.py  (DB Lab "validator" demo)
  //     No author, an unknown condition and no body -> $jsonSchema refuses it.
  // -------------------------------------------------------------------
  print('\n=== 12. $jsonSchema rejects a bad trail report ===');
  try {
    const res = tg.trail_reports.insertOne({ trek_id: 1, condition: 'awesome', title: 'x', created_at: now });
    tg.trail_reports.deleteOne({ _id: res.insertedId });
    print('accepted (validator missing!)');
  } catch (e) {
    print(`rejected: ${e.message.split('\n')[0]}`);
  }
})();
