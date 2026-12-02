# ROVA FIN-002B.1 - Financial Calculation Refinement Report

**Branch:** `dev/customer-system`
**Policy reference:** ROVA-FIN-001
**Architecture reference:** ROVA-FIN-002A
**Result:** CALCULATION REFINEMENTS IMPLEMENTED / NO LIVE ACTIVATION
**Launch readiness:** 52/100, unchanged

## 1. Implementation summary

FIN-002B.1 corrects three financial calculation boundaries:

- Wednesday payouts now use an explicit prior-period settlement cutoff and exclude newly earned/cleared amounts after that cutoff.
- The 30-calendar-day safeguard now considers only unpaid outstanding earning balances, not fully settled or adjusted amounts.
- Food allocations are explicit multi-party splits among restaurant, delivery partner, ROVA commission and ROVA processing fees.

No Prisma schema, migration, ledger write, provider call, worker, payout activation or SQLite behavior was changed.

## 2. Exact files changed

- `src/lib/financial-calculations.ts`
  - Added explicit `settlementCutoffAt` support.
  - Added `calculateGhanaSettlementCutoff()` for the prior-Sunday cutoff and current-period start.
  - Added `earnedAt` support and separate settlement, adjustment and hold fields per earning reference.
  - Excludes earnings earned after the settlement cutoff from ordinary Wednesday payout eligibility.
  - Account closure bypasses the period cutoff.
  - Applies per-earning and aggregate paid/adjusted/held deductions FIFO from outstanding earnings.
  - Calculates 30-day age from the oldest remaining outstanding earning only.
  - Added `calculateFoodAllocation()` for exact restaurant/delivery/ROVA party reconciliation.

- `src/server/__tests__/financial-calculations.test.ts`
  - Added Monday-to-Wednesday and previous-period cutoff tests.
  - Added prior-period-only and next-period exclusion tests.
  - Added partially settled older earning tests.
  - Added fully settled older earning tests.
  - Added adjustment and remaining-balance tests.
  - Added exact food-party allocation tests.
  - Preserved commission, threshold, carry-forward, refund, dispute and feature-gate tests.

- `ROVA_FIN_002B_1_CALCULATION_REFINEMENT_REPORT.md`

No migration or database file was changed.

## 3. Weekly settlement cutoff

Ghana observes UTC year-round. The implementation calculates settlement boundaries as UTC timestamps:

- Current Monday: `mondayStart`.
- Previous Sunday cutoff: `7 days after Monday minus 1 millisecond`.
- New Monday-through-Wednesday period: earnings after the previous-Sunday cutoff.

`calculateGhanaSettlementCutoff(now)` returns:

- `cutoff`: the prior Sunday 23:59:59.999 boundary.
- `currentPeriodStart`: Monday 00:00:00.000 for the week containing `now`.

For ordinary Wednesday payouts, earning eligibility requires an earning timestamp on or before the cutoff. A cleared earning created or cleared in the Monday-Wednesday period is not included merely because its status is CLEARED.

Account closure is the explicit exception: the account-closure path includes remaining eligible balances without applying the ordinary cutoff.

## 4. Thirty-day outstanding-balance protection

The 30-day calculation no longer uses all cleared earnings. It builds a FIFO sorted list of outstanding unpaid earning amounts:

1. Verify real persistent earning source and cleared status.
2. Exclude earnings later than the settlement cutoff for ordinary payouts.
3. Subtract settled, adjustment and held amounts for each earning reference.
4. Remove fully settled earnings.
5. Remove global paid, adjustment and hold deductions FIFO across remaining earnings.
6. Select the oldest remaining cleared timestamp.
7. Compare that timestamp against the settlement cutoff, not the full gross earning total or already settled history.

This prevents an old fully settled earning from triggering the 30-day safeguard for a newer unpaid balance.

Partial payouts and adjustments reduce only the outstanding balance while remaining age is retained for the unpaid portion.

## 5. Multi-party food allocation

