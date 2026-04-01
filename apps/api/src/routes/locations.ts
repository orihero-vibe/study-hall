import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import db from '../db.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { logAdminAction } from '../utils/auditLog.js';
import { geocodeAddress, calculateDistance } from '../services/maps.js';
import { generateUploadUrl } from '../services/s3.js';
import {
  createLocationSchema,
  updateLocationSchema,
} from '@studyhall/shared';
import type {
  Location,
  LocationPhoto,
  LocationAvailability,
} from '@studyhall/shared';

const router = Router();

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function getLocationPhotos(locationId: string): LocationPhoto[] {
  return db
    .prepare(
      'SELECT * FROM location_photos WHERE location_id = ? ORDER BY sort_order ASC, uploaded_at ASC',
    )
    .all(locationId) as LocationPhoto[];
}

function getLocationAvailability(locationId: string): LocationAvailability[] {
  return db
    .prepare(
      'SELECT * FROM location_availability WHERE location_id = ? ORDER BY day_of_week ASC, start_time ASC',
    )
    .all(locationId) as LocationAvailability[];
}

// ---------------------------------------------------------------------------
// Validation schemas for sub-routes not in shared package
// ---------------------------------------------------------------------------

const revenueShareSchema = z.object({
  revenue_share_type: z.enum(['platform', 'split']),
  stripe_account_id: z.string().min(1).optional(),
});

const photoUploadSchema = z.object({
  content_type: z
    .string()
    .regex(/^image\/(jpeg|jpg|png|webp)$/, 'content_type must be image/jpeg, image/png, or image/webp'),
  sort_order: z.number().int().min(0).optional().default(0),
});

// ---------------------------------------------------------------------------
// POST /locations — Admin: create location
// ---------------------------------------------------------------------------

router.post(
  '/',
  authenticate,
  requireRole('admin'),
  validate(createLocationSchema),
  async (req: Request, res: Response): Promise<void> => {
    const input = req.body as z.infer<typeof createLocationSchema>;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    // Use provided coordinates directly — schema already validates lat/lng bounds.
    // Geocoding is available if address needs to be resolved, but the schema
    // requires explicit lat/lng so the client must supply them.
    // Re-geocode only if both coordinates are at the default zero value (not supplied
    // meaningfully), which cannot happen given the schema min/max constraints —
    // so we always trust the provided values and optionally supplement with geocoding
    // when the caller omits explicit coords (the schema marks them required so this
    // path is unreachable; keep the geocode call available for PATCH re-geocoding).
    const latitude = input.latitude;
    const longitude = input.longitude;

    db.prepare(
      `INSERT INTO locations
         (id, name, address, latitude, longitude, description, house_rules,
          seating_capacity, status, revenue_share_type, stripe_account_id,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, NULL, ?, ?)`,
    ).run(
      id,
      input.name,
      input.address,
      latitude,
      longitude,
      input.description ?? null,
      input.house_rules ?? null,
      input.seating_capacity,
      input.revenue_share_type,
      now,
      now,
    );

    const location = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location;

    logAdminAction(
      req.user!.id,
      'CREATE_LOCATION',
      'location',
      id,
      { name: input.name, address: input.address },
      req.ip,
    );

    res.status(201).json({ success: true, data: { location } });
  },
);

// ---------------------------------------------------------------------------
// PATCH /locations/:id — Admin: update location
// ---------------------------------------------------------------------------

router.patch(
  '/:id',
  authenticate,
  requireRole('admin'),
  validate(updateLocationSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const input = req.body as z.infer<typeof updateLocationSchema>;

    const existing = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Location not found' });
      return;
    }

    // Re-geocode if address changed and no explicit new coordinates provided
    let newLatitude = input.latitude ?? existing.latitude;
    let newLongitude = input.longitude ?? existing.longitude;

    if (
      input.address &&
      input.address !== existing.address &&
      input.latitude === undefined &&
      input.longitude === undefined
    ) {
      try {
        const coords = await geocodeAddress(input.address);
        newLatitude = coords.latitude;
        newLongitude = coords.longitude;
      } catch (err) {
        console.error('[locations] geocoding failed during update:', err);
        // Non-fatal: keep existing coordinates
      }
    }

    const now = new Date().toISOString();

    db.prepare(
      `UPDATE locations SET
         name               = ?,
         address            = ?,
         latitude           = ?,
         longitude          = ?,
         description        = ?,
         house_rules        = ?,
         seating_capacity   = ?,
         revenue_share_type = ?,
         updated_at         = ?
       WHERE id = ?`,
    ).run(
      input.name ?? existing.name,
      input.address ?? existing.address,
      newLatitude,
      newLongitude,
      input.description !== undefined ? input.description : existing.description,
      input.house_rules !== undefined ? input.house_rules : existing.house_rules,
      input.seating_capacity ?? existing.seating_capacity,
      input.revenue_share_type ?? existing.revenue_share_type,
      now,
      id,
    );

    const updated = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location;

    logAdminAction(
      req.user!.id,
      'UPDATE_LOCATION',
      'location',
      id,
      { before: existing, after: updated },
      req.ip,
    );

    res.json({ success: true, data: { location: updated } });
  },
);

