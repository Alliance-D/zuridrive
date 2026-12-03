# ZuriDrive — Project Structure

> **This document reflects what exists on disk.** If you add a section of the
> app, add it here; if this disagrees with the code, the code is right.

## Stack

- **Framework**: Next.js 14 (App Router), React 18, TypeScript 5
- **Database**: PostgreSQL via Prisma 5
- **Auth**: NextAuth v4 — phone + password primary; one-time SMS code for
  recovery and for accounts that predate passwords
- **Languages**: next-intl, locale in the URL (`/en/…`, `/rw/…`); messages in
  `messages/*.json`
- **Styling**: Tailwind CSS 3
- **Storage**: Cloudinary
- **Payments**: pluggable providers in `lib/payments/providers/` — `direct`
  (renter pays the owner at handover; the Phase 1 default), MTN MoMo, and a
  Flutterwave stub
- **SMS**: Africa's Talking
- **Monitoring**: Sentry
- **Hosting**: Vercel. Scheduled jobs run from GitHub Actions
  (`.github/workflows/scheduled-jobs.yml`) — see `DEPLOYMENT.md`.

---

## Database — `prisma/schema.prisma`

37 models, 26 enums. All money is stored as **integer RWF** (no floats).
Financial records are append-only: payments are voided rather than edited, and
deposit changes are recorded as `DepositMovement` rows.

Key conventions worth knowing before writing queries:

| Thing | Actual name |
|---|---|
| Rental period enum | `PER_DAY` / `PER_WEEK` / `PER_MONTH` |
| Payment method enum | `MTN_MOMO` / `BANK_TRANSFER` / `DIRECT` |
| Car → pricing relation | `car.pricing` (not `pricingMatrix`) |
| Car → owner locations | `car.locations` |
| Booking → location | `booking.location` |
| Booking → payments | `booking.payments` (array; newest non-voided is live) |
| Cover photo | `CarPhoto.order === 0` (there is no `isCover`) |
| Condition photo phase | `isPreTrip: Boolean` (not a `phase` string) |
| Condition photo flags | `isDeleted`, `isLocked`, `isFuelGauge` |
| Booking has **no** `ownerId` | reach the owner via `booking.car.owner.userId` |
| Booking totals | `subtotal` + `depositAmount` (no `totalChargedNow` column) |
| `Car.ownerId` | references `CarOwnerProfile.id`, **not** `User.id` |
| Terms accepted | `User.termsVersion` / `termsAcceptedAt`, `Booking.termsVersion` — see `lib/legal.ts` |

---

## Pages — `app/[locale]/`

**Public** — `/`, `/cars`, `/cars/[id]`, `/how-it-works`, `/list-your-car`,
`/about`, `/help`, `/contact`, `/terms`, `/privacy`, `/cookies`, `/login`,
`/signup`, `/signup/owner`

**Booking** — `/book/[carId]` (wizard), `/book/[carId]/payment`,
`/book/[carId]/confirmation`

**Renter dashboard** — `/dashboard`, `/dashboard/bookings`,
`/dashboard/bookings/[id]` (+ `/photos`, `/review`), `/dashboard/notifications`,
`/dashboard/profile`

**Owner** — `/owner/onboarding`, `/owner/dashboard`, `/owner/fleet`
(+ `/new`, `/[id]/edit`), `/owner/bookings` (+ `/[id]`, `/[id]/photos`),
`/owner/earnings`, `/owner/payouts`, `/owner/subscription`, `/owner/analytics`,
`/owner/locations`, `/owner/reviews`, `/owner/support`, `/owner/notifications`,
`/owner/profile`

**Admin** — `/admin`, `/admin/bookings`, `/admin/disputes`, `/admin/fleet`,
`/admin/users`, `/admin/finance` (payments, payouts, deposits, commissions,
subscriptions, extra charges, reports), `/admin/plans`, `/admin/locations`,
`/admin/neighborhoods`, `/admin/reviews`, `/admin/support`,
`/admin/notifications`, `/admin/analytics`, `/admin/team` (sub-admins and the
audit log), `/admin/settings`

