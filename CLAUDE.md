# PROJECT: StudyHall Core MVP
# Client: Malcolm Solomon | Built by: Bolder Apps
# Document Ref: AUBDS-5ZPJI-EJMGN-HJAXM | March 2026

---

## Platform Summary

StudyHall is a mobile-first tutoring marketplace connecting K-12 students with certified tutors
at approved community locations in Richmond, Virginia. The platform handles tutor verification,
session booking, secure QR check-in/check-out, and payment processing.

---

## Stack

| Layer             | Technology                        | Purpose                                      |
|-------------------|-----------------------------------|----------------------------------------------|
| Mobile            | React Native (Expo)               | iOS + Android from single codebase           |
| Backend           | Node.js + Express                 | REST API, business logic, webhooks, jobs     |
| Database          | SQLite (better-sqlite3, WAL mode) | Primary data store — single file, no server  |
| Admin Panel       | React + Vite                      | Web-based admin dashboard                    |
| Push Notifications| FCM + APNs                        | Real-time alerts                             |
| SMS / OTP         | Twilio Verify                     | Phone verification on registration           |
| Payments          | Stripe + Stripe Connect           | Auth/capture, tutor & location payouts       |
| Background Checks | Checkr (sandbox)                  | Tutor verification, 2-year renewal           |
| Email             | SendGrid                          | Transactional email                          |
| Maps              | Google Maps API                   | Geocoding, distance, map display             |
| File Storage      | AWS S3                            | Tutor credentials, profile photos            |
| Monorepo          | npm workspaces                    | Shared types across apps                     |

---

## Monorepo Structure

```
studyhall/
├── apps/
│   ├── mobile/          # React Native (Expo) — iOS + Android
│   ├── admin/           # React + Vite — web admin panel
│   └── api/             # Node.js + Express — REST API + WebSocket
├── packages/
│   └── shared/          # TypeScript types, Zod schemas, constants
├── database/
│   ├── schema.sql       # Full schema DDL (see Section: Database)
│   ├── migrations/      # Numbered migration files
│   └── seeds/           # Development seed data
├── docs/
├── contexts/            # Agent context files
├── .claude/
│   └── agents/          # CTO + specialist agent definitions
├── CLAUDE.md            # This file
└── package.json         # Workspace root
```

---

## API Directory Structure

```
apps/api/src/
├── index.ts
├── app.ts
├── db.ts                         # SQLite connection, WAL, PRAGMA foreign_keys = ON
├── routes/
│   ├── auth.ts                   # /auth/register, /auth/login, /auth/logout
│   ├── users.ts                  # GET/PATCH /users/:id
│   ├── parents.ts                # Parent & student profile routes
│   ├── tutors.ts                 # Tutor profile, availability routes
│   ├── locations.ts              # Location CRUD (admin) + listing (public)
│   ├── sessions.ts               # Booking, management, QR check-in/out
│   ├── messages.ts               # Message thread routes
│   ├── payments.ts               # Stripe payment intents, payouts
│   ├── admin.ts                  # Admin-only endpoints
│   └── webhooks.ts               # Stripe + Checkr webhook receivers
├── middleware/
│   ├── auth.ts                   # JWT verification, attach req.user
│   ├── roles.ts                  # requireRole('admin'), requireRole('tutor')
│   ├── rateLimiter.ts            # express-rate-limit config
│   └── validate.ts               # Zod schema validation middleware
├── services/
│   ├── stripe.ts
│   ├── checkr.ts
│   ├── twilio.ts
│   ├── sendgrid.ts
│   ├── push.ts                   # FCM + APNs
│   ├── s3.ts                     # Pre-signed URL generation
│   ├── maps.ts                   # Google Maps geocoding
│   └── qr.ts                     # QR code generation (qrcode npm)
├── jobs/
│   ├── autoCancelSessions.ts     # 24hr tutor no-response → cancel + release auth
│   ├── processPayouts.ts         # Weekly tutor + monthly location payouts
│   └── expireAuthTokens.ts
└── websocket/
    └── server.ts                 # WebSocket upgrade handler, room per session_id
```

---

## Design System (Figma MCP)

- All UI designs live in Figma — connected via Figma MCP
- **Figma File URL:** [REPLACE WITH YOUR FIGMA FILE URL]
- **Figma File Key:** [REPLACE WITH YOUR FIGMA FILE KEY — from URL: figma.com/file/THIS_PART/...]

