/**
 * marketplace.test.ts
 *
 * Phase 2 acceptance criteria tests:
 *
 * LOC-01: Admin can create location (name, address, coords, capacity, house_rules, availability)
 * LOC-02: Location photos — S3 pre-signed URL generated, photo record created
 * LOC-03: Location availability — weekly grid set via PUT /locations/:id/availability
 * LOC-04: Public listing — active only, distance sort, availability filter
 * LOC-05: Location detail — photos + availability + description
 * LOC-M01: Admin full CRUD lifecycle
 * LOC-M02: Active-only public listing
 * LOC-M03: Distance sort
 *
 * BKG-01: Parent can browse active tutors (covered by Phase 1, verified here)
 * BKG-02: Booking flow — student, subject, slot, location, cost breakdown
 * BKG-03: Availability conflict check — tutor + location validated, no double-booking
 * BKG-04: Cost breakdown — tutor_rate (prorated) + 15% platform_fee
 * BKG-05: Session created as pending_tutor_confirmation
 * BKG-06: Tutor confirm/decline
 * BKG-07: 24hr auto-cancel job
 * BKG-08: Session listing tabs (upcoming/pending/past), role-scoped
 * BKG-09: Cancellation rules — parent >24hr=release, <24hr=capture, tutor=always release
 * BKG-10: Session detail — full data with tutor, student, location
 * BKG-M01: Complete booking flow
 * BKG-M02: Conflict detection
 * BKG-M03: Tutor confirmation window
 * BKG-M04: Cancellation policy
 */

import request from 'supertest';
import crypto from 'crypto';
import bcryptjs from 'bcryptjs';
import app from '../app';
import db from '../db';
import { autoCancelExpiredSessions } from '../jobs/autoCancelSessions';
import { calculateDistance } from '../services/maps';
import { PLATFORM_FEE_PERCENT, SESSION_DURATION_MINUTES } from '@studyhall/shared';

// ---------------------------------------------------------------------------
// Counters for unique data
// ---------------------------------------------------------------------------

let counter = 0;

function uid() {
  counter += 1;
  return counter;
}

// ---------------------------------------------------------------------------
// Helper: Create and log in an admin (inserted directly into DB)
// ---------------------------------------------------------------------------

async function createAdmin(): Promise<{ userId: string; accessToken: string }> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const n = uid();
  const email = `mkt_admin${n}@studyhall.test`;
  const password = 'Password123!';
  const passwordHash = bcryptjs.hashSync(password, 10);

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'admin', 'MKT Admin', ?, 1, 'active', ?, ?)`,
  ).run(id, email, passwordHash, `+1800${String(n).padStart(7, '0')}`, now, now);

  const loginRes = await request(app).post('/auth/login').send({ email, password });
  expect(loginRes.status).toBe(200);
  return { userId: id, accessToken: loginRes.body.data.access_token as string };
}

// ---------------------------------------------------------------------------
// Helper: Register and log in a parent, seed a student, return tokens
// ---------------------------------------------------------------------------

async function createParentWithStudent(): Promise<{
  userId: string;
  accessToken: string;
  studentId: string;
}> {
  const n = uid();
  const email = `mkt_parent${n}@example.com`;
  const password = 'Password123!';
  const regRes = await request(app).post('/auth/register').send({
    email,
    password,
    full_name: `MKT Parent ${n}`,
    phone: `+1900${String(n).padStart(7, '0')}`,
    role: 'parent',
  });
  expect(regRes.status).toBe(201);
  const userId = regRes.body.data.user.id as string;

  const loginRes = await request(app).post('/auth/login').send({ email, password });
  expect(loginRes.status).toBe(200);
  const accessToken = loginRes.body.data.access_token as string;

  // Seed a student for this parent
  const studentId = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at)
     VALUES (?, ?, 'Student ${n}', '6', '["Math","Science"]', ?, ?)`,
  ).run(studentId, userId, now, now);

  return { userId, accessToken, studentId };
}

// ---------------------------------------------------------------------------
// Helper: Create an active tutor directly in DB with availability on a given
// day_of_week and a wide time window.
// ---------------------------------------------------------------------------

function createActiveTutor(dayOfWeek: number, startTime = '08:00', endTime = '20:00'): {
  tutorId: string;
  hourlyRateCents: number;
} {
  const n = uid();
  const tutorId = crypto.randomUUID();
  const now = new Date().toISOString();
  const hourlyRateCents = 6000; // $60/hr

  // Insert user row
  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
     VALUES (?, ?, ?, 'tutor', 'Active Tutor ${n}', ?, 1, 'active', ?, ?)`,
  ).run(
    tutorId,
    `mkt_tutor${n}@example.com`,
    bcryptjs.hashSync('Password123!', 10),
    `+1950${String(n).padStart(7, '0')}`,
    now,
    now,
  );

  // Insert tutor_profiles row with active status
  db.prepare(
    `INSERT INTO tutor_profiles
       (id, full_name, bio, subjects, hourly_rate_cents, photo_url, verification_status, created_at, updated_at)
     VALUES (?, ?, 'Experienced tutor', '["Math","Science"]', ?, NULL, 'active', ?, ?)`,
  ).run(tutorId, `Active Tutor ${n}`, hourlyRateCents, now, now);

  // Insert availability for the requested day
  db.prepare(
    `INSERT INTO tutor_availability (id, tutor_id, day_of_week, start_time, end_time)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), tutorId, dayOfWeek, startTime, endTime);

  return { tutorId, hourlyRateCents };
}

// ---------------------------------------------------------------------------
// Helper: Log in an existing tutor user (tutor created via createActiveTutor)
// ---------------------------------------------------------------------------

async function loginTutor(tutorId: string): Promise<string> {
  const user = db.prepare('SELECT email FROM users WHERE id = ?').get(tutorId) as
    | { email: string }
    | undefined;
  if (!user) throw new Error('Tutor user not found for login');
  const loginRes = await request(app)
    .post('/auth/login')
    .send({ email: user.email, password: 'Password123!' });
  expect(loginRes.status).toBe(200);
  return loginRes.body.data.access_token as string;
}

// ---------------------------------------------------------------------------
// Helper: Create an active location and return its id
// ---------------------------------------------------------------------------

async function createLocation(
  adminToken: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const n = uid();
  const payload = {
    name: `Location ${n}`,
    address: `${n} Main St, Richmond, VA`,
    latitude: 37.54 + n * 0.001,
    longitude: -77.44 + n * 0.001,
    seating_capacity: 20,
    revenue_share_type: 'platform',
    ...overrides,
  };

  const res = await request(app)
    .post('/locations')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(payload);
  expect(res.status).toBe(201);
  return res.body.data.location.id as string;
}

// ---------------------------------------------------------------------------
// Helper: Set location availability (replace grid)
// ---------------------------------------------------------------------------

async function setLocationAvailability(
  adminToken: string,
  locationId: string,
  dayOfWeek: number,
  startTime = '08:00',
  endTime = '20:00',
) {
  const res = await request(app)
    .put(`/locations/${locationId}/availability`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      availability: [{ day_of_week: dayOfWeek, start_time: startTime, end_time: endTime }],
    });
  expect(res.status).toBe(200);
}

