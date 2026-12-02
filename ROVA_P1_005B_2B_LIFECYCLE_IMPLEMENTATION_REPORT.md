# ROVA P1-005B.2B - Booking Lifecycle Schema and State Versioning

**Branch:** `dev/customer-system`
**Result:** IMPLEMENTATION COMPLETED / MIGRATION APPLIED TO ISOLATED TEST DATABASE
**Launch readiness:** 52/100, unchanged

## 1. Implementation outcome

Implementation was authorized and completed only against `rova_p1005b1_test`:

- Database backup: `/tmp/rova-p1005b1-before-lifecycle.dump`, SHA-256 `dc09e87018ee23ec9dad15e3a88cb21b526552268380608bb87d39c61fbb41dc`.
- Source backup: `/tmp/rova-p1005b1-lifecycle-source-backup.tar.gz`, SHA-256 `c1d56733e773535d18eb20dcc989c508cbcb715ea6aeb360d599cb3dcd9f230a`.
- Container: `rova-p1005b1-pg-a7f2`.
- Volume: `rova-p1005b1-vol-a7f2`.
- Migration: `20261202000000_booking_request_lifecycle`.
- Prisma migration status: 9 migrations found, database schema up to date.
- Booking suite: 10/10 passed, including the additive lifecycle compatibility test.
- Customer identity suite: 14/14 passed.
- SQLite Trip Connect preservation: 40/40 focused tests passed.
- Standard Vitest: 353 passed, 24 PostgreSQL cases skipped by default.
- Typecheck: PASS.
- Lint: PASS.
- `git diff --check`: PASS.
- Final database: zero BookingRequest rows and zero BookingRequestStatusHistory rows remained after test cleanup.

The migration initially passed a data/column/enum/index review, but live compatibility testing identified that the original cancellation check allowed only `REQUESTED` or `CANCELLED`. The migration and live constraint were corrected so non-cancelled lifecycle statuses are valid while cancelled rows require `cancelledAt` and non-cancelled rows have no cancellation fields. This correction was verified before the booking suite passed.

No staging or production database was contacted. The container and volume remain retained for review.

## 2. Verified foundation

P1-005B.1 verified:

- Nine booking PostgreSQL integration tests passed.
- Fourteen customer identity PostgreSQL integration tests passed.
- Standard Vitest passed 353 tests with 23 PostgreSQL tests skipped.
- Eight existing migrations were reconciled and applied to `rova_p1005b1_test`.
- PostgreSQL 18.7 is retained in `rova-p1005b1-pg-a7f2` on loopback port 55432.
- Dedicated volume `rova-p1005b1-vol-a7f2` remains.
- Typecheck, lint and diff checks passed.
- The test-only same-origin correction added an authorized localhost Origin header and did not weaken security.
- `stash@{0}` and the private backup remain preserved.

P1-005B.2A's canonical-aggregate decision remains unchanged: `BookingRequest` is the only planned persistent booking/trip aggregate. `Trip`, `SimulatedRide`, `SimulatedAssignment`, and `SimulatedOffer` are not additional writers.

The implementation did not change SQLite simulation behavior, credentials or the retained container/volume. It changed only the Prisma schema, lifecycle migration, lifecycle DTO type and the booking database compatibility test.

## 2. Design refinements

### Offered versus accepted

There are two related lifecycle operations:

- `SEARCHING` means the booking is searching or has no accepted offer.
- `OFFERED` means at least one eligible operator offer exists in a future persistent offer model.
- `ACCEPTED` means an operator offer was accepted and an assignment was created.

The refined canonical transition is:

```text
REQUESTED -> SEARCHING
SEARCHING -> OFFERED
OFFERED -> ACCEPTED
ACCEPTED -> ARRIVED
ARRIVED -> IN_PROGRESS
IN_PROGRESS -> COMPLETED
```

A future implementation should require an accepted offer and assignment to enter `ACCEPTED`. It should not allow an arbitrary `SEARCHING -> ACCEPTED` transition unless a later approved API explicitly creates the offer and assignment atomically. No offer or assignment model is introduced in this batch.

Exceptional transitions can be requested by cancellation, expiry or operations:

```text
REQUESTED/SEARCHING/OFFERED/ACCEPTED -> CANCELLED
SEARCHING/OFFERED -> EXPIRED
SEARCHING/OFFERED -> NO_DRIVERS_AVAILABLE
ACCEPTED/ARRIVED/IN_PROGRESS -> INTERRUPTED
ACCEPTED/ARRIVED/IN_PROGRESS -> EMERGENCY
```