### Agent Design Protocol
Before implementing ANY screen or component, the frontend agent MUST:
1. Call Figma MCP to fetch the relevant frame by node ID or page name
2. Extract: colors, typography, spacing, component names, and layout structure
3. Implement exactly from the Figma spec — never invent or guess UI
4. Name React Native components to match Figma component names

### Screen → Figma Frame Map
Update node IDs once you have them from Figma:

| Screen                  | Figma Page | Frame / Node ID |
|-------------------------|------------|-----------------|
| Account Type Selection  | Auth       | [node_id]       |
| Registration Form       | Auth       | [node_id]       |
| OTP Verification        | Auth       | [node_id]       |
| Login                   | Auth       | [node_id]       |
| Forgot Password         | Auth       | [node_id]       |
| Parent Profile Setup    | Parent     | [node_id]       |
| Add Student             | Parent     | [node_id]       |
| Tutor List / Search     | Parent     | [node_id]       |
| Tutor Profile Detail    | Parent     | [node_id]       |
| Student Select          | Booking    | [node_id]       |
| Subject Select          | Booking    | [node_id]       |
| Time Slot Select        | Booking    | [node_id]       |
| Location Select         | Booking    | [node_id]       |
| Booking Summary         | Booking    | [node_id]       |
| Payment Confirm         | Booking    | [node_id]       |
| Session List (Parent)   | Sessions   | [node_id]       |
| Session Detail          | Sessions   | [node_id]       |
| QR Code View (Parent)   | Sessions   | [node_id]       |
| QR Scanner (Tutor)      | Sessions   | [node_id]       |
| Message Thread          | Messages   | [node_id]       |
| Tutor Home              | Tutor      | [node_id]       |
| Tutor Availability      | Tutor      | [node_id]       |
| Earnings Dashboard      | Tutor      | [node_id]       |
| Tutor Profile Setup     | Tutor      | [node_id]       |
| Credential Upload       | Tutor      | [node_id]       |
| Pending Approval        | Tutor      | [node_id]       |
| Admin Login             | Admin      | [node_id]       |
| Admin Dashboard         | Admin      | [node_id]       |
| Tutor Review Queue      | Admin      | [node_id]       |
| Tutor Detail (Admin)    | Admin      | [node_id]       |
| Location List (Admin)   | Admin      | [node_id]       |
| Add/Edit Location       | Admin      | [node_id]       |
| User Management         | Admin      | [node_id]       |
| Session Monitoring      | Admin      | [node_id]       |

---

## Mobile Navigation Map

```
RootNavigator
├── AuthStack (unauthenticated)
│   ├── Welcome
│   ├── AccountTypeSelect
│   ├── RegistrationForm → OTPVerify
│   │   ├── (parent) → ParentProfileSetup → AddStudent → MainTabs
│   │   └── (tutor)  → TutorProfileSetup → CredentialUpload → PendingApproval
│   ├── Login
│   ├── ForgotPassword
│   └── ResetPassword
│
└── MainStack (authenticated)
    ├── ParentTabs
    │   ├── HomeTab → TutorList → TutorProfile → BookingFlow
    │   │             BookingFlow: StudentSelect → SubjectSelect →
    │   │             TimeSlotSelect → LocationSelect → BookingSummary → PaymentConfirm
    │   ├── SessionsTab → SessionList → SessionDetail → MessageThread / QRCodeView
    │   ├── MessagesTab → ConversationList → MessageThread
    │   └── ProfileTab  → ProfileView → EditProfile → StudentList
    │
    ├── TutorTabs
    │   ├── HomeTab     → UpcomingSessionList → SessionDetail
    │   ├── SessionsTab → SessionList → SessionDetail → QRScanner
    │   ├── MessagesTab → ConversationList → MessageThread
    │   ├── EarningsTab → EarningsDashboard
    │   └── ProfileTab  → ProfileView → EditProfile → AvailabilityGrid
    │
    └── Modals
        ├── SessionConfirmationModal
        └── CancelSessionModal
```

---

## Admin Panel Route Map

```
/admin
├── /login
├── /dashboard
├── /tutors
│   ├── /              # All tutors (filter by status)
│   ├── /pending       # Review queue
│   └── /:id           # Detail + credential viewer + approve/reject
├── /locations
│   ├── /              # Location list
│   ├── /new
│   └── /:id/edit      # Edit + revenue share config
├── /users
│   ├── /              # All users (filter: role, status)
│   └── /:id
├── /sessions
│   ├── /              # Session list (filter: status, date)
│   └── /:id
└── /settings          # Platform config (session duration, fees)
```