Outside the locale tree: `app/not-found.tsx`, `app/global-error.tsx`,
`app/sitemap.ts`, `app/robots.ts`.

## API — `app/api/`

**Auth** — `auth/[...nextauth]`, `auth/otp`, `auth/verify-otp`, `auth/signup`,
`auth/signup/owner`; `me/password`, `me/locale`
**Cars** — `cars`, `cars/[id]` (+ `availability`, `locations`, `photos`,
`pricing`); owner side `owner/cars`, `owner/cars/draft`
**Bookings** — `bookings`, `bookings/[id]` (+ `cancel`, `confirm`,
`dispute-cancellation`, `id-check`, `note`, `payment`, `photos`, `return`)
**Money** — `payments/momo/callback`, `deposits/[id]`, `owner/payouts`,
`owner/subscription`
**Other** — `profile`, `owner/profile`, `reviews`, `reviews/[id]/reply`,
`notifications`, `support/tickets`, `upload`
**Admin** — under `admin/`: bookings, cars, disputes, extra charges, finance
export and reconciliation, locations, neighbourhoods, payments, payouts, plans,
reviews, settings, sub-admins, subscriptions, support, users, broadcast
**Cron** — `auto-confirm`, `activate-trips`, `auto-complete`, `delete-photos`,
`reconcile`, `subscription-reminders`, `trip-reminders` (all require
`Authorization: Bearer $CRON_SECRET`)

---

## Libraries — `lib/`

| File | Purpose |
|---|---|
| `prisma.ts`, `db/` | Prisma singleton and query helpers |
| `auth-options.ts` | **NextAuth config lives here**, not in the route file |
| `auth.ts`, `api-guard.ts` | Session getters, role and module guards |
| `password-policy.ts` | Password rules; the code-sign-in reset window |
| `legal.ts` | Current terms version |
| `phone.ts` | Normalising phone numbers to E.164 |
| `rate-limit.ts` | Database-backed rate limiting |
| `admin-logger.ts` | Append-only `AdminAction` audit writes |
| `notifications.ts` | In-app notifications + `notifyAdminsWithModule` fan-out |
| `sms.ts`, `sms-i18n.ts` | Africa's Talking client and translated SMS |
| `booking/` | Pricing, availability, status transitions |
| `payments/` | Provider interface, MoMo client, settlement |
| `subscriptions/` | Plan limits, commission rate per owner |
| `finance/`, `analytics/` | Reconciliation, reports, owner analytics |
| `photos/` | Condition photo categories and retention |
| `routes.ts`, `navigation.ts`, `site-url.ts` | Typed routes, locale paths, public origin |

**App Router rules this codebase learned the hard way:**
1. `route.ts` may only export HTTP method handlers and Next's config symbols —
   anything else fails the build's route type check. That is why
   `authOptions` and `PHOTO_CATEGORIES` live in `lib/`.
2. `page.tsx` may only export `default` plus Next's reserved config symbols.
3. Server components cannot pass event handlers to the client — hover states
   belong in `globals.css`.
4. In a message, an apostrophe directly before `{` or `<` is ICU quoting and
   breaks the string. Write `''`. `npm run check:messages` catches it.

---

## Tests

`tests/integration/` runs against a real Postgres (`zuridrive_test`). Set it
up once with `npm run test:db:setup`, then `npm test`.

---

## Getting started

```bash
npm install
cp .env.local.example .env.local     # then fill in real credentials
npx prisma migrate dev
npm run prisma:seed                  # local demo data — never in production
npm run dev
```

Useful checks:

```bash
npm run typecheck
npm run lint
npm run check:messages
npm test
npm run build
```

Locked out of an account with no SMS available:

```bash
DATABASE_URL="<direct connection string>" npx tsx scripts/reset-password.ts <phone>
```