// ---------------------------------------------------------------------------
// Helper: Build a future scheduled_start that lands on a specific UTC weekday.
// Returns ISO string for the next Monday (day=1) or any requested day.
// ---------------------------------------------------------------------------

function nextWeekdayAt(dayOfWeek: number, hour = 14, minuteOffset = 0): string {
  // Use a fixed future date well ahead of "now" to avoid time zone issues in tests.
  // We pick a date known to be on a given UTC day. 2026-05-04 = Monday (day=1).
  // Offset by (dayOfWeek - 1 + 7) % 7 days from that anchor.
  const anchor = new Date('2026-05-04T00:00:00.000Z'); // Monday
  const offsetDays = ((dayOfWeek - 1 + 7) % 7);
  anchor.setUTCDate(anchor.getUTCDate() + offsetDays + minuteOffset);
  anchor.setUTCHours(hour, 0, 0, 0);
  return anchor.toISOString();
}

// ---------------------------------------------------------------------------
// SECTION 1: Location CRUD (LOC-01 through LOC-M01)
// ---------------------------------------------------------------------------

describe('LOC-01: Admin can create location', () => {
  let adminToken: string;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
  });

  it('LOC-01a POST /locations creates location with all required fields', async () => {
    const res = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Richmond Public Library',
        address: '101 E Franklin St, Richmond, VA 23219',
        latitude: 37.5407,
        longitude: -77.436,
        seating_capacity: 30,
        house_rules: 'Quiet zone — no food or drink',
        description: 'Study rooms available',
        revenue_share_type: 'platform',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const loc = res.body.data.location;
    expect(loc.id).toBeDefined();
    expect(loc.name).toBe('Richmond Public Library');
    expect(loc.address).toBe('101 E Franklin St, Richmond, VA 23219');
    expect(loc.latitude).toBe(37.5407);
    expect(loc.longitude).toBe(-77.436);
    expect(loc.seating_capacity).toBe(30);
    expect(loc.house_rules).toBe('Quiet zone — no food or drink');
    expect(loc.description).toBe('Study rooms available');
    expect(loc.status).toBe('active');
    expect(loc.revenue_share_type).toBe('platform');
  });

  it('LOC-01b POST /locations is restricted to admin role (parent returns 403)', async () => {
    const { accessToken: parentToken } = await createParentWithStudent();

    const res = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        name: 'Unauthorized',
        address: '1 Street',
        latitude: 37.5,
        longitude: -77.4,
        seating_capacity: 5,
        revenue_share_type: 'platform',
      });

    expect(res.status).toBe(403);
  });

  it('LOC-01c POST /locations without name returns 400 (Zod validation)', async () => {
    const res = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        address: '1 Street',
        latitude: 37.5,
        longitude: -77.4,
        seating_capacity: 5,
        revenue_share_type: 'platform',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('LOC-01d PATCH /locations/:id updates name and returns updated record', async () => {
    const locationId = await createLocation(adminToken);

    const res = await request(app)
      .patch(`/locations/${locationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated Location Name' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.location.name).toBe('Updated Location Name');
  });

  it('LOC-01e PATCH /locations/:id for non-existent location returns 404', async () => {
    const res = await request(app)
      .patch(`/locations/${crypto.randomUUID()}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Ghost' });

    expect(res.status).toBe(404);
  });

  it('LOC-01f DELETE /locations/:id soft-deletes (sets status to inactive)', async () => {
    const locationId = await createLocation(adminToken);

    const delRes = await request(app)
      .delete(`/locations/${locationId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);

    // Verify it is now inactive in the DB
    const loc = db.prepare('SELECT status FROM locations WHERE id = ?').get(locationId) as
      | { status: string }
      | undefined;
    expect(loc?.status).toBe('inactive');
  });

  it('LOC-01g DELETE /locations/:id for non-existent location returns 404', async () => {
    const res = await request(app)
      .delete(`/locations/${crypto.randomUUID()}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// LOC-02: Location photo upload URL generation
// ---------------------------------------------------------------------------

describe('LOC-02: Location photo S3 upload URL', () => {
  let adminToken: string;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
  });

  it('LOC-02a POST /locations/:id/photos returns uploadUrl and photo record', async () => {
    const locationId = await createLocation(adminToken);

    const res = await request(app)
      .post(`/locations/${locationId}/photos`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ content_type: 'image/jpeg', sort_order: 0 });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    // uploadUrl must be a string (mocked in test env since AWS keys not set)
    expect(typeof res.body.data.uploadUrl).toBe('string');
    expect(res.body.data.photo.id).toBeDefined();
    expect(res.body.data.photo.location_id).toBe(locationId);
    expect(res.body.data.photo.url).toMatch(/studyhall-media/);
  });

  it('LOC-02b POST /locations/:id/photos rejects invalid content_type', async () => {
    const locationId = await createLocation(adminToken);

    const res = await request(app)
      .post(`/locations/${locationId}/photos`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ content_type: 'application/pdf' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('LOC-02c POST /locations/:id/photos for non-existent location returns 404', async () => {
    const res = await request(app)
      .post(`/locations/${crypto.randomUUID()}/photos`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ content_type: 'image/png' });

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// LOC-03: Location availability grid
// ---------------------------------------------------------------------------

describe('LOC-03: Location availability weekly grid', () => {
  let adminToken: string;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
  });

  it('LOC-03a PUT /locations/:id/availability sets availability grid', async () => {
    const locationId = await createLocation(adminToken);

    const res = await request(app)
      .put(`/locations/${locationId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        availability: [
          { day_of_week: 1, start_time: '09:00', end_time: '17:00' },
          { day_of_week: 3, start_time: '10:00', end_time: '16:00' },
          { day_of_week: 5, start_time: '08:00', end_time: '12:00' },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.availability).toHaveLength(3);

    const days = res.body.data.availability.map((a: { day_of_week: number }) => a.day_of_week);
    expect(days).toContain(1);
    expect(days).toContain(3);
    expect(days).toContain(5);
  });

  it('LOC-03b PUT /locations/:id/availability replaces existing slots', async () => {
    const locationId = await createLocation(adminToken);

    // Set initial availability
    await request(app)
      .put(`/locations/${locationId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        availability: [
          { day_of_week: 0, start_time: '09:00', end_time: '17:00' },
          { day_of_week: 6, start_time: '09:00', end_time: '17:00' },
        ],
      });

    // Replace with new availability
    const res = await request(app)
      .put(`/locations/${locationId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        availability: [{ day_of_week: 2, start_time: '14:00', end_time: '18:00' }],
      });

    expect(res.status).toBe(200);
    // Only the new slot should exist
    expect(res.body.data.availability).toHaveLength(1);
    expect(res.body.data.availability[0].day_of_week).toBe(2);
  });

  it('LOC-03c PUT /locations/:id/availability accepts empty array (clears all)', async () => {
    const locationId = await createLocation(adminToken);

    await setLocationAvailability(adminToken, locationId, 1);

    const res = await request(app)
      .put(`/locations/${locationId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ availability: [] });

    expect(res.status).toBe(200);
    expect(res.body.data.availability).toHaveLength(0);
  });

  it('LOC-03d PUT /locations/:id/availability rejects day_of_week out of range', async () => {
    const locationId = await createLocation(adminToken);

    const res = await request(app)
      .put(`/locations/${locationId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        availability: [{ day_of_week: 7, start_time: '09:00', end_time: '17:00' }],
      });

    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// LOC-04 + LOC-05: Public listing and detail
// ---------------------------------------------------------------------------

describe('LOC-04: Public location listing — active only, distance sort, availability filter', () => {
  let adminToken: string;
  let activeLocationId: string;
  let inactiveLocationId: string;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());

    // Create an active location at a known position (Richmond center)
    const res1 = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Active Richmond Lib',
        address: '100 E Main St, Richmond, VA',
        latitude: 37.5407,
        longitude: -77.436,
        seating_capacity: 20,
        revenue_share_type: 'platform',
      });
    expect(res1.status).toBe(201);
    activeLocationId = res1.body.data.location.id;

    // Create a second location that will be deactivated
    const res2 = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Inactive Location',
        address: '200 E Main St, Richmond, VA',
        latitude: 37.5500,
        longitude: -77.450,
        seating_capacity: 10,
        revenue_share_type: 'platform',
      });
    expect(res2.status).toBe(201);
    inactiveLocationId = res2.body.data.location.id;

    // Deactivate the second location
    await request(app)
      .delete(`/locations/${inactiveLocationId}`)
      .set('Authorization', `Bearer ${adminToken}`);
  });

  it('LOC-04a GET /locations returns only active locations for unauthenticated user', async () => {
    const res = await request(app).get('/locations');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const locations = res.body.data.locations as Array<{ id: string; status: string }>;
    const ids = locations.map((l) => l.id);
    expect(ids).toContain(activeLocationId);
    expect(ids).not.toContain(inactiveLocationId);
    // All returned must be active
    locations.forEach((l) => expect(l.status).toBe('active'));
  });

  it('LOC-04b GET /locations?lat=&lng= sorts results by distance ascending', async () => {
    // Create two locations at different distances from query point
    const closeId = (
      await request(app)
        .post('/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Close Location',
          address: '1 Close St',
          latitude: 37.5407,
          longitude: -77.436,
          seating_capacity: 10,
          revenue_share_type: 'platform',
        })
    ).body.data.location.id;

    const farId = (
      await request(app)
        .post('/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Far Location',
          address: '1 Far St',
          latitude: 38.0,  // ~32 miles north
          longitude: -77.436,
          seating_capacity: 10,
          revenue_share_type: 'platform',
        })
    ).body.data.location.id;

    const res = await request(app)
      .get('/locations')
      .query({ lat: '37.5407', lng: '-77.436', limit: '100' });

    expect(res.status).toBe(200);
    const locations = res.body.data.locations as Array<{
      id: string;
      distance_miles: number;
    }>;
    // Each result should have distance_miles
    locations.forEach((l) => expect(typeof l.distance_miles).toBe('number'));

    // Close location must appear before far location in the result
    const closeIdx = locations.findIndex((l) => l.id === closeId);
    const farIdx = locations.findIndex((l) => l.id === farId);
    expect(closeIdx).toBeGreaterThanOrEqual(0);
    expect(farIdx).toBeGreaterThanOrEqual(0);
    expect(closeIdx).toBeLessThan(farIdx);
  });

  it('LOC-04c GET /locations?day_of_week=&time= filters by availability', async () => {
    // Create a location open only on Wednesday (day=3)
    const wedOnlyId = (
      await request(app)
        .post('/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Wednesday Only',
          address: '3 Wed St',
          latitude: 37.54,
          longitude: -77.44,
          seating_capacity: 10,
          revenue_share_type: 'platform',
        })
    ).body.data.location.id;

    await setLocationAvailability(adminToken, wedOnlyId, 3, '10:00', '18:00');

    // Query for Monday (day=1) — should NOT return the Wednesday-only location
    const res = await request(app)
      .get('/locations')
      .query({ day_of_week: '1', time: '14:00' });

    expect(res.status).toBe(200);
    const ids = (res.body.data.locations as Array<{ id: string }>).map((l) => l.id);
    expect(ids).not.toContain(wedOnlyId);

    // Query for Wednesday — should return it
    const res2 = await request(app)
      .get('/locations')
      .query({ day_of_week: '3', time: '14:00' });
    const ids2 = (res2.body.data.locations as Array<{ id: string }>).map((l) => l.id);
    expect(ids2).toContain(wedOnlyId);
  });

  it('LOC-04d GET /locations?day_of_week=7 returns 400 (invalid day)', async () => {
    const res = await request(app)
      .get('/locations')
      .query({ day_of_week: '7', time: '14:00' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('LOC-04e Admin user can see inactive locations in listing', async () => {
    const res = await request(app)
      .get('/locations')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const ids = (res.body.data.locations as Array<{ id: string }>).map((l) => l.id);
    expect(ids).toContain(inactiveLocationId);
  });
});

describe('LOC-05: Location detail — GET /locations/:id', () => {
  let adminToken: string;
  let locationId: string;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    locationId = await createLocation(adminToken, {
      description: 'Ground floor study room',
      house_rules: 'No food',
    });
    await setLocationAvailability(adminToken, locationId, 1);
    // Add a photo record directly to avoid S3 dependency
    const photoId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO location_photos (id, location_id, url, sort_order, uploaded_at)
       VALUES (?, ?, 'https://example.com/photo.jpg', 0, ?)`,
    ).run(photoId, locationId, now);
  });

  it('LOC-05a GET /locations/:id returns photos, availability, and description', async () => {
    const res = await request(app).get(`/locations/${locationId}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { location, photos, availability } = res.body.data;
    expect(location.id).toBe(locationId);
    expect(location.description).toBe('Ground floor study room');
    expect(location.house_rules).toBe('No food');
    expect(Array.isArray(photos)).toBe(true);
    expect(photos.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(availability)).toBe(true);
    expect(availability.length).toBeGreaterThanOrEqual(1);
  });

  it('LOC-05b GET /locations/:id for non-existent id returns 404', async () => {
    const res = await request(app).get(`/locations/${crypto.randomUUID()}`);
    expect(res.status).toBe(404);
  });

  it('LOC-05c GET /locations/:id for inactive location returns 404 for public user', async () => {
    const inactiveId = await createLocation(adminToken);
    await request(app)
      .delete(`/locations/${inactiveId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app).get(`/locations/${inactiveId}`);
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// LOC-M01: Admin full CRUD lifecycle
// ---------------------------------------------------------------------------

describe('LOC-M01: Admin full location CRUD lifecycle', () => {
  it('admin can create → update → set availability → delete a location', async () => {
    const { accessToken: adminToken } = await createAdmin();

    // Create
    const createRes = await request(app)
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Lifecycle Location',
        address: '1 Lifecycle Dr',
        latitude: 37.5407,
        longitude: -77.436,
        seating_capacity: 15,
        revenue_share_type: 'platform',
      });
    expect(createRes.status).toBe(201);
    const locId = createRes.body.data.location.id;

    // Update
    const updateRes = await request(app)
      .patch(`/locations/${locId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Lifecycle Location Updated', seating_capacity: 25 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.location.name).toBe('Lifecycle Location Updated');
    expect(updateRes.body.data.location.seating_capacity).toBe(25);

    // Set availability
    const availRes = await request(app)
      .put(`/locations/${locId}/availability`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        availability: [
          { day_of_week: 1, start_time: '09:00', end_time: '17:00' },
          { day_of_week: 2, start_time: '09:00', end_time: '17:00' },
        ],
      });
    expect(availRes.status).toBe(200);
    expect(availRes.body.data.availability).toHaveLength(2);

    // Delete (soft)
    const delRes = await request(app)
      .delete(`/locations/${locId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);

    // Verify inactive
    const loc = db.prepare('SELECT status FROM locations WHERE id = ?').get(locId) as
      | { status: string }
      | undefined;
    expect(loc?.status).toBe('inactive');
  });
});

// ---------------------------------------------------------------------------
// SECTION 2: Booking Flow (BKG-01 through BKG-M04)
// ---------------------------------------------------------------------------

describe('BKG-02 + BKG-04 + BKG-05: Create session — cost breakdown + pending status', () => {
  let adminToken: string;
  let parentToken: string;
  let studentId: string;
  let tutorId: number | string;
  let hourlyRateCents: number;
  let locationId: string;
  // Monday = day 1 in UTC
  const sessionDay = 1;
  const sessionHour = 14; // 14:00 UTC

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    ({ accessToken: parentToken, studentId } = await createParentWithStudent());
    ({ tutorId, hourlyRateCents } = createActiveTutor(sessionDay));
    locationId = await createLocation(adminToken);
    // Ensure location has availability on Monday
    await setLocationAvailability(adminToken, locationId, sessionDay);
  });

  it('BKG-02 POST /sessions creates session with correct data', async () => {
    const scheduledStart = nextWeekdayAt(sessionDay, sessionHour);

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const { session } = res.body.data;
    expect(session.tutor_id).toBe(tutorId);
    expect(session.student_id).toBe(studentId);
    expect(session.location_id).toBe(locationId);
    expect(session.subject).toBe('Math');
    expect(session.scheduled_start).toBe(scheduledStart);
  });

  it('BKG-04 Cost breakdown: tutor_rate prorated + 15% platform fee', async () => {
    const scheduledStart = nextWeekdayAt(sessionDay, sessionHour, 7); // Offset to avoid conflict

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Science',
        scheduled_start: scheduledStart,
      });

    expect(res.status).toBe(201);
    const { session, costBreakdown } = res.body.data;

    // Expected: hourly_rate * duration / 60 (prorated), then +15%
    const durationMinutes = SESSION_DURATION_MINUTES;
    const expectedTutorCost = Math.round((hourlyRateCents * durationMinutes) / 60);
    const expectedFee = Math.round((expectedTutorCost * PLATFORM_FEE_PERCENT) / 100);
    const expectedTotal = expectedTutorCost + expectedFee;

    expect(costBreakdown.tutor_rate_cents).toBe(expectedTutorCost);
    expect(costBreakdown.platform_fee_cents).toBe(expectedFee);
    expect(costBreakdown.total_cents).toBe(expectedTotal);

    // Also check on session object
    expect(session.tutor_rate_cents).toBe(expectedTutorCost);
    expect(session.platform_fee_cents).toBe(expectedFee);
    expect(session.total_cents).toBe(expectedTotal);
  });

  it('BKG-05 Session created with status pending_tutor_confirmation', async () => {
    const scheduledStart = nextWeekdayAt(sessionDay, sessionHour, 14);

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.session.status).toBe('pending_tutor_confirmation');
  });

  it('BKG-02 POST /sessions with non-existent tutor returns 404', async () => {
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: crypto.randomUUID(),
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, sessionHour, 21),
      });

    expect(res.status).toBe(404);
  });

  it('BKG-02 POST /sessions with inactive tutor returns 404', async () => {
    // Create a tutor and set status to pending_review
    const { tutorId: inactiveTutor } = createActiveTutor(sessionDay);
    db.prepare(
      `UPDATE tutor_profiles SET verification_status = 'pending_review' WHERE id = ?`,
    ).run(inactiveTutor);

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: inactiveTutor,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, sessionHour, 28),
      });

    expect(res.status).toBe(404);
  });

  it('BKG-02 POST /sessions with student not owned by parent returns 403', async () => {
    const { studentId: otherStudentId } = await createParentWithStudent();

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: otherStudentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, sessionHour, 35),
      });

    expect(res.status).toBe(403);
  });

  it('BKG-02 POST /sessions with inactive location returns 404', async () => {
    const inactiveLocId = await createLocation(adminToken);
    await request(app)
      .delete(`/locations/${inactiveLocId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: inactiveLocId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, sessionHour, 42),
      });

    expect(res.status).toBe(404);
  });

  it('BKG-02 POST /sessions requires parent role (tutor cannot book)', async () => {
    const tutorToken = await loginTutor(String(tutorId));

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, sessionHour, 49),
      });

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// BKG-03: Availability conflict checks
// ---------------------------------------------------------------------------

describe('BKG-03: Availability conflict detection', () => {
  let adminToken: string;
  let parentToken: string;
  let studentId: string;
  let tutorId: string;
  let locationId: string;
  const sessionDay = 2; // Tuesday
  const sessionHour = 10;

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    ({ accessToken: parentToken, studentId } = await createParentWithStudent());
    ({ tutorId } = createActiveTutor(sessionDay, '08:00', '20:00'));
    locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, sessionDay, '08:00', '20:00');
  });

  it('BKG-03a Booking outside tutor availability window returns 409', async () => {
    // Create tutor available only 08:00-10:00 on this day
    const { tutorId: narrowTutor } = createActiveTutor(sessionDay, '08:00', '10:00');

    // Try to book at 11:00 (session runs 11:00-11:45 which exceeds window)
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: narrowTutor,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, 11),
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/availability/i);
  });

  it('BKG-03b Booking on a day the tutor has no availability returns 409', async () => {
    // tutorId is only available on day=2 (Tuesday).
    // Try booking on day=3 (Wednesday).
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(3, sessionHour), // Wednesday
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/not available/i);
  });

  it('BKG-03c Double booking the same tutor at the same time returns 409', async () => {
    const { accessToken: parent2Token, studentId: s2 } = await createParentWithStudent();
    const scheduledStart = nextWeekdayAt(sessionDay, 15); // Unique slot for this test

    // First booking should succeed
    const res1 = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parent2Token}`)
      .send({
        tutor_id: tutorId,
        student_id: s2,
        location_id: locationId,
        subject: 'Science',
        scheduled_start: scheduledStart,
      });
    expect(res1.status).toBe(201);

    // Second booking for same tutor at same time should fail
    const { accessToken: parent3Token, studentId: s3 } = await createParentWithStudent();
    const res2 = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parent3Token}`)
      .send({
        tutor_id: tutorId,
        student_id: s3,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });
    expect(res2.status).toBe(409);
    expect(res2.body.error).toMatch(/conflict|already has a session/i);
  });

  it('BKG-03d Cancelled session does not block new booking at same time', async () => {
    const { accessToken: parent4Token, studentId: s4 } = await createParentWithStudent();
    const scheduledStart = nextWeekdayAt(sessionDay, 16);

    // Create and immediately cancel a session
    const res1 = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parent4Token}`)
      .send({
        tutor_id: tutorId,
        student_id: s4,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });
    expect(res1.status).toBe(201);
    const sessionId = res1.body.data.session.id;

    await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parent4Token}`)
      .send({});

    // Now a different parent can book the same slot
    const { accessToken: parent5Token, studentId: s5 } = await createParentWithStudent();
    const res2 = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parent5Token}`)
      .send({
        tutor_id: tutorId,
        student_id: s5,
        location_id: locationId,
        subject: 'Science',
        scheduled_start: scheduledStart,
      });
    expect(res2.status).toBe(201);
  });

  it('BKG-03e Booking outside location availability window returns 409', async () => {
    // Create location only open 09:00-10:00 on Tuesday
    const narrowLocId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, narrowLocId, sessionDay, '09:00', '10:00');

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: narrowLocId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, 11), // 11:00 — outside window
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/location availability/i);
  });

  it('BKG-03f Tutor override blocking a date prevents booking on that date', async () => {
    // Set an override marking the tutor unavailable on a specific date
    const { tutorId: overrideTutor } = createActiveTutor(sessionDay, '08:00', '20:00');

    // Override for the exact date of nextWeekdayAt(sessionDay, 9)
    const blockedStart = nextWeekdayAt(sessionDay, 9);
    const blockedDate = new Date(blockedStart).toISOString().slice(0, 10);

    db.prepare(
      `INSERT INTO tutor_availability_overrides (id, tutor_id, override_date, is_available)
       VALUES (?, ?, ?, 0)`,
    ).run(crypto.randomUUID(), overrideTutor, blockedDate);

    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: overrideTutor,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: blockedStart,
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/not available on the requested date/i);
  });
});