### Emergency incident handling

`EMERGENCY` is not a normal trip outcome and should not be interpreted as a completion or cancellation.

This batch only reserves `EMERGENCY` in the enum. A later implementation must add an explicit incident/operations model containing incident type, actor, timestamps, notes and resolution state. `EMERGENCY` may place a trip under operations control, but it must not itself settle fare, completion or final responsibility. Resolution must be a separate auditable operation.

No emergency writer or incident model is included here.

### Interrupted-trip resolution

`INTERRUPTED` is an exceptional non-normal state for network loss, operator/customer inability to continue, vehicle incident or another approved interruption. It is not an implicit terminal outcome.

An interrupted trip requires explicit operations resolution with one of these approved outcomes:

- `COMPLETED`, only after authorized verification.
- `CANCELLED`, with an approved cancellation reason.
- `EMERGENCY`, if incident handling is required.
- Continued `IN_PROGRESS`, only through a separately approved recovery process.

The recovery action must identify the operation, actor, reason and expected state/version. This batch does not implement that writer.

### One active booking per customer

The proposed policy remains under review:

- `REQUESTED`, `SEARCHING`, `OFFERED`, `ACCEPTED`, `ARRIVED`, `IN_PROGRESS` count as active customer bookings.
- `COMPLETED`, `CANCELLED`, `EXPIRED`, `NO_DRIVERS_AVAILABLE`, `INTERRUPTED`, `EMERGENCY` require separate policy decisions before customer rebooking.

The policy index is deliberately not implemented in P1-005B.2B. It is only a later migration subject to founder approval, because emergency/interrupted handling and business rules may differ from ordinary terminal states.

### Pickup PIN discrepancy

P1-005B.2A proposed a PIN hash and later PIN implementation. This creates no implementation change in this batch.

For later implementation:

- Do not store the demo plaintext PIN or a simple unsalted 4-digit hash directly.
- Store a keyed cryptographic digest or salted hash with approved pepper/key custody.
- Keep PIN attempts and lockout fields in PostgreSQL.
- Reveal the PIN only to the authenticated customer after a successful assignment.
- Never include it in driver dashboards, operator APIs, audit payloads or notification logs.
- Preserve the existing SQLite simulation PIN independently. It is a demo mechanism, not a PostgreSQL data source or migration source.

A future decision is needed on HMAC with a server secret versus an Argon2/scrypt-style hash. HMAC is generally suitable for a fixed 4-digit PIN if the server secret is independently protected and throttling is enforced; a salted password KDF is preferable only if operational constraints support it. This batch does not choose or implement that value.

### Legacy writers

`BookingRequest` remains the sole planned persistent lifecycle writer.

`Trip` remains legacy and unconnected for this batch.

`SimulatedRide`, `SimulatedAssignment`, and `SimulatedOffer` remain demo-only SQLite structures and must not receive PostgreSQL lifecycle migration writes.

## 3. Exact Prisma schema diff

Extend `BookingRequestStatus`:

```prisma
enum BookingRequestStatus {
  REQUESTED
  SEARCHING
  OFFERED
  ACCEPTED
  ARRIVED
  IN_PROGRESS
  COMPLETED
  CANCELLED
  EXPIRED
  NO_DRIVERS_AVAILABLE
  INTERRUPTED
  EMERGENCY
}
```

Add these fields to `BookingRequest`:

```prisma
  stateVersion      Int       @default(0)
  searchStartedAt   DateTime?
  searchExpiresAt   DateTime?
```

Add this ordinary index:

```prisma
  @@index([status, searchExpiresAt])
```

No fields or relations are added for assignment, offer, PIN, operator, vehicle, outbox or payment.

State version must remain server-managed. It is not part of `createSchema`, the create route body, or the existing cancellation route input. Future transition services must set or increment it server-side inside a transaction.

## 4. Proposed migration SQL

The proposed migration directory is:

```text
20261202000000_booking_request_lifecycle
```

The migration should contain only the following class of operations:

