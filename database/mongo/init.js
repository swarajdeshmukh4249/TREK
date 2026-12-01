// =====================================================================
// TrailGuard | MongoDB setup  (run: mongosh database/mongo/init.js)
// Drops and recreates every TrailGuard collection with validators and
// indexes. Safe to re-run; it only touches the `trailguard` database.
// =====================================================================
const dbName = (typeof TG_DB !== 'undefined') ? TG_DB : 'trailguard';
const tg = db.getSiblingDB(dbName);

const DAY = 24 * 3600;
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

// ---------------------------------------------------------------------
// 1. location_pings — TIME-SERIES collection, auto-expires after 30 days
//    { ts, meta: {booking_id, trekker_id, batch_id, trek_id}, loc: GeoJSON, altitude_m, accuracy_m, battery }
// ---------------------------------------------------------------------
tg.createCollection('location_pings', {
  timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
  expireAfterSeconds: 30 * DAY,
});
tg.location_pings.createIndex({ 'meta.booking_id': 1, ts: -1 });
tg.location_pings.createIndex({ loc: '2dsphere' });

// 2. vitals — wearable readings (time-series, 30-day expiry)
tg.createCollection('vitals', {
  timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
  expireAfterSeconds: 30 * DAY,
});
tg.vitals.createIndex({ 'meta.booking_id': 1, ts: -1 });

// 3. risk_history — every risk-engine evaluation (time-series, 90 days)
tg.createCollection('risk_history', {
  timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
  expireAfterSeconds: 90 * DAY,
});
tg.risk_history.createIndex({ 'meta.booking_id': 1, ts: -1 });

// ---------------------------------------------------------------------
// 4. trail_reports — flexible documents, validated with $jsonSchema.
//    `details` is free-form: a landslide report and a water-level report
//    carry different fields, which is exactly why this lives in MongoDB.
// ---------------------------------------------------------------------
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
  validationLevel: 'strict',
  validationAction: 'error',
});
tg.trail_reports.createIndex({ trek_id: 1, created_at: -1 });
tg.trail_reports.createIndex({ title: 'text', body: 'text', tags: 'text' }, { weights: { title: 5, tags: 3, body: 1 } });
tg.trail_reports.createIndex({ location: '2dsphere' }, { sparse: true });

// 5. incident_timeline — append-only event log per incident
tg.createCollection('incident_timeline', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['incident_id', 'ts', 'event'],
      properties: {
        incident_id: { bsonType: ['int', 'long'] },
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
tg.incident_timeline.createIndex({ incident_id: 1, ts: 1 });

// 6. rescue_team_locations — live team positions, nearest-team via $geoNear
tg.createCollection('rescue_team_locations', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['team_id', 'name', 'location', 'status', 'updated_at'],
      properties: {
        team_id: { bsonType: ['int', 'long'] },
        name: { bsonType: 'string' },
        location: pointSchema,
        status: { enum: ['available', 'on_mission', 'off_duty'] },
        updated_at: { bsonType: 'date' },
      },
    },
  },
});
tg.rescue_team_locations.createIndex({ team_id: 1 }, { unique: true });
tg.rescue_team_locations.createIndex({ location: '2dsphere' });

// 7. weather_zones — polygons mirrored from PostgreSQL for $geoWithin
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
tg.weather_zones.createIndex({ zone_id: 1 }, { unique: true });
tg.weather_zones.createIndex({ area: '2dsphere' });
tg.weather_zones.createIndex({ valid_to: 1 });

// 8. weather_snapshots — raw API payloads, deleted after 7 days (TTL index)
tg.createCollection('weather_snapshots');
tg.weather_snapshots.createIndex({ fetched_at: 1 }, { expireAfterSeconds: 7 * DAY });
tg.weather_snapshots.createIndex({ trek_id: 1, fetched_at: -1 });

print(`MongoDB '${dbName}' ready: ${tg.getCollectionNames().filter((n) => !n.startsWith('system.')).sort().join(', ')}`);