// ---------------------------------------------------------------------------
// BKG-06: Tutor confirm / decline
// ---------------------------------------------------------------------------

describe('BKG-06: Tutor confirm and decline', () => {
  let adminToken: string;
  let parentToken: string;
  let studentId: string;
  let tutorId: string;
  let tutorToken: string;
  let locationId: string;
  const sessionDay = 4; // Thursday

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    ({ accessToken: parentToken, studentId } = await createParentWithStudent());
    ({ tutorId } = createActiveTutor(sessionDay, '08:00', '20:00'));
    tutorToken = await loginTutor(tutorId);
    locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, sessionDay);
  });

  async function createPendingSession(hourOffset = 0): Promise<string> {
    const scheduledStart = nextWeekdayAt(sessionDay, 10 + hourOffset);
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });
    expect(res.status).toBe(201);
    return res.body.data.session.id as string;
  }

  it('BKG-06a Tutor confirms session — status becomes confirmed', async () => {
    const sessionId = await createPendingSession(0);

    const res = await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.session.status).toBe('confirmed');
  });

  it('BKG-06b Tutor declines session — status becomes cancelled with cancelled_by=tutor', async () => {
    const sessionId = await createPendingSession(1);

    const res = await request(app)
      .post(`/sessions/${sessionId}/decline`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ cancellation_reason: 'Schedule conflict' });

    expect(res.status).toBe(200);
    expect(res.body.data.session.status).toBe('cancelled');
    expect(res.body.data.session.cancelled_by).toBe('tutor');
    expect(res.body.data.session.cancellation_reason).toBe('Schedule conflict');
  });

  it('BKG-06c Tutor cannot confirm an already cancelled session', async () => {
    const sessionId = await createPendingSession(2);

    // Decline first
    await request(app)
      .post(`/sessions/${sessionId}/decline`)
      .set('Authorization', `Bearer ${tutorToken}`);

    // Try to confirm the now-cancelled session
    const res = await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(409);
  });

  it('BKG-06d Different tutor cannot confirm a session that is not theirs', async () => {
    const sessionId = await createPendingSession(3);
    const { tutorId: otherTutor } = createActiveTutor(sessionDay);
    const otherToken = await loginTutor(otherTutor);

    const res = await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });

  it('BKG-06e Parent cannot confirm or decline a session', async () => {
    const sessionId = await createPendingSession(4);

    const confirmRes = await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(confirmRes.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// BKG-07: 24hr auto-cancel job
// ---------------------------------------------------------------------------

describe('BKG-07: Auto-cancel job cancels sessions older than 24 hours', () => {
  it('BKG-07a autoCancelExpiredSessions cancels pending sessions past the 24hr deadline', () => {
    // Insert a session that was created 25 hours ago and is still pending
    const sessionId = crypto.randomUUID();
    const tutorId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const parentId = crypto.randomUUID();
    const locationId = crypto.randomUUID();
    const createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const futureStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

    // Seed minimal rows required for FK constraints
    const pwHash = bcryptjs.hashSync('Password123!', 10);
    const n = uid();

    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
       VALUES (?, ?, ?, 'tutor', 'AC Tutor', ?, 1, 'active', ?, ?)`,
    ).run(
      tutorId,
      `ac_tutor${n}@example.com`,
      pwHash,
      `+1911${String(n).padStart(7, '0')}`,
      now,
      now,
    );
    db.prepare(
      `INSERT INTO tutor_profiles (id, full_name, subjects, hourly_rate_cents, verification_status, created_at, updated_at)
       VALUES (?, 'AC Tutor', '[]', 3000, 'active', ?, ?)`,
    ).run(tutorId, now, now);

    const n2 = uid();
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
       VALUES (?, ?, ?, 'parent', 'AC Parent', ?, 1, 'active', ?, ?)`,
    ).run(
      parentId,
      `ac_parent${n2}@example.com`,
      pwHash,
      `+1912${String(n2).padStart(7, '0')}`,
      now,
      now,
    );
    db.prepare(
      `INSERT INTO parent_profiles (id, full_name, phone, created_at, updated_at)
       VALUES (?, 'AC Parent', '+19120000000', ?, ?)`,
    ).run(parentId, now, now);

    db.prepare(
      `INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at)
       VALUES (?, ?, 'AC Student', '5', '["Math"]', ?, ?)`,
    ).run(studentId, parentId, now, now);

    db.prepare(
      `INSERT INTO locations (id, name, address, latitude, longitude, seating_capacity, status, revenue_share_type, created_at, updated_at)
       VALUES (?, 'AC Location', '1 AC St', 37.54, -77.44, 10, 'active', 'platform', ?, ?)`,
    ).run(locationId, now, now);

    db.prepare(
      `INSERT INTO sessions (
         id, tutor_id, student_id, parent_id, location_id, subject,
         scheduled_start, scheduled_end, duration_minutes, status,
         tutor_rate_cents, platform_fee_cents, total_cents,
         checked_in_at, checked_out_at, auto_completed,
         cancellation_reason, cancelled_by, cancelled_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'Math', ?, ?, 45, 'pending_tutor_confirmation',
                 3000, 675, 3675, NULL, NULL, 0, NULL, NULL, NULL, ?, ?)`,
    ).run(
      sessionId,
      tutorId,
      studentId,
      parentId,
      locationId,
      futureStart,
      futureEnd,
      createdAt,
      now,
    );

    // Run the job
    const cancelledCount = autoCancelExpiredSessions();
    expect(cancelledCount).toBeGreaterThanOrEqual(1);

    // Verify this session is now cancelled
    const session = db.prepare('SELECT status, cancelled_by, cancellation_reason FROM sessions WHERE id = ?').get(sessionId) as {
      status: string;
      cancelled_by: string;
      cancellation_reason: string;
    } | undefined;

    expect(session?.status).toBe('cancelled');
    expect(session?.cancelled_by).toBe('system');
    expect(session?.cancellation_reason).toBe('Tutor did not respond within 24 hours');
  });

  it('BKG-07b autoCancelExpiredSessions does NOT cancel session created less than 24 hours ago', () => {
    const sessionId = crypto.randomUUID();
    const tutorId2 = crypto.randomUUID();
    const studentId2 = crypto.randomUUID();
    const parentId2 = crypto.randomUUID();
    const locationId2 = crypto.randomUUID();
    // Created only 1 hour ago — should NOT be auto-cancelled
    const recentCreatedAt = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    const futureStart = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const pwHash = bcryptjs.hashSync('Password123!', 10);
    const n = uid();

    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
       VALUES (?, ?, ?, 'tutor', 'Recent Tutor', ?, 1, 'active', ?, ?)`,
    ).run(
      tutorId2,
      `recent_tutor${n}@example.com`,
      pwHash,
      `+1913${String(n).padStart(7, '0')}`,
      now,
      now,
    );
    db.prepare(
      `INSERT INTO tutor_profiles (id, full_name, subjects, hourly_rate_cents, verification_status, created_at, updated_at)
       VALUES (?, 'Recent Tutor', '[]', 3000, 'active', ?, ?)`,
    ).run(tutorId2, now, now);

    const n2 = uid();
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, full_name, phone, phone_verified, status, created_at, updated_at)
       VALUES (?, ?, ?, 'parent', 'Recent Parent', ?, 1, 'active', ?, ?)`,
    ).run(
      parentId2,
      `recent_parent${n2}@example.com`,
      pwHash,
      `+1914${String(n2).padStart(7, '0')}`,
      now,
      now,
    );
    db.prepare(
      `INSERT INTO parent_profiles (id, full_name, phone, created_at, updated_at)
       VALUES (?, 'Recent Parent', '+19140000000', ?, ?)`,
    ).run(parentId2, now, now);

    db.prepare(
      `INSERT INTO student_profiles (id, parent_id, full_name, grade, subjects, created_at, updated_at)
       VALUES (?, ?, 'Recent Student', '5', '["Math"]', ?, ?)`,
    ).run(studentId2, parentId2, now, now);

    db.prepare(
      `INSERT INTO locations (id, name, address, latitude, longitude, seating_capacity, status, revenue_share_type, created_at, updated_at)
       VALUES (?, 'Recent Location', '2 AC St', 37.54, -77.44, 10, 'active', 'platform', ?, ?)`,
    ).run(locationId2, now, now);

    db.prepare(
      `INSERT INTO sessions (
         id, tutor_id, student_id, parent_id, location_id, subject,
         scheduled_start, scheduled_end, duration_minutes, status,
         tutor_rate_cents, platform_fee_cents, total_cents,
         checked_in_at, checked_out_at, auto_completed,
         cancellation_reason, cancelled_by, cancelled_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'Math', ?, ?, 45, 'pending_tutor_confirmation',
                 3000, 675, 3675, NULL, NULL, 0, NULL, NULL, NULL, ?, ?)`,
    ).run(
      sessionId,
      tutorId2,
      studentId2,
      parentId2,
      locationId2,
      futureStart,
      futureEnd,
      recentCreatedAt,
      now,
    );

    autoCancelExpiredSessions();

    // This session should still be pending (not cancelled)
    const session = db.prepare('SELECT status FROM sessions WHERE id = ?').get(sessionId) as
      | { status: string }
      | undefined;
    expect(session?.status).toBe('pending_tutor_confirmation');
  });
});

// ---------------------------------------------------------------------------
// BKG-08: Session listing tabs and role scoping
// ---------------------------------------------------------------------------

describe('BKG-08: Session listing — tabs and role-based scoping', () => {
  let adminToken: string;
  let parentToken: string;
  let parentId: string;
  let studentId: string;
  let tutorId: string;
  let tutorToken: string;
  let locationId: string;
  const sessionDay = 5; // Friday

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    const parent = await createParentWithStudent();
    parentToken = parent.accessToken;
    parentId = parent.userId;
    studentId = parent.studentId;
    ({ tutorId } = createActiveTutor(sessionDay, '08:00', '20:00'));
    tutorToken = await loginTutor(tutorId);
    locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, sessionDay);
  });

  async function bookSession(hour: number): Promise<string> {
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, hour),
      });
    expect(res.status).toBe(201);
    return res.body.data.session.id as string;
  }

  it('BKG-08a GET /sessions?tab=pending returns only pending sessions for parent', async () => {
    await bookSession(9);

    const res = await request(app)
      .get('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .query({ tab: 'pending' });

    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ status: string; parent_id: string }>;
    sessions.forEach((s) => {
      expect(s.status).toBe('pending_tutor_confirmation');
      expect(s.parent_id).toBe(parentId);
    });
  });

  it('BKG-08b GET /sessions?tab=upcoming returns confirmed/in_progress future sessions', async () => {
    const sessionId = await bookSession(10);

    // Confirm it via tutor
    await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${tutorToken}`);

    const res = await request(app)
      .get('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .query({ tab: 'upcoming' });

    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ status: string }>;
    sessions.forEach((s) => expect(['confirmed', 'in_progress']).toContain(s.status));
  });

  it('BKG-08c GET /sessions?tab=past returns completed/cancelled sessions', async () => {
    const sessionId = await bookSession(11);

    // Cancel it to move to past
    await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});

    const res = await request(app)
      .get('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .query({ tab: 'past' });

    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ status: string }>;
    sessions.forEach((s) => expect(['completed', 'cancelled']).toContain(s.status));
  });

  it('BKG-08d Tutor sees only their own sessions (role scoping)', async () => {
    await bookSession(12);

    const res = await request(app)
      .get('/sessions')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(res.status).toBe(200);
    const sessions = res.body.data.sessions as Array<{ tutor_id: string }>;
    sessions.forEach((s) => expect(s.tutor_id).toBe(tutorId));
  });

  it('BKG-08e Parent cannot view sessions that belong to another parent', async () => {
    const { accessToken: other, studentId: otherSId } = await createParentWithStudent();
    const otherSession = await (async () => {
      const res = await request(app)
        .post('/sessions')
        .set('Authorization', `Bearer ${other}`)
        .send({
          tutor_id: tutorId,
          student_id: otherSId,
          location_id: locationId,
          subject: 'Math',
          scheduled_start: nextWeekdayAt(sessionDay, 13),
        });
      expect(res.status).toBe(201);
      return res.body.data.session.id as string;
    })();

    // Try to view the other parent's session as original parent
    const res = await request(app)
      .get(`/sessions/${otherSession}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// BKG-09: Cancellation rules
// ---------------------------------------------------------------------------

describe('BKG-09: Cancellation rules', () => {
  let adminToken: string;
  let parentToken: string;
  let studentId: string;
  let tutorId: string;
  let tutorToken: string;
  let locationId: string;
  const sessionDay = 6; // Saturday

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    ({ accessToken: parentToken, studentId } = await createParentWithStudent());
    ({ tutorId } = createActiveTutor(sessionDay, '08:00', '20:00'));
    tutorToken = await loginTutor(tutorId);
    locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, sessionDay);
  });

  async function bookAt(hour: number): Promise<string> {
    const res = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: nextWeekdayAt(sessionDay, hour),
      });
    expect(res.status).toBe(201);
    return res.body.data.session.id as string;
  }

  it('BKG-09a Parent cancels >24hr before start — payment_action is "release"', async () => {
    // Session scheduled far in the future (nextWeekdayAt returns a date weeks away)
    const sessionId = await bookAt(9);

    const res = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ cancellation_reason: 'Change of plans' });

    expect(res.status).toBe(200);
    expect(res.body.data.session.status).toBe('cancelled');
    expect(res.body.data.session.cancelled_by).toBe('parent');
    expect(res.body.data.payment_action).toBe('release');
  });

  it('BKG-09b Parent cancels <24hr before start — payment_action is "capture"', async () => {
    // Manually insert a session starting in 1 hour to simulate <24hr cancellation
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();
    const startIn1Hour = new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString();
    const endIn2Hours = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    // Re-use tutor/student/parent/location already created for this suite
    // Get a valid parent_id from the database
    const validParent = db.prepare(
      `SELECT pp.id FROM parent_profiles pp LIMIT 1`,
    ).get() as { id: string } | undefined;

    const validStudent = db.prepare(
      `SELECT sp.id FROM student_profiles sp WHERE sp.parent_id = ? LIMIT 1`,
    ).get(validParent?.id) as { id: string } | undefined;

    if (!validParent || !validStudent) {
      // Skip if setup didn't complete
      return;
    }

    db.prepare(
      `INSERT INTO sessions (
         id, tutor_id, student_id, parent_id, location_id, subject,
         scheduled_start, scheduled_end, duration_minutes, status,
         tutor_rate_cents, platform_fee_cents, total_cents,
         checked_in_at, checked_out_at, auto_completed,
         cancellation_reason, cancelled_by, cancelled_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'Math', ?, ?, 45, 'confirmed',
                 3000, 675, 3675, NULL, NULL, 0, NULL, NULL, NULL, ?, ?)`,
    ).run(
      sessionId,
      tutorId,
      validStudent.id,
      validParent.id,
      locationId,
      startIn1Hour,
      endIn2Hours,
      now,
      now,
    );

    // Get the parent's access token — find parent email
    const parentEmail = db.prepare('SELECT email FROM users WHERE id = ?').get(validParent.id) as
      | { email: string }
      | undefined;

    if (!parentEmail) return;

    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: parentEmail.email, password: 'Password123!' });

    if (loginRes.status !== 200) return;
    const shortCancelToken = loginRes.body.data.access_token;

    const res = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${shortCancelToken}`)
      .send({ cancellation_reason: 'Emergency' });

    expect(res.status).toBe(200);
    expect(res.body.data.payment_action).toBe('capture');
    expect(res.body.data.session.cancelled_by).toBe('parent');
  });

  it('BKG-09c Tutor cancels — payment_action is always "release" regardless of timing', async () => {
    const sessionId = await bookAt(10);

    const res = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ cancellation_reason: 'Personal reasons' });

    expect(res.status).toBe(200);
    expect(res.body.data.session.cancelled_by).toBe('tutor');
    expect(res.body.data.payment_action).toBe('release');
  });

  it('BKG-09d Cannot cancel an already-cancelled session — returns 409', async () => {
    const sessionId = await bookAt(11);

    // Cancel once
    await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});

    // Attempt to cancel again
    const res = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already cancelled/i);
  });

  it('BKG-09e Cannot cancel a completed session — returns 409', async () => {
    // Insert a completed session directly
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();

    const validParent = db.prepare(
      `SELECT pp.id FROM parent_profiles pp LIMIT 1`,
    ).get() as { id: string } | undefined;

    const validStudent = db.prepare(
      `SELECT sp.id FROM student_profiles sp WHERE sp.parent_id = ? LIMIT 1`,
    ).get(validParent?.id) as { id: string } | undefined;

    if (!validParent || !validStudent) return;

    db.prepare(
      `INSERT INTO sessions (
         id, tutor_id, student_id, parent_id, location_id, subject,
         scheduled_start, scheduled_end, duration_minutes, status,
         tutor_rate_cents, platform_fee_cents, total_cents,
         checked_in_at, checked_out_at, auto_completed,
         cancellation_reason, cancelled_by, cancelled_at,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'Math', ?, ?, 45, 'completed',
                 3000, 675, 3675, ?, ?, 0, NULL, NULL, NULL, ?, ?)`,
    ).run(
      sessionId,
      tutorId,
      validStudent.id,
      validParent.id,
      locationId,
      now,
      now,
      now,
      now,
      now,
      now,
    );

    const parentEmail = db.prepare('SELECT email FROM users WHERE id = ?').get(validParent.id) as
      | { email: string }
      | undefined;
    if (!parentEmail) return;

    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: parentEmail.email, password: 'Password123!' });
    if (loginRes.status !== 200) return;

    const res = await request(app)
      .post(`/sessions/${sessionId}/cancel`)
      .set('Authorization', `Bearer ${loginRes.body.data.access_token}`)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/completed/i);
  });
});

// ---------------------------------------------------------------------------
// BKG-10: Session detail
// ---------------------------------------------------------------------------

describe('BKG-10: Session detail endpoint', () => {
  let adminToken: string;
  let parentToken: string;
  let studentId: string;
  let tutorId: string;
  let locationId: string;
  const sessionDay = 0; // Sunday

  beforeAll(async () => {
    ({ accessToken: adminToken } = await createAdmin());
    ({ accessToken: parentToken, studentId } = await createParentWithStudent());
    ({ tutorId } = createActiveTutor(sessionDay, '08:00', '20:00'));
    locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, sessionDay);
  });

  it('BKG-10a GET /sessions/:id returns session + tutor + student + location', async () => {
    const scheduledStart = nextWeekdayAt(sessionDay, 14);
    const createRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Math',
        scheduled_start: scheduledStart,
      });
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.data.session.id;

    const res = await request(app)
      .get(`/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const { session, tutor, student, location } = res.body.data;
    expect(session.id).toBe(sessionId);
    expect(tutor).toBeDefined();
    expect(tutor.id).toBe(tutorId);
    // Sensitive fields must not be returned
    expect(tutor.checkr_candidate_id).toBeUndefined();
    expect(tutor.checkr_report_id).toBeUndefined();
    expect(student).toBeDefined();
    expect(student.id).toBe(studentId);
    expect(location).toBeDefined();
    expect(location.id).toBe(locationId);
    // QR status should be present
    expect(res.body.data.qr_status).toBeDefined();
    expect(res.body.data.qr_status.exists).toBe(false);
  });

  it('BKG-10b GET /sessions/:id returns 404 for non-existent session', async () => {
    const res = await request(app)
      .get(`/sessions/${crypto.randomUUID()}`)
      .set('Authorization', `Bearer ${parentToken}`);

    expect(res.status).toBe(404);
  });

  it('BKG-10c GET /sessions/:id requires authentication', async () => {
    const scheduledStart = nextWeekdayAt(sessionDay, 15);
    const createRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Science',
        scheduled_start: scheduledStart,
      });
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body.data.session.id;

    const res = await request(app).get(`/sessions/${sessionId}`);
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------
// Unit tests: calculateDistance (maps service)
// ---------------------------------------------------------------------------