```sql
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'SEARCHING';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'OFFERED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'ACCEPTED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'ARRIVED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'IN_PROGRESS';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'NO_DRIVERS_AVAILABLE';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'INTERRUPTED';
ALTER TYPE "BookingRequestStatus" ADD VALUE IF NOT EXISTS 'EMERGENCY';

ALTER TABLE "BookingRequest"
  ADD COLUMN "stateVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "searchStartedAt" TIMESTAMP(3),
  ADD COLUMN "searchExpiresAt" TIMESTAMP(3);

ALTER TABLE "BookingRequest"
  DROP CONSTRAINT "BookingRequest_cancellation_check";

ALTER TABLE "BookingRequest"
  ADD CONSTRAINT "BookingRequest_cancellation_check" CHECK (
    ("status" = 'CANCELLED' AND "cancelledAt" IS NOT NULL)
    OR
    ("status" <> 'CANCELLED' AND "cancelledAt" IS NULL
      AND "cancellationReason" IS NULL)
  );

ALTER TABLE "BookingRequest"
  ADD CONSTRAINT "BookingRequest_search_time_check" CHECK (
    ("searchStartedAt" IS NULL AND "searchExpiresAt" IS NULL)
    OR
    ("searchStartedAt" IS NOT NULL
      AND "searchExpiresAt" IS NOT NULL
      AND "searchExpiresAt" > "searchStartedAt")
  );

CREATE INDEX "BookingRequest_status_searchExpiresAt_idx"
  ON "BookingRequest" ("status", "searchExpiresAt");
```

The enum additions should be reviewed for PostgreSQL migration behavior and should not be used by application code until the migration is committed successfully.

The new search constraint preserves existing rows because both search timestamps remain null. Existing `REQUESTED` and `CANCELLED` rows satisfy the revised cancellation check.

## 5. Existing-data compatibility

The migration is additive for existing data:

- `REQUESTED` and `CANCELLED` enum values are unchanged.
- Existing rows receive `stateVersion = 0`.
- Existing search timestamps are null.
- Existing cancellation data remains valid:
  - REQUESTED: cancelledAt null, cancellationReason null.
  - CANCELLED: cancelledAt non-null; reason may remain null or contain text.
- Existing status history values remain valid.
- Existing idempotency keys and fingerprints are unchanged.
- Existing pagination indexes remain valid.
- No existing record is backfilled or moved to another status.
- No one-active-customer partial index is added.
- No assignment or offer row is created.
- No existing `Trip` row is migrated or linked.

The migration does not add or modify a `BookingRequestStatusHistory` enum type separately because its relation already uses the same `BookingRequestStatus` enum. Existing history rows remain valid.

## 6. Safety and compatibility verification

### Existing create behavior

The existing create route and service remain unchanged:

- Strict request schema remains unchanged.
- Route calculation remains outside persistence.
- The `(customerId, idempotencyKey)` unique key remains unchanged.
- Request fingerprint conflicts remain unchanged.
- Initial status remains `REQUESTED`.
- Initial history remains one `REQUESTED` row.

A future create implementation may set search timestamps or state version through server code, but this batch does not.

### Existing cancellation behavior

The existing cancellation update remains scoped to:

- The exact booking ID.
- The authenticated customer ID.
- Current status `REQUESTED`.

A concurrent repeat still has exactly one winner and one history row. The migration only makes the enum and constraint compatible with future statuses; it does not broaden the cancellation service authorization or status predicate.

### State versions

`stateVersion` is server-side data. It must not be accepted by create or cancellation request schemas. Prisma create data must set only a default; future transition services must increment it through a transaction/conditional update.

The batch does not expose state-version mutation to browser clients. The generated Prisma field is read-only from client payloads only because existing strict Zod schemas reject unknown fields and no route maps stateVersion from input.

### Migration safety

The migration contains no:

- DROP TABLE.
- TRUNCATE.
- DELETE.
- Drop enum or enum recreation.
- Status backfill.
- Data migration across `Trip` or `SimulatedRide`.
- Assignment, offer or PIN model creation.
- Partial unique index.
- Dispatch activation.

It is additive and preserves existing enum values and status-history compatibility.

## 7. Test plan

### Schema compatibility on isolated PostgreSQL

After separate migration authorization:

1. Deploy all existing migrations and the proposed migration to `rova_p1005b1_test`.
2. Verify the enum contains all legacy and lifecycle values.
3. Verify `stateVersion` default is 0 for newly inserted test rows.
4. Verify both search columns are nullable.
5. Verify search-time constraint accepts null/null and valid future/past pairs reject impossible expiry relationships.
6. Verify cancellation constraint accepts existing REQUESTED and CANCELLED shapes.
7. Verify ordinary status/search-expiry index exists.

### Existing booking integration

Run the existing nine booking database tests unchanged:

- Disabled gate and authorization.
- Motorcycle/taxi creation.
- Invalid location/service/idempotency behavior.
- Fresh-client retrieval.
- Cross-customer isolation.
- Pagination.
- Concurrent cancellation.
- PostgreSQL uniqueness/foreign-key constraints.
- Demo/simulated storage separation.