---

## Build Phases (execute in strict order)

### Phase 0 — Foundation ⚡ MUST complete before anything else
- Monorepo scaffold: npm workspaces, tsconfig, eslint, shared package
- Database: schema.sql applied, migrations system, seed data
- API: Express + TypeScript setup, JWT auth middleware, Zod validation, rate limiter
- Module 1 — Registration: OTP via Twilio, email/password, role routing
- Module 1 — Authentication: login, role-based routing, account lockout, password reset
- Module 1 — Session Management: refresh tokens, 30-day expiry, multi-device
- QA: FND-01 through FND-M03

### Phase 1 — User Profiles & Verification
- Module 2 — Parent/Student profiles: parent profile, up to 3 students, grade + subjects
- Module 2 — Tutor profiles: photo upload (S3), bio, subjects, rate, availability, credential upload
- Module 2 — Admin credential verification: Checkr sandbox integration, webhook, approve/reject
- Module 2 — Tutor profile display: active-only search, subject filter, verification badge
- Module 2 — Profile editing: all user types, protected fields
- QA: PRF-01 through PRF-M05

### Phase 2 — Core Marketplace
- Module 3 — Location management: admin CRUD, photo upload, geocoding, availability grid
- Module 3 — Location display: active + availability-matched, distance sort, map pin
- Module 4 — Tutor availability: weekly grid, date overrides, booking conflict check
- Module 4 — Direct booking: slot selection, location selection, cost breakdown, 24hr auto-cancel job
- Module 4 — Session management: tabs (upcoming/pending/past), cancellation policy
- QA: LOC-01 through BKG-M04

### Phase 3 — Payments
- Module 6 — Payment processing: Stripe PaymentIntent (capture_method: manual), 7-day auth window
- Module 6 — Tutor payouts: Stripe Connect onboarding, weekly payout job, $25 min threshold
- Module 6 — Refunds: time-based cancellation logic, auth release vs capture
- Module 6 — Location revenue share: admin config per location, monthly payout job
- QA: PAY-01 through PAY-M04

### Phase 4 — Session Execution + Messaging
- Module 5 — Messaging: WebSocket server, session-linked threads, push notifications, offline queue
- Module 7 — QR codes: HMAC-signed generation, time-based activation/expiry, scanner
- Module 7 — Check-in/check-out: status transitions, payment capture trigger, auto-complete job
- QA: MSG-01 through SES-M04

### Phase 5 — Admin Panel + Final QA
- Module 8 — Admin panel (React + Vite): all 4 features (tutor approval, location mgmt, user mgmt, session monitoring)
- Admin audit log: every admin action logged immutably
- Platform config: session duration, fee percent editable from admin
- Full QA pass: all acceptance criteria FND-01 → ADM-M05
- Security audit: /security-scan

---

## Critical Business Rules (agents must never deviate)

1. **Payment authorization:** Create PaymentIntent with `capture_method: 'manual'` — NEVER auto-capture
2. **Payment capture:** Triggered ONLY by QR check-out (or 2hr auto-complete fallback)
3. **Platform fee:** 15% added ON TOP of tutor rate — parent pays tutor_rate + 15%
4. **Tutor earnings:** 100% of their listed rate — platform fee never deducted from tutor
5. **Location revenue share:** 5% of platform fee to location (configurable per location by admin)
6. **QR window:** Active from 15min before session start, expires 30min after scheduled end
7. **Tutor confirmation window:** 24 hours — auto-cancel + release auth if no response
8. **Auto-complete:** If no QR check-out 2hr after session end → mark completed + capture payment
9. **Cancellation — parent >24hr before:** full refund (release auth)
10. **Cancellation — parent <24hr before:** full charge (capture auth)
11. **Cancellation — tutor anytime:** full refund to parent (always)
12. **Background check:** Admin MUST manually initiate Checkr — NEVER auto-trigger (cost control)
13. **Tutor visibility:** Only `verification_status = 'active'` tutors appear in parent search
14. **Payout minimums:** Tutor $25/week, Location $25/month — roll over if below threshold
15. **Student limit:** Max 3 students per parent account (Core MVP)