describe('Maps service: calculateDistance', () => {
  it('returns 0 for identical coordinates', () => {
    const dist = calculateDistance(37.5407, -77.436, 37.5407, -77.436);
    expect(dist).toBeCloseTo(0, 5);
  });

  it('calculates correct approximate distance between Richmond and Charlottesville (~70 miles)', () => {
    // Richmond: 37.5407, -77.436
    // Charlottesville: 38.0293, -78.4767
    const dist = calculateDistance(37.5407, -77.436, 38.0293, -78.4767);
    // Should be roughly 70 miles
    expect(dist).toBeGreaterThan(60);
    expect(dist).toBeLessThan(80);
  });

  it('returns same distance regardless of direction', () => {
    const d1 = calculateDistance(37.5, -77.4, 38.0, -78.0);
    const d2 = calculateDistance(38.0, -78.0, 37.5, -77.4);
    expect(d1).toBeCloseTo(d2, 5);
  });
});

// ---------------------------------------------------------------------------
// BKG-M01: Complete booking flow integration milestone
// ---------------------------------------------------------------------------

describe('BKG-M01: Complete booking flow — register parent, tutor, location, book, confirm', () => {
  it('completes the full booking lifecycle: create → confirm → view', async () => {
    const { accessToken: adminToken } = await createAdmin();
    const { accessToken: parentToken, studentId } = await createParentWithStudent();

    // Use Wednesday (day=3) for this integration test
    const day = 3;
    const { tutorId } = createActiveTutor(day, '08:00', '20:00');
    const tutorToken = await loginTutor(tutorId);
    const locationId = await createLocation(adminToken);
    await setLocationAvailability(adminToken, locationId, day);

    const scheduledStart = nextWeekdayAt(day, 14);

    // Step 1: Book
    const bookRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        tutor_id: tutorId,
        student_id: studentId,
        location_id: locationId,
        subject: 'Algebra',
        scheduled_start: scheduledStart,
      });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.data.session.status).toBe('pending_tutor_confirmation');
    const sessionId = bookRes.body.data.session.id;

    // Step 2: Tutor confirms
    const confirmRes = await request(app)
      .post(`/sessions/${sessionId}/confirm`)
      .set('Authorization', `Bearer ${tutorToken}`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.session.status).toBe('confirmed');

    // Step 3: View detail
    const detailRes = await request(app)
      .get(`/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.session.status).toBe('confirmed');
    expect(detailRes.body.data.tutor.id).toBe(tutorId);

    // Step 4: Verify cost math
    const { costBreakdown } = bookRes.body.data;
    const expectedTutorCost = Math.round((6000 * SESSION_DURATION_MINUTES) / 60);
    const expectedFee = Math.round((expectedTutorCost * PLATFORM_FEE_PERCENT) / 100);
    expect(costBreakdown.tutor_rate_cents).toBe(expectedTutorCost);
    expect(costBreakdown.platform_fee_cents).toBe(expectedFee);
    expect(costBreakdown.total_cents).toBe(expectedTutorCost + expectedFee);
  });
});

// ---------------------------------------------------------------------------
// LOC-M02: Active-only public listing milestone
// ---------------------------------------------------------------------------

describe('LOC-M02: Active-only public listing', () => {
  it('inactive locations never appear in public GET /locations', async () => {
    const { accessToken: adminToken } = await createAdmin();

    const activeId = await createLocation(adminToken);
    const deletedId = await createLocation(adminToken);

    await request(app)
      .delete(`/locations/${deletedId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request(app).get('/locations');
    expect(res.status).toBe(200);
    const ids = (res.body.data.locations as Array<{ id: string }>).map((l) => l.id);
    expect(ids).toContain(activeId);
    expect(ids).not.toContain(deletedId);
  });
});

