# ROVA FIN-002B - Financial Calculation Implementation Report

**Branch:** `dev/customer-system`
**Policy reference:** ROVA-FIN-001
**Architecture reference:** ROVA-FIN-002A
**Result:** PURE FINANCIAL FOUNDATION IMPLEMENTED / NO LIVE PAYMENT ACTIVATION
**Launch readiness:** 52/100, unchanged

## 1. Implementation summary

FIN-002B adds pure, independently testable TypeScript financial calculations for future ROVA payment and earnings processing. It does not create provider calls, database writes, workers, migrations or production payment activation.

The implementation supports:

- Integer-pesewa monetary arithmetic.
- Overflow-safe addition, subtraction and BigInt commission arithmetic.
- Deterministic commission rounding.
- Configurable ROVA commission rates for RIDE, TAXI, FOOD and DELIVERY.
- Exact gross/commission/driver earning reconciliation.
- Ghana UTC week boundaries and Wednesday payout logic.
- GH₵100 minimum payout threshold.
- Carry-forward balances.
- Thirty-calendar-day small-balance settlement.
- Account-closure threshold override.
- Cleared, pending, held and disputed earning separation.
- Verified-persistent-source enforcement.
- Rejection of Trip Connect simulation and manual-test earning sources.
- Duplicate earning reference rejection.
- Refund and dispute arithmetic.
- Negative-balance and invalid-input rejection.
- Default-off `PAYMENTS_ENABLED` and `PAYOUTS_ENABLED` feature gates.

## 2. Exact files changed

### Implementation

- `src/lib/financial-calculations.ts`
  - Integer-pesewa safe arithmetic.
  - Commission calculation and service-rate lookup.
  - Real-source earning verification.
  - Duplicate earning-reference validation.
  - Ghana week and Wednesday schedule helpers.
  - Payout eligibility and carry-forward logic.
  - Thirty-day small-balance settlement.
  - Account-closure threshold override.
  - Refund and dispute arithmetic.

- `src/server/feature-flags.ts`
  - Added `paymentsEnabled` and `payoutsEnabled` default-off values.
  - Added dynamic `isPaymentsEnabled()` and `isPayoutsEnabled()` helpers.

### Tests

- `src/server/__tests__/financial-calculations.test.ts`
  - Commission and rounding tests.
  - Overflow and invalid-input tests.
  - Verified source and duplicate-reference tests.
  - Payout threshold, carry-forward and 30-day tests.
  - Account closure and non-Wednesday tests.
  - Held/pending/disputed arithmetic tests.
  - Refund and dispute tests.
  - Feature-gate tests.

### Documentation

- `ROVA_FIN_002B_FINANCIAL_CALCULATION_IMPLEMENTATION_REPORT.md`

No Prisma schema or migration file was changed. No provider, worker, API route or SQLite file was added or modified.

## 3. Financial rules implemented

### Commission calculation

Commission is calculated from gross pesewas using basis points:

```text
commission = round_half_up(gross * basis_points / 10000)
driver earning = gross - commission
```

BigInt is used during the multiplication and quotient calculation, preventing unsafe intermediate number overflow. The resulting values must fit JavaScript safe integers.

### Service rates

Rates are supplied by caller-owned configuration. Each RIDE, TAXI, FOOD or DELIVERY service must have an explicit configured basis-point rate. A missing service rate throws an error; the module does not silently use an estimated demo platform fee.

### Payout schedule

Ghana time is treated as UTC in this calculation module because Ghana observes UTC year-round. The module calculates:

- Monday 00:00:00.000 as the earnings-period start.
- Sunday 23:59:59.999 as the weekly cutoff.
- Wednesday as the ordinary payout day.

No background payout submission or Wednesday worker was implemented.

### Threshold and carry-forward

A regular operator payout is eligible only on Wednesday and only if the available cleared balance is at least 10000 pesewas.

If eligible, the complete available balance is returned, not just GH₵100.

Balances below the threshold carry forward in full. Paid payouts, authorized adjustments and documented holds are deducted from cleared earnings.

### Thirty-day safeguard

If an available balance is below the threshold, the oldest cleared earning timestamp is measured against the current time. At 30 calendar days or later, the full balance becomes eligible on Wednesday.

Before Wednesday, or if the balance is not at least 30 days old, it remains carried forward.

### Account closure

When `accountClosed` is true, the threshold and ordinary Wednesday schedule are overridden for calculation purposes and the full available balance is eligible.

This function does not close an account or bypass unresolved holds/disputes by itself. Separate reconciliation and operations authorization remain required.

### Pending, held and disputed amounts

Only entries whose status is `CLEARED`, source is `PERSISTENT_BOOKING_TRIP`, verification is true and cleared timestamp exists contribute to available cleared earnings.

PENDING, HELD and DISPUTED entries remain excluded. HOLD and dispute protection can also be supplied explicitly in `heldPesewas` and adjustments before available balance calculation.

### Duplicate references and simulated earnings

Every earning reference must be non-empty and unique in the supplied domain collection.