No test expectation should be weakened. Add only schema-compatibility assertions.

### Lifecycle enum tests

- Insert synthetic rows for every new enum value and verify accepted values.
- Verify stateVersion defaults to 0.
- Verify no client create/cancel payload can set stateVersion.
- Verify a direct database insert of stateVersion is possible only through server-controlled test code and is not exposed through the API.
- Verify status history accepts every lifecycle enum in a synthetic test.

### Status-history integrity

- Existing REQUESTED history still has previousStatus null.
- Existing CANCELLED history still has previousStatus REQUESTED.
- Synthetic future history preserves previous/new enum values.
- No orphaned history rows are possible under foreign-key rules.

### Idempotency and authorization

- Existing same-key/same-fingerprint replay remains 200/200 canonical behavior.
- Same-key/different-fingerprint remains 409.
- CUSTOMER role, ACTIVE status, anonymous, demo-only sessions and suspended-account behavior remain unchanged.
- Same-origin JSON and attacker-origin cases remain 403 before booking-service writes.

### SQLite Trip Connect preservation

Run applicable Trip Connect simulation and local-store tests:

- Existing booking UI and demo journey remain operational.
- Local SQLite snapshot and sessions remain intact.
- No PostgreSQL migration reads or writes the SQLite state.
- No `SimulatedRide` rows are backfilled or linked to `BookingRequest`.
- Existing test browser scenario remains unchanged unless separately authorized.

## 8. Rollback considerations

No rollback is executed in this batch.

Before any future rollback:

1. Close or remove any lifecycle transition writer through configuration, without deleting data.
2. Verify no rows use lifecycle values other than `REQUESTED` and `CANCELLED`:

```sql
SELECT status, count(*)
FROM "BookingRequest"
GROUP BY status;

SELECT "newStatus", count(*)
FROM "BookingRequestStatusHistory"
GROUP BY "newStatus";
```

3. Stop if any lifecycle enum value is used, including synthetic test rows.
4. Drop the lifecycle migration index and search-time constraint.
5. Replace the cancellation constraint with the original REQUESTED/CANCELLED shape.
6. Drop `searchStartedAt`, `searchExpiresAt`, and `stateVersion`.
7. Remove enum values only by replacing the enum type, not by deleting enum labels in place. PostgreSQL migration tools cannot safely remove enum values while dependent columns exist.

A safe enum rollback pattern requires renaming the old enum, creating the original two-value enum, changing both `BookingRequest.status` and `BookingRequestStatusHistory.newStatus`/`previousStatus` to the original type, and dropping the old enum. This is destructive if any new status exists and must stop instead.

Do not use `prisma migrate reset`. Do not use force recreation. Do not remove existing Docker volumes or containers.

## 9. Dispatch activation status

Persistent dispatch remains disabled.

This batch:

- Does not add assignment or offer tables.
- Does not add PIN fields or PIN verification.
- Does not add notification outbox records.
- Does not change driver eligibility or vehicle availability.
- Does not connect `BookingRequest` to `Trip`.
- Does not move SQLite Trip Connect state into PostgreSQL.
- Does not activate dispatch workers or external notifications.
- Does not accept live bookings, payments or real dispatch operations.

Existing `ROVA_DEMO_MODE`, persistent-customer feature gates and Trip Connect simulation behavior remain separate and unchanged.

## 10. Migration and test authorization request

Separate founder approval is required before any migration execution for:

1. Applying this migration to `rova_p1005b1_test` only.
2. Using the exact existing container and volume.
3. Confirming the migration target database and user at `127.0.0.1:55432` immediately before migration.
4. Running the expanded lifecycle compatibility tests.
5. Running the existing nine and fourteen PostgreSQL suites again.
6. Running SQLite Trip Connect preservation tests.
7. Retaining the container and volume after the test cycle.

The migration and implementation are complete within the authorized isolated scope. Future migration or writer implementation requires separate founder authorization.

## 11. Final recommendation

P1-005B.2B is implementation-prepared only. The first code slice should remain limited to:

- The additive enum values.
- `stateVersion` and search timestamps.
- Ordinary status/search-expiry index.
- Lifecycle-compatible cancellation and search constraints.
- Schema and migration compatibility tests.

No writer, assignment, offer, PIN, outbox or unique active-customer index should be added in this batch. Founder review should approve the exact migration and test target before execution.