---

## Database Rules

- All PKs: `TEXT` (UUID via `crypto.randomUUID()` in application layer)
- All timestamps: `TEXT` ISO-8601 format
- All monetary values: `INTEGER` cents — NEVER floats
- `PRAGMA foreign_keys = ON` on every connection
- WAL mode: `PRAGMA journal_mode = WAL` on startup
- JSON stored as `TEXT` columns (subjects arrays, etc.)

---

## Key Business Logic (already designed — implement as specified)

### Payment Flow
```typescript
// Step 1: Booking — Authorization only
const paymentIntent = await stripe.paymentIntents.create({
  amount: totalCents,
  currency: 'usd',
  capture_method: 'manual',
  application_fee_amount: platformFeeCents,
  transfer_data: { destination: tutor.stripe_account_id },
  metadata: { session_id, tutor_id, parent_id }
});

// Step 2: QR Check-out — Capture
await stripe.paymentIntents.capture(paymentIntentId);

// Step 3: Location payout (if revenue_share_type = 'split')
await stripe.transfers.create({
  amount: locationPayoutCents,       // 5% of platform fee
  currency: 'usd',
  destination: location.stripe_account_id,
  transfer_group: sessionId,
});
```

### QR Code Generation & Validation
```typescript
import crypto from 'crypto';
import QRCode from 'qrcode';

const token = crypto.randomBytes(32).toString('hex');
const hmac = crypto.createHmac('sha256', process.env.QR_SECRET)
  .update(token).digest('hex');
const payload = JSON.stringify({ token, hmac });
const qrDataUrl = await QRCode.toDataURL(payload);

function validateQR(payload: string, sessionId: string) {
  const { token, hmac } = JSON.parse(payload);
  const expected = crypto.createHmac('sha256', process.env.QR_SECRET)
    .update(token).digest('hex');
  if (expected !== hmac) throw new Error('Invalid QR');
  const qr = db.prepare(
    'SELECT * FROM qr_codes WHERE token = ? AND session_id = ?'
  ).get(token, sessionId);
  const now = new Date().toISOString();
  if (!qr) throw new Error('QR not found');
  if (qr.invalidated) throw new Error('QR invalidated');
  if (now < qr.active_from) throw new Error('QR not yet active');
  if (now > qr.expires_at) throw new Error('QR expired');
  return qr;
}
```

### Session Status Lifecycle
```
pending_tutor_confirmation
  ↓ tutor accepts              ↓ tutor declines / 24hr timeout
confirmed                      cancelled
  ↓ QR check-in
in_progress
  ↓ QR check-out OR 2hr auto-complete
completed
```

---

## Environment Variables Required

```bash
# apps/api/.env
NODE_ENV=production
PORT=3000
DATABASE_PATH=/var/data/studyhall.db

JWT_SECRET=<256-bit random>
JWT_EXPIRES_IN=15m
REFRESH_TOKEN_SECRET=<256-bit random>
QR_SECRET=<256-bit random>

STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

CHECKR_API_KEY=...
CHECKR_WEBHOOK_SECRET=...

TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_VERIFY_SERVICE_SID=...

SENDGRID_API_KEY=...
FROM_EMAIL=noreply@studyhall.app

FIREBASE_SERVICE_ACCOUNT_JSON=<JSON string>

AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
S3_BUCKET_CREDENTIALS=studyhall-credentials
S3_BUCKET_MEDIA=studyhall-media

GOOGLE_MAPS_API_KEY=...
```

---

## QA Gate Protocol

Before marking any phase complete:
1. Run `/verify` against the acceptance criteria IDs for that phase
2. ALL criteria must pass — no exceptions
3. Run `/code-review` on all new files
4. Only then checkpoint and proceed to next phase

### Acceptance Criteria Reference
- Phase 0: FND-01 → FND-M03
- Phase 1: PRF-01 → PRF-M05
- Phase 2: LOC-01 → BKG-M04
- Phase 3: PAY-01 → PAY-M04
- Phase 4: MSG-01 → SES-M04
- Phase 5: ADM-01 → ADM-M05 + full regression

---

## Out of Scope (Phase 2 — do not implement)

- Location Owner user type / portal
- Session Request with Bidding
- Group / Family Sessions (multiple students per booking)
- QR Screenshot Prevention
- Enhanced Admin Analytics / reporting dashboards