Trip Connect simulation and manual-test sources are rejected explicitly. Unverified persistent sources are also rejected.

## 4. Feature gates

The server feature flags now include:

- `PAYMENTS_ENABLED=false` unless explicitly set to `true`.
- `PAYOUTS_ENABLED=false` unless explicitly set to `true`.

Dynamic helpers:

- `isPaymentsEnabled()`.
- `isPayoutsEnabled()`.

No route or worker calls these gates today. They are foundation controls for future provider and payout integrations.

## 5. Test results

### FIN-002B focused suite

19/19 passed:

- Exact commission splits and gross reconciliation.
- Deterministic basis-point rounding.
- Configurable RIDE/TAXI/FOOD/DELIVERY rates.
- Invalid and overflow-risk values.
- Verified persistent earning acceptance.
- Trip Connect and manual-test source rejection.
- Duplicate earning reference rejection.
- Pending, held and disputed exclusion.
- Ghana week boundaries and Wednesday schedule.
- GH₵100 threshold boundary and full-balance payout.
- Below-threshold carry-forward.
- Multiple-week carry-forward.
- 30-day small-balance settlement.
- Non-Wednesday small-balance carry-forward.
- Account closure threshold override.
- Paid payout/adjustment/hold deductions.
- Negative balance rejection.
- Refund and dispute arithmetic.
- Feature-gate default/opt-in behavior.

### Existing isolated PostgreSQL booking suite

10/10 passed on the isolated `rova_p1005b1_test` database:

- Booking authorization and feature gate.
- Motorcycle/taxi persistence.
- Invalid input/idempotency behavior.
- Fresh-client and cross-account reads.
- Pagination.
- Lifecycle compatibility.
- Concurrent cancellation.
- Database uniqueness/foreign-key constraints.
- Demo/simulated storage separation.

### Existing isolated customer identity suite

14/14 passed:

- Activation, reset, session, notification and account constraints.
- All existing customer identity PostgreSQL integration cases passed.

### Existing booking and Trip Connect regression batch

49/49 applicable tests passed, with 10 PostgreSQL cases skipped in default opt-in mode:

- Booking service policy and idempotency.
- Trip Connect API origin/security behavior.
- Independent SQLite connection serialization.
- Active customer and overlapping-trip checks.
- PIN privacy and lockout behavior.
- Trip revision and lease recovery.
- Push deduplication and pause/expiry behavior.

### Full Vitest suite

- 54 test files passed.
- 2 test files skipped.
- 372 tests passed.
- 24 PostgreSQL tests skipped by default unless database opt-in variables are set.

### Static checks

- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- `git diff --check`: PASS.
- Prisma migration status: 9 migrations found; database schema up to date.
- No Prisma schema or migration changes were made for FIN-002B.

## 6. Financial safety findings

### Implemented safeguards

- No floating-point monetary fields or percentage calculations.
- Safe integer range checks for all amounts.
- Deterministic half-up commission rounding.
- Exact allocation reconciliation.
- Cleared-only earning availability.
- Held/disputed/pending exclusions.
- Verified persistent source requirement.
- Simulation and manual-test source rejection.
- Duplicate earning reference rejection.
- Negative balance rejection.
- Processing fees are excluded from the commission split and remain ROVA expense data for a later ledger implementation.
- No vehicle-financing deduction field or behavior exists.

### Remaining domain risks

- Commission rates are caller configuration, not a persistent approved pricing policy.
- Payout eligibility does not yet consume a persistent ledger or reconciled clearing state.
- The module has no provider webhook or transfer status model.
- A real payout cannot be inferred from an amount alone without operator, recipient, provider and clearing verification.
- The module does not classify or settle tax, employee benefits or statutory payments.
- Refund and dispute arithmetic is a design primitive; posting to an immutable ledger is not implemented.
- The 30-day rule requires the source cleared timestamps and operator timezone schedule to come from durable verified records.
- Account closure eligibility does not validate unresolved disputes or recipient account availability.

## 7. FIN-002C recommendations

Before persistence and provider integration:

1. Add an approved immutable double-entry ledger migration.
2. Add FinancialAccount, FinancialJournal, LedgerLine and FinancialTransaction models.
3. Add Payout, PayoutBatch, RecipientAccount, Dispute and Adjustment models.
4. Add database immutability and journal-balance constraints.
5. Add provider-neutral collection and payout adapter interfaces.
6. Add signed webhook verification and provider event deduplication.
7. Add PostgreSQL idempotency and concurrent payout locks.
8. Add verified-trip-to-earning posting after provider clearing.
9. Add two-person finance approvals and audit permissions.
10. Keep the feature gates off and no real-money adapter active until separate founder and Ghanaian legal/provider approvals.

## 8. Restrictions and activation status

FIN-002B changes no Prisma schema or migration. It starts no worker, provider call or payment operation. It does not modify SQLite Trip Connect behavior or the existing booking routes.

No staging or production database was used. No migration was executed. No live payment credentials or real money were used. The launch-readiness score remains 52/100 pending formal reassessment.