Food order collections must not assume that the delivery partner receives the entire gross amount after ROVA commission.

FIN-002B.1 introduces an exact allocation primitive:

```text
gross
= restaurant allocation
+ delivery-partner allocation
+ ROVA commission
+ ROVA processing fee
```

Rules:

- Ride and taxi commission calculations remain unchanged.
- ROVA processing fees are expenses, not restaurant or delivery-partner earnings.
- Every food allocation must reconcile exactly to gross pesewas.
- The module rejects unmatched allocations rather than silently attributing the remainder.
- Restaurant, driver/delivery partner and ROVA contracts require future approved rate configurations.

## 6. Rounding and safety

The existing integer-pesewa model remains unchanged:

- Non-negative safe-integer amounts only.
- BigInt commission multiplication before final safe-integer conversion.
- Deterministic half-up basis-point rounding.
- Gross equals commission plus driver or partner allocations.
- Negative and unmatched balances throw errors.
- Duplicate earning references remain rejected.
- Trip Connect simulation and manual-test earning sources remain rejected.

## 7. Feature gate status

The implementation preserves:

- `PAYMENTS_ENABLED=false` unless explicitly enabled.
- `PAYOUTS_ENABLED=false` unless explicitly enabled.
- No provider adapter calls.
- No ledger or payout database writes.
- No Prisma schema or migration changes.
- No SQLite simulation changes.

## 8. Test results

### FIN-002B.1 focused suite

27/27 passed:

- Previous-Sunday cutoff and current-period exclusion.
- Prior unpaid period inclusion.
- GH₵100 threshold and full-balance payout.
- Multiple-period carry-forward.
- Oldest unpaid outstanding earning age.
- Fully settled older earning exclusion.
- Partial payout and adjustment remaining balance.
- 30-calendar-day boundary.
- Non-Wednesday carry-forward.
- Account-closure threshold override.
- Exact restaurant/delivery/ROVA food allocations.
- Reconciliation mismatch rejection.
- Commission, refund, dispute and overflow safety.
- Feature-gate default/opt-in behavior.

### Existing PostgreSQL suites

- Booking database integration: 10/10 passed.
- Customer identity database integration: 14/14 passed.

### SQLite Trip Connect preservation

- Trip Connect API/local-store/simulation suites: 40/40 passed.

### Full Vitest suite

- 54 test files passed.
- 2 test files skipped.
- 380 tests passed.
- 24 PostgreSQL tests skipped by default opt-in mode.

### Static and migration checks

- `npm run typecheck`: PASS.
- `npm run lint`: PASS.
- `git diff --check`: PASS.
- Prisma migration status: 9 migrations found, database schema up to date.
- No migration, schema or database write was made for FIN-002B.1.

## 9. Remaining risks

- Clearing and earned timestamps must be supplied consistently by future ledger integration.
- The policy's Wednesday 3 PM submission timing is represented as Wednesday eligibility, not a provider submission deadline or clock scheduler.
- Ghana settlement cutoff currently uses UTC; this is correct for Ghana's UTC year-round timezone but future locale-aware policy should be explicit in a shared timezone service.
- Per-earning settled/adjustment/hold fields are domain primitives, not persisted ledger data.
- Food party rates and contract terms remain externally governed and require legal/commercial approval.
- Processing fee treatment must be reconciled to provider settlement records before activation.
- Pending and disputed amounts remain excluded until an approved ledger verification service clears them.

## 10. Recommendation for FIN-002C

FIN-002C should add persistence only after separate schema approval:

- Earning reference, earning timestamp and clearing timestamp fields.
- Settled, adjusted and held earning amounts or equivalent ledger-derived views.
- Immutable double-entry postings for gross, commission, party allocations and payouts.
- Settlement cutoff snapshots for each batch.
- FIFO outstanding-balance ledger derivation.
- Provider-neutral payout and reconciliation records.
- Finance authorization and audit permissions.

No migration or provider activation is authorized by FIN-002B.1.