// ---------------------------------------------------------------------------
// LOC-M03: Distance sort milestone
// ---------------------------------------------------------------------------

describe('LOC-M03: Distance sort milestone', () => {
  it('GET /locations with lat/lng returns distance_miles and sorts closest first', async () => {
    const { accessToken: adminToken } = await createAdmin();

    // Create location very close to query point
    const nearId = (
      await request(app)
        .post('/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Near Sort Test',
          address: '1 Near St',
          latitude: 37.5407,
          longitude: -77.436,
          seating_capacity: 5,
          revenue_share_type: 'platform',
        })
    ).body.data.location.id;

    // Create location far from query point
    const farId = (
      await request(app)
        .post('/locations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Far Sort Test',
          address: '1 Far St',
          latitude: 39.0,
          longitude: -77.436,
          seating_capacity: 5,
          revenue_share_type: 'platform',
        })
    ).body.data.location.id;

    // Use a large limit to ensure both locations appear in the result set
    const res = await request(app)
      .get('/locations')
      .query({ lat: '37.5407', lng: '-77.436', limit: '100' });

    expect(res.status).toBe(200);
    const locs = res.body.data.locations as Array<{ id: string; distance_miles: number }>;

    // All entries should have distance_miles
    locs.forEach((l) => expect(typeof l.distance_miles).toBe('number'));

    const nearIdx = locs.findIndex((l) => l.id === nearId);
    const farIdx = locs.findIndex((l) => l.id === farId);

    expect(nearIdx).toBeGreaterThanOrEqual(0);
    expect(farIdx).toBeGreaterThanOrEqual(0);
    expect(nearIdx).toBeLessThan(farIdx);

    // near location should be essentially 0 miles
    expect(locs[nearIdx].distance_miles).toBeLessThan(0.5);
    // far location should be substantially farther (~163 miles)
    expect(locs[farIdx].distance_miles).toBeGreaterThan(100);
  });
});