// ---------------------------------------------------------------------------
// DELETE /locations/:id — Admin: soft delete (set status='inactive')
// ---------------------------------------------------------------------------

router.delete(
  '/:id',
  authenticate,
  requireRole('admin'),
  (req: Request, res: Response): void => {
    const { id } = req.params;

    const existing = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Location not found' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE locations SET status = 'inactive', updated_at = ? WHERE id = ?",
    ).run(now, id);

    logAdminAction(
      req.user!.id,
      'DELETE_LOCATION',
      'location',
      id,
      { name: existing.name },
      req.ip,
    );

    res.json({ success: true, data: { message: 'Location deactivated' } });
  },
);

// ---------------------------------------------------------------------------
// POST /locations/:id/photos — Admin: generate S3 upload URL + create record
// ---------------------------------------------------------------------------

router.post(
  '/:id/photos',
  authenticate,
  requireRole('admin'),
  validate(photoUploadSchema),
  async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params;
    const { content_type, sort_order } = req.body as z.infer<typeof photoUploadSchema>;

    const existing = db
      .prepare('SELECT id FROM locations WHERE id = ?')
      .get(id) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Location not found' });
      return;
    }

    const photoId = crypto.randomUUID();
    const ext = content_type.split('/')[1].replace('jpeg', 'jpg');
    const s3Key = `locations/${id}/photos/${photoId}.${ext}`;
    const mediaBucket = process.env.S3_BUCKET_MEDIA ?? 'studyhall-media';

    const uploadUrl = await generateUploadUrl(mediaBucket, s3Key, content_type);

    // Derive the public URL from the S3 key
    const publicUrl = `https://${mediaBucket}.s3.amazonaws.com/${s3Key}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO location_photos (id, location_id, url, sort_order, uploaded_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(photoId, id, publicUrl, sort_order, now);

    const photo = db
      .prepare('SELECT * FROM location_photos WHERE id = ?')
      .get(photoId) as LocationPhoto;

    res.status(201).json({ success: true, data: { uploadUrl, photo } });
  },
);

// ---------------------------------------------------------------------------
// PUT /locations/:id/availability — Admin: replace availability grid
// ---------------------------------------------------------------------------

const setAvailabilityBodySchema = z.object({
  availability: z.array(
    z.object({
      day_of_week: z.number().int().min(0).max(6),
      start_time: z.string().regex(/^\d{2}:\d{2}$/),
      end_time: z.string().regex(/^\d{2}:\d{2}$/),
    }),
  ),
});

router.put(
  '/:id/availability',
  authenticate,
  requireRole('admin'),
  validate(setAvailabilityBodySchema),
  (req: Request, res: Response): void => {
    const { id } = req.params;
    const { availability } = req.body as z.infer<typeof setAvailabilityBodySchema>;

    const existing = db
      .prepare('SELECT id FROM locations WHERE id = ?')
      .get(id) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Location not found' });
      return;
    }

    const replaceAvailability = db.transaction(() => {
      db.prepare('DELETE FROM location_availability WHERE location_id = ?').run(id);

      const insert = db.prepare(
        `INSERT INTO location_availability (id, location_id, day_of_week, start_time, end_time)
         VALUES (?, ?, ?, ?, ?)`,
      );

      for (const slot of availability) {
        insert.run(
          crypto.randomUUID(),
          id,
          slot.day_of_week,
          slot.start_time,
          slot.end_time,
        );
      }
    });

    replaceAvailability();

    const slots = getLocationAvailability(id);
    res.json({ success: true, data: { availability: slots } });
  },
);

// ---------------------------------------------------------------------------
// PATCH /locations/:id/revenue-share — Admin: configure revenue share
// ---------------------------------------------------------------------------

router.patch(
  '/:id/revenue-share',
  authenticate,
  requireRole('admin'),
  validate(revenueShareSchema),
  (req: Request, res: Response): void => {
    const { id } = req.params;
    const { revenue_share_type, stripe_account_id } = req.body as z.infer<
      typeof revenueShareSchema
    >;

    const existing = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location | undefined;

    if (!existing) {
      res.status(404).json({ success: false, error: 'Location not found' });
      return;
    }

    if (revenue_share_type === 'split' && !stripe_account_id) {
      res.status(400).json({
        success: false,
        error: 'stripe_account_id is required when revenue_share_type is "split"',
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE locations
       SET revenue_share_type = ?, stripe_account_id = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      revenue_share_type,
      revenue_share_type === 'split' ? (stripe_account_id ?? null) : null,
      now,
      id,
    );

    const updated = db
      .prepare('SELECT * FROM locations WHERE id = ?')
      .get(id) as Location;

    logAdminAction(
      req.user!.id,
      'UPDATE_LOCATION_REVENUE_SHARE',
      'location',
      id,
      {
        before: {
          revenue_share_type: existing.revenue_share_type,
          stripe_account_id: existing.stripe_account_id,
        },
        after: {
          revenue_share_type: updated.revenue_share_type,
          stripe_account_id: updated.stripe_account_id,
        },
      },
      req.ip,
    );

    res.json({ success: true, data: { location: updated } });
  },
);

// ---------------------------------------------------------------------------
// GET /locations — Public: list active locations with optional distance sort
// ---------------------------------------------------------------------------

router.get('/', optionalAuth, (req: Request, res: Response): void => {
  const {
    lat,
    lng,
    day_of_week,
    time,
    page: pageRaw,
    limit: limitRaw,
  } = req.query as Record<string, string | undefined>;

  const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(limitRaw ?? '20', 10) || 20));
  const offset = (page - 1) * limit;

  const isAdmin = req.user?.role === 'admin';

  // Build base query — admins see all, everyone else only active
  let whereClause = isAdmin ? '' : "WHERE l.status = 'active'";

  // Availability filter: both day_of_week and time must be provided together
  const hasAvailFilter =
    day_of_week !== undefined && time !== undefined;

  if (hasAvailFilter) {
    const dayNum = parseInt(day_of_week!, 10);
    if (isNaN(dayNum) || dayNum < 0 || dayNum > 6) {
      res.status(400).json({ success: false, error: 'day_of_week must be 0-6' });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(time!)) {
      res.status(400).json({ success: false, error: 'time must be HH:MM' });
      return;
    }
  }

  let baseQuery: string;
  let countQuery: string;
  const queryParams: (string | number)[] = [];
  const countParams: (string | number)[] = [];

  if (hasAvailFilter) {
    const dayNum = parseInt(day_of_week!, 10);
    const avJoin = `
      INNER JOIN location_availability la
        ON la.location_id = l.id
       AND la.day_of_week = ?
       AND la.start_time <= ?
       AND la.end_time   >= ?`;

    baseQuery = `SELECT l.* FROM locations l ${avJoin} ${whereClause}`;
    countQuery = `SELECT COUNT(*) as total FROM locations l ${avJoin} ${whereClause}`;
    queryParams.push(dayNum, time!, time!);
    countParams.push(dayNum, time!, time!);
  } else {
    baseQuery = `SELECT l.* FROM locations l ${whereClause}`;
    countQuery = `SELECT COUNT(*) as total FROM locations l ${whereClause}`;
  }

  const totalRow = db.prepare(countQuery).get(...countParams) as { total: number };
  const total = totalRow.total;

  const rows = db
    .prepare(`${baseQuery} ORDER BY l.name ASC LIMIT ? OFFSET ?`)
    .all(...queryParams, limit, offset) as Location[];

  // Distance sort if lat/lng provided
  const userLat = lat !== undefined ? parseFloat(lat) : NaN;
  const userLng = lng !== undefined ? parseFloat(lng) : NaN;
  const hasCoords = !isNaN(userLat) && !isNaN(userLng);

  let locationsWithMeta: Array<Location & { distance_miles?: number; photos: LocationPhoto[]; availability: LocationAvailability[] }>;

  locationsWithMeta = rows.map((loc) => ({
    ...loc,
    ...(hasCoords
      ? { distance_miles: Math.round(calculateDistance(userLat, userLng, loc.latitude, loc.longitude) * 100) / 100 }
      : {}),
    photos: getLocationPhotos(loc.id),
    availability: getLocationAvailability(loc.id),
  }));

  if (hasCoords) {
    locationsWithMeta.sort(
      (a, b) => (a.distance_miles ?? Infinity) - (b.distance_miles ?? Infinity),
    );
  }

  res.json({
    success: true,
    data: {
      locations: locationsWithMeta,
      total,
      page,
      limit,
    },
  });
});

// ---------------------------------------------------------------------------
// GET /locations/:id — Public: location detail
// ---------------------------------------------------------------------------

router.get('/:id', optionalAuth, (req: Request, res: Response): void => {
  const { id } = req.params;
  const isAdmin = req.user?.role === 'admin';

  const location = db
    .prepare('SELECT * FROM locations WHERE id = ?')
    .get(id) as Location | undefined;

  if (!location) {
    res.status(404).json({ success: false, error: 'Location not found' });
    return;
  }

  // Non-admins cannot see inactive locations
  if (!isAdmin && location.status !== 'active') {
    res.status(404).json({ success: false, error: 'Location not found' });
    return;
  }

  const photos = getLocationPhotos(id);
  const availability = getLocationAvailability(id);

  res.json({
    success: true,
    data: { location, photos, availability },
  });
});

export default router;
