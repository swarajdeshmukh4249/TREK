// =====================================================================
// TrailGuard | MongoDB 01: collections and validators
// Run: mongosh trailguard database/mongo/01_collections.js
// (scripts/reset_all.sh runs 01 and 02 in order.)
//
// Drops and recreates the 8 TrailGuard collections. Indexes are in
// 02_indexes.js; the queries the app runs are in 03_queries.js.
//
// Why these live in MongoDB and not PostgreSQL:
//   - location_pings, vitals, risk_history: huge volume of small sensor
//     readings, written every few seconds -> time-series collections
//     with automatic expiry.
//   - trail_reports, incident_timeline: documents whose shape varies
//     (a landslide report has different details from a water report).
//   - rescue_team_locations, weather_zones: GeoJSON points and polygons
//     for $geoNear / $geoWithin.
// MongoDB is flexible, but not unchecked: every free-form collection has
// a $jsonSchema validator that rejects malformed documents.
// =====================================================================
(() => {
  const dbName = (typeof TG_DB !== 'undefined') ? TG_DB : 'trailguard';
  const tg = db.getSiblingDB(dbName);
  const DAY = 24 * 3600;

  // GeoJSON point: { type: 'Point', coordinates: [lng, lat] }
  const pointSchema = {
    bsonType: 'object', required: ['type', 'coordinates'],
    properties: {
      type: { enum: ['Point'] },
      coordinates: { bsonType: 'array', minItems: 2, maxItems: 2, items: { bsonType: 'double' } },
    },
  };

  ['location_pings', 'vitals', 'risk_history', 'trail_reports', 'incident_timeline',
   'rescue_team_locations', 'weather_zones', 'weather_snapshots']
    .forEach((c) => tg.getCollection(c).drop());

  // -------------------------------------------------------------------
  // TIME-SERIES COLLECTIONS
  // MongoDB stores readings in compressed buckets per `meta` value
  // (one bucket per trekker), and deletes them after expireAfterSeconds.
  // -------------------------------------------------------------------

  // 1. location_pings: GPS from each trekker's phone, every 5 s, kept 30 days
  //    { ts, meta: {booking_id, trekker_id, batch_id, trek_id},
  //      loc: GeoJSON Point, altitude_m, accuracy_m, battery }
  tg.createCollection('location_pings', {
    timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
    expireAfterSeconds: 30 * DAY,
  });

  // 2. vitals: wearable readings { ts, meta, spo2, heart_rate, altitude_m }, kept 30 days
  tg.createCollection('vitals', {
    timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
    expireAfterSeconds: 30 * DAY,
  });

  // 3. risk_history: every risk-engine score with its reasons, kept 90 days
  //    { ts, meta: {booking_id, trekker_id, trek_id}, score, band, reasons: [..] }
  tg.createCollection('risk_history', {
    timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
    expireAfterSeconds: 90 * DAY,
  });

  // -------------------------------------------------------------------
  // DOCUMENT COLLECTIONS WITH $jsonSchema VALIDATORS
  // -------------------------------------------------------------------

  // 4. trail_reports: reports from the trail. `details` is free-form
  //    (different fields per kind of report); everything else is checked.
  tg.createCollection('trail_reports', {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['trek_id', 'author', 'condition', 'title', 'body', 'created_at'],
        properties: {
          trek_id: { bsonType: ['int', 'long'] },
          checkpoint_id: { bsonType: ['int', 'long', 'null'] },
          author: {
            bsonType: 'object', required: ['user_id', 'name', 'role'],
            properties: {
              user_id: { bsonType: ['int', 'long'] },
              name: { bsonType: 'string' },
              role: { enum: ['trekker', 'guide', 'rescuer', 'admin'] },
            },
          },
          condition: { enum: ['good', 'caution', 'hazardous', 'closed'] },
          title: { bsonType: 'string', minLength: 3, maxLength: 140 },
          body: { bsonType: 'string', minLength: 3 },
          tags: { bsonType: 'array', items: { bsonType: 'string' } },
          location: pointSchema,
          details: { bsonType: 'object' },
          photos: { bsonType: 'array', items: { bsonType: 'string' } },
          upvotes: { bsonType: ['int', 'long'], minimum: 0 },
          created_at: { bsonType: 'date' },
        },
      },
    },
    validationLevel: 'strict',   // check every insert and update
    validationAction: 'error',   // reject, don't just warn
  });

  // 5. incident_timeline: append-only event log per incident
  tg.createCollection('incident_timeline', {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['incident_id', 'ts', 'event'],
        properties: {
          incident_id: { bsonType: ['int', 'long'] },   // = incidents.incident_id in PostgreSQL
          ts: { bsonType: 'date' },
          event: { enum: ['opened', 'alert_sent', 'dispatched', 'en_route', 'on_scene', 'note',
                          'resolved', 'false_alarm', 'location_update', 'contact_notified'] },
          actor: { bsonType: 'object' },
          note: { bsonType: 'string' },
          data: { bsonType: 'object' },
        },
      },
    },
  });

  // 6. rescue_team_locations: live team positions (nearest team via $geoNear)
  tg.createCollection('rescue_team_locations', {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['team_id', 'name', 'location', 'status', 'updated_at'],
        properties: {
          team_id: { bsonType: ['int', 'long'] },        // = rescue_teams.team_id in PostgreSQL
          name: { bsonType: 'string' },
          location: pointSchema,
          status: { enum: ['available', 'on_mission', 'off_duty'] },
          updated_at: { bsonType: 'date' },
        },
      },
    },
  });

  // 7. weather_zones: storm polygons, mirrored from PostgreSQL, for $geoWithin
  tg.createCollection('weather_zones', {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['zone_id', 'name', 'hazard', 'severity', 'area', 'valid_from', 'valid_to'],
        properties: {
          zone_id: { bsonType: ['int', 'long'] },
          area: {
            bsonType: 'object', required: ['type', 'coordinates'],
            properties: { type: { enum: ['Polygon'] }, coordinates: { bsonType: 'array' } },
          },
          valid_from: { bsonType: 'date' },
          valid_to: { bsonType: 'date' },
        },
      },
    },
  });

  // 8. weather_snapshots: raw weather API payloads (expiry set by a TTL index in 02)
  tg.createCollection('weather_snapshots');

  print(`01 collections ready in '${dbName}': ` +
        tg.getCollectionNames().filter((n) => !n.startsWith('system.')).sort().join(', '));
})();
