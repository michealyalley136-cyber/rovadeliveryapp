# ROVA FIN-002A - Initial Financial Architecture Design

**Branch:** `dev/customer-system`
**Policy reference:** ROVA-FIN-001
**Result:** ARCHITECTURE DESIGN COMPLETE / NOT IMPLEMENTED OR ACTIVATED
**Launch readiness:** 52/100, unchanged

## 1. Scope and boundaries

FIN-002A defines the architecture for future customer payments, driver earnings, ROVA commissions and weekly payouts. It does not implement or activate financial services.

The design preserves the existing boundaries:

- Persistent `BookingRequest` remains the canonical booking/customer request aggregate.
- Trip lifecycle and assignment state remain separate from accounting until an approved verified transition joins them.
- Trip Connect is development-only SQLite simulation state.
- The existing demo `LedgerEntry`/`Trip` records are illustrative demo data, not payable earnings.
- No payment credentials, live provider calls, workers or payout activation are included.

## 2. Existing compatibility

### Booking foundation

`BookingRequest` already provides:

- Authenticated customer ownership.
- RIDE/TAXI service records.
- Route facts and provider metadata.
- Customer-scoped create idempotency.
- REQUESTED/CANCELLED lifecycle history.
- Transactional existing create/cancel behavior.

It can provide a stable business reference for a future collection transaction, but it must not become the ledger. Payments and payouts must reference immutable financial records, not booking UI state.

### Legacy Trip and Ledger

The existing `Trip` model has:

- Customer/operator identity.
- Legacy trip status vocabulary.
- Estimated/final fare fields.
- LedgerEntry relations.

The existing `LedgerEntry` model is operator-oriented and stores `CREDIT`/`DEBIT`, a category and integer pesewas. It lacks:

- Double-entry account arms.
- Account separation for driver liability and ROVA revenue.
- Immutable entry constraints.
- Payment transaction and provider reconciliation identity.
- Payout batch and payout status.
- Refund/reversal/dispute provenance.
- Cleared and available-balance semantics.
- Idempotency keys for earnings and payout entries.

It is therefore a legacy/demo foundation, not the new authoritative financial ledger. FIN-002B may extend or replace it through reviewed additive migrations; it must not mutate old ledger rows or treat demo entries as real balances.

### Trip Connect

SQLite Trip Connect stores fictional rides and PINs for local simulation. It must never emit financial settlement events. Any future production adapter must require a verified persisted trip/booking record and cleared provider funds before posting earnings.

## 3. Accounting model

Use an append-only double-entry ledger. Monetary values are integer pesewas. No floating-point money fields are used.

### Accounts

Required account types:

- `CUSTOMER_COLLECTION_CLEARING`: customer funds awaiting/under verification.
- `ROVA_REVENUE`: earned ROVA commission.
- `DRIVER_LIABILITY`: funds owed to a driver.
- `PARTNER_LIABILITY`: optional partner liability when contracts apply.
- `PAYOUT_CLEARING`: funds reserved or submitted for payout.
- `PROCESSING_FEE_EXPENSE`: ROVA-paid processing fees.
- `ADJUSTMENT`: approved reversals, refunds or disputes.
- `CASH_COMMISSION_RECEIVABLE`: reserved for the policy's future cash commission process, but no vehicle or lending feature.

Every journal transaction has entries which sum to zero by currency. No entry or journal may be updated or deleted after posting. Corrections use a reversing journal and a new adjustment journal.

### Posting sources

Allowed source types:

- `CUSTOMER_PAYMENT`
- `SERVICE_EARNING`
- `PAYOUT`
- `REFUND`
- `REVERSAL`
- `DISPUTE_ADJUSTMENT`
- `PROCESSING_FEE`
- `FINAL_SETTLEMENT`

Demo, test and Trip Connect source types must be unavailable to the real posting service.

## 4. Proposed schema

Schema changes require separate founder approval and migration execution.

### FinancialAccount

```text
FinancialAccount
- id
- key             unique stable account key
- accountType     CUSTOMER_CLEARING | DRIVER_LIABILITY | ROVA_REVENUE | ...
- ownerUserId?    server-derived person/entity ownership
- operatorProfileId?
- currency        GHS
- active
- createdAt
```

Indexes:

- unique `[ownerUserId, accountType, currency]` where owner exists.
- unique `[key, currency]`.
- ordinary `[accountType, active]`.

### FinancialJournal

```text
FinancialJournal
- id
- reference       unique
- transactionKey  unique idempotency key
- sourceType
- sourceId
- status          PENDING | POSTED | REVERSED | FAILED
- currency        GHS
- description
- createdAt
- postedAt?
- reversedAt?
- reversalJournalId?
```

The unique `transactionKey` prevents duplicate journal posting. The unique reference is used by audit, reconciliation and support.

### LedgerLine

```text
LedgerLine
- id
- journalId
- accountId
- direction       DEBIT | CREDIT
- amountPesewas
- balancePesewasAfter?  optional snapshot for diagnostics only
- currency        GHS
- createdAt
```

Rules:

- No update/delete API or Prisma mutation is exposed.
- `amountPesewas > 0`.
- Journal lines sum zero.
- `balancePesewasAfter` is never authoritative; balances are derived or cached from posted journals.
- A database trigger or constraint verifies journal completeness.

### FinancialTransaction

```text
FinancialTransaction
- id
- kind            CUSTOMER_COLLECTION | SERVICE_EARNING | PAYOUT | REFUND | REVERSAL | ADJUSTMENT
- bookingRequestId?
- verifiedTripId?
- customerId?
- operatorProfileId?
- grossPesewas
- commissionPesewas
- driverEarningPesewas
- currency        GHS
- status          PENDING | CLEARED | HOLD | DISPUTED | PAID | FAILED | REVERSED
- idempotencyKey
- requestFingerprint
- providerName?
- providerReference?
- clearedAt?
- createdAt
- updatedAt
```

Unique:

- `[idempotencyKey, kind]` or a service-wide action-key unique constraint.
- provider reference scoped to provider.
- verified trip reference, if one approved trip model owns that source.

No ledger row is posted for a pending or disputed collection.

### PayoutBatch

```text
PayoutBatch
- id
- cutoffAt
- reconciliationStatus
- status          SCHEDULED | PROCESSING | COMPLETED | FAILED | UNDER_REVIEW
- scheduledFor
- totalPesewas
- transactionCount
- idempotencyKey
- createdAt
- approvedByUserId?
```

### Payout

```text
Payout
- id
- batchId?
- operatorProfileId
- recipientAccountId
- amountPesewas
- feePesewas
- status          SCHEDULED | PROCESSING | PAID | FAILED | REVERSED | UNDER_REVIEW
- idempotencyKey
- providerReference?
- providerName?
- requestedAt
- submittedAt?
- settledAt?
- failedAt?
- failureReasonCode?
- createdAt
- updatedAt
```

No payout may move from `SCHEDULED` to `PROCESSING` unless every source earning is cleared and not held/disputed.

### RecipientAccount

```text
RecipientAccount
- id
- operatorProfileId
- provider
- method          MOBILE_MONEY | BANK
- network          MTN | TELECEL | AT | BANK
- accountNumberEncrypted
- accountDigest
- status          PENDING_VERIFICATION | VERIFIED | REJECTED | SUSPENDED
- verificationExpiresAt?
- verifiedAt?
- createdAt
- updatedAt
```

The digest is used for uniqueness/deduplication. Raw mobile-money or bank numbers are encrypted at rest and never appear in ledger descriptions or logs.

A verified recipient change requires re-verification and, for high risk, the policy's 24-hour review period.

### Dispute and Adjustment

```text
FinancialDispute
- id
- transactionId
- reasonCode
- description
- evidenceReference
- status
- holdPesewas
- openedAt
- resolvedAt?
- resolvedByAdminId?

FinancialAdjustment
- id
- transactionId
- adjustmentType
- amountPesewas
- reason
- evidenceReference
- actorAdminId
- status
- journalId?
- createdAt
```

Adjustments require finance authorization, a reviewed reason/evidence reference and independent review for extraordinary values. Dispute hold only covers the documented amount.

## 5. Service boundaries

### Financial verification service

The only service allowed to create payable earnings should accept:

- A verified persistent booking/trip reference.
- A server-derived operator profile.
- Gross fare and commission configuration snapshot.
- Cleared provider transaction reference.
- Completion verification.

It rejects any source with:

- Trip Connect/SQLite provenance.
- Missing verification.
- Pending, disputed or reversed funds.
- Unknown operator identity.
- Duplicate service reference.
- Commission/earning arithmetic mismatch.

### Financial posting service

This service validates and posts immutable journals inside one PostgreSQL transaction:

- Lock source transaction.
- Check idempotency key/fingerprint.
- Verify source status and balances.
- Post debit/credit lines totaling zero.
- Mark source posted/cleared.
- Add audit and outbox rows.
- Commit atomically.

External provider calls never run inside this transaction.

### Payout service

This service creates or schedules a payout only after:

- The operator account is verified.
- Recipient account is verified.
- Cleared earnings are reconciled.
- The policy threshold or 30-day rule is satisfied.
- No undisputed hold exceeds the permitted amount.
- No duplicate batch/payout key exists.

For concurrent payout requests, lock the operator payout state and rely on one active payout partial unique index or status predicate. Only a single `Payout` row may be `SCHEDULED` or `PROCESSING` for an operator until final settlement.

### Reconciliation service

Daily reconciliation must compare:

- Booking/verified-trip records.
- Collection transactions.
- Ledger journals.
- Provider settlement references.
- Payout submissions and settlement outcomes.
- Processing fee records.

Exceptions produce a reconciliation item and do not silently change balances.

### Provider adapter

Use a provider-independent interface:

```text
PaymentProviderAdapter
- initiateCollection
- initiatePayout
- getTransactionStatus
- verifyWebhook
- normalizeStatus
- getProviderReference
```

Implementations:

- Hubtel adapter: future approved sandbox.
- Paystack adapter: future approved sandbox.
- Other adapter behind the same interface.

The adapter layer must:

- Use HTTPS and managed secrets.
- Reject untrusted webhook origins/signatures.
- Pin provider callbacks and validate payload schema.
- Preserve raw provider event IDs only in provider data records.
- Send a stable ROVA idempotency key.
- Never expose credentials or account numbers.
- Return provider-neutral statuses and normalized failure codes.

No provider implementation will be activated during FIN-002A or FIN-002B without separate authorization.

## 6. Financial flows

### Customer Mobile Money collection

1. Persistent booking/trip is server-authorized and has a verified completion prerequisite.
2. Create a `FinancialTransaction` in `PENDING` with customer, booking, amount and unique key.
3. Provider adapter submits a collection request with ROVA idempotency key.
4. Provider returns pending/failed/success status or sends a signed webhook.
5. Reconcile the provider event and mark collection `CLEARED` or `FAILED`/`UNDER_REVIEW`.
6. Post the customer collection journal atomically:

```text
Debit: Customer collection clearing
Credit: ROVA receivable or clearing account
```

7. Only after verified trip completion, commission split and cleared funds do earnings service post:

```text
Debit: ROVA revenue/settlement clearing
Credit: Driver liability
Credit: ROVA commission revenue
```

Exact account mapping depends on custody/reconciliation policy and must be reviewed with the Ghanaian financial adviser before production.

### Commission and earnings posting

Example: gross fare GH₵25.00, 15% ROVA commission:

- Gross: 2500 pesewas.
- Commission: 375 pesewas.
- Driver earning: 2125 pesewas.

```text
Debit  ROVA settlement clearing  2500
Credit ROVA commission revenue   375
Credit Driver liability          2125
```

The gross settlement and earning split must reconcile exactly. ROVA commission is never deducted again from the driver's earning.

### Weekly payout eligibility

Ghana time is UTC+0. Earnings accumulate Monday 00:00 through Sunday 23:59:59. Sunday cutoff is the transaction freeze; reconciliation occurs Monday and Tuesday; eligible batch submission is Wednesday by 15:00 Ghana time.

For an operator:

- Available balance = cleared driver-liability credits minus posted payouts, reversals, lawful adjustments and holds.
- Eligible = available for all ordinary balances at/above 10000 pesewas.
- Below threshold = carry forward.
- Account closed = full undisputed balance eligible.
- Small balance = eligible at the next Wednesday when oldest cleared earning reaches 30 calendar days.

Example carry-forward:

- Week 1 cleared balance: 6400 pesewas.
- Balance is below GH₵100 and remains recorded as liability.
- Week 2 adds 5200 pesewas.
- Available balance: 11600 pesewas.
- Eligible payout: full 11600 pesewas.

Example 30-day safeguard:

- Available balance: 3500 pesewas.
- Oldest cleared earning is 30 days old.
- The Wednesday batch includes all 3500 pesewas despite being below threshold.

### Payout submission

At batch preparation:

1. Lock the operator payout state and source earning rows.
2. Calculate balance from immutable journals.
3. Create a payout row and outbox intent under one transaction.
4. Transition payout to `PROCESSING` only after reserve.
5. Adapter submits with provider and ROVA idempotency keys.
6. Provider response records submission; provider final settlement remains pending.

Payout completion journal:

```text
Debit  Payout clearing or DRIVER_LIABILITY
Credit Payout clearing/cash or provider settlement account
```

Exact external-custody mapping depends on provider settlement and must be reviewed before activation.

### Failures and reversals

A failed or reversed transfer:

- Keeps the funds owed to the driver unless a separate valid adjustment exists.
- Creates a reversal journal, never edits the original payout journal.
- Stores provider reference and failure code.
- Queues controlled retry with a distinct retry key and the original payout reference context.
- Never retries unknown provider status as a confirmed transfer.

A confirmed refund:

- Opens or modifies hold/adjustment state.
- Posts a reversing customer/driver journal as authorized.
- Marks associated earnings and payout eligibility as recomputed.
- Records approving actor and evidence.

A dispute holds only its documented amount; it does not erase unrelated earnings.

### Account closure

Final settlement bypasses the GH₵100 threshold. It requires:

- Operator account closure state.
- Reconciliation complete.
- No unresolved high-risk dispute.
- Verified alternative recipient if the primary account is unavailable.
- Approved operations/finance action.

The final payout is posted and tracked exactly like ordinary payouts, except ordinary threshold eligibility is overridden and no final balance can remain payable after a confirmed successful transfer unless an unresolved hold remains.

## 7. Concurrency controls

Required PostgreSQL protections:

- Unique `FinancialJournal.transactionKey` for duplicate posting.
- Unique provider reference per provider.
- Unique payout idempotency key per operator/action.
- Partial unique active payout for each operator.
- Conditional status/version updates for payout state.
- Row locks on earning totals or operator balance state.
- `SERIALIZABLE` only if a specific invariant cannot be expressed with locks/constraints.

All balance-affecting calculations run in transactions. Application totals are derived from ledger lines or maintained as auditable cached balances with a recomputation/reconciliation process.

No in-memory balance, demo-store ledger or process-local queue is authoritative.

## 8. Double-entry examples

### Collection

Gross customer payment: 2500 pesewas.

```text
Debit  Customer collection clearing  2500
Credit ROVA clearing liability       2500
```

### Earnings after clearance

15% commission:

```text
Debit  ROVA clearing liability  2500
Credit ROVA commission revenue   375
Credit Driver liability          2125
```

### Payout

Payout of 2125 pesewas:

```text
Debit  Driver liability  2125
Credit Payout clearing    2125
```

Provider settlement confirmation:

```text
Debit  Payout clearing       2125
Credit Bank/provider clearing 2125
```

The provider custody account mapping is implementation-specific and must match a licensed provider reconciliation model.

### Refund

Refund of 500 pesewas:

```text
Debit  ROVA commission revenue/clearer?  500
Credit Customer collection/refund clearing 500
```

The exact account split is resolved with accounting advice and must include a reversal of the original earnings split where a completed trip is reversed.

## 9. Administrative authorization

Add purpose-specific admin/finance permissions:

- `FINANCE_READ`
- `FINANCE_RECONCILE`
- `FINANCE_ADJUSTMENT_CREATE`
- `FINANCE_ADJUSTMENT_APPROVE`
- `PAYOUT_EXCEPTION_APPROVE`
- `RECIPIENT_ACCOUNT_APPROVE`
- `FINANCIAL_EXPORT`

Recommended separation:

- SUPER_ADMIN: emergency governance only, no unilateral ordinary payout approval.
- Operations admin: read, dispute hold and documented adjustments, subject to approval.
- Finance approver: payout exceptions and reconciliation sign-off.
- View-only: dashboard/report access only.

Two-person approval is recommended for extraordinary payouts and retroactive adjustments. All finance mutations produce immutable audit and actor records.

## 10. Test strategy

### Pure unit tests

- Integer pesewa validation and overflow.
- Commission rounding and exact sum.
- GH₵100 threshold.
- Below-threshold carry-forward.
- 30-calendar-day boundary.
- Account closure override.
- No negative available balance.
- Refund/reversal arithmetic.
- Ghana Monday/Sunday UTC boundary.
- Wednesday payout eligibility.

### Domain integration tests

- Completed verified trip posts exactly one earnings journal.
- Pending/disputed/reversed provider funds post nothing.
- Duplicate earning key posts once.
- Duplicate payout key creates one payout.
- Concurrent payouts allow exactly one active transfer.
- Refund reverses with equal and opposite entries.
- Dispute hold affects only documented amount.
- Failed/reversed payout restores driver liability.
- Restart/recovery leaves no duplicate external submission.
- Simulated trip source is rejected by verification service.

### Provider sandbox tests

- Collection initiation and signed webhook.
- Payout initiation and terminal-status reconciliation.
- Duplicate and replayed webhooks.
- Unknown, pending and timeout states.
- Provider credential and account encryption checks.
- No live credentials or real-money endpoints.

### Security tests

- Missing/attacker origin and wrong content type.
- Unauthorized finance role.
- Foreign account/recipient access.
- Admin override audit.
- Sensitive account-number log prevention.
- Idempotency fingerprint conflict.
- Secret-free provider configuration.

## 11. Implementation sequence

### Phase FIN-002B: pure financial foundation

Implement pure modules and tests only:

- Pesewa helpers.
- Commission split.
- Ghana settlement calendar.
- Threshold/carry-forward/30-day rules.
- Verified earnings eligibility types.
- Feature gate: `PAYMENTS_ENABLED=false` and `PAYOUTS_ENABLED=false` defaults.
- No database or provider code.

### Phase FIN-002C: schema proposal and migration

Separate approval required:

- FinancialAccount.
- FinancialJournal.
- LedgerLine.
- FinancialTransaction.
- Payout, PayoutBatch and RecipientAccount.
- Dispute and Adjustment records.
- Provider event data.
- Partial unique and immutability constraints.

Apply only to the explicitly authorized disposable database first.

### Phase FIN-002D: posting and reconciliation services

- Journal transaction posting.
- Verified-trip-to-earnings integration.
- Balance derivation and reconciliation report.
- Daily commission rollups.
- Refund/reversal/dispute adjustment services.

### Phase FIN-002E: payout orchestration

- Recipient verification.
- Payout eligibility and batch creation.
- Outbox and provider adapter interfaces.
- Unknown-status/retry handling.
- Finance dashboard and two-person approval.

No phase activates live providers or real money.

## 12. Migration and operation risks

Primary risks:

- Existing `LedgerEntry` semantics may be conflated with production liability.
- Legacy `Trip` and persistent `BookingRequest` can become competing financial sources.
- Provider finality differs from submission status.
- Mobile-network and account-verification state can change after payout setup.
- Ghana legal/employee classification and tax treatment remain unresolved.
- A refund may invalidate an already paid or carried driver earning.
- Timezone/week cutoff implementation can vary by server configuration.
- Cache/derived balance drift can disagree with ledger lines.
- Background workers can retry provider calls before final status is known.

Mitigations:

- No migration until accounting model is approved.
- Keep legacy ledger read-only and isolated.
- Require explicit verified-trip provenance.
- Store provider reference and event identity.
- Recompute balance from posted immutable lines.
- Use separate hold/reversal/dispute records.
- Use database idempotency and row locks.
- Keep external payout workers disabled.

## 13. Approval gates

Before FIN-002B or FIN-002C:

1. Founder approves FIN-001 policy treatment of threshold, carry-forward and 30-day settlement.
2. Ghanaian legal/financial advisers confirm tax, employee/partner classification and fee treatment.
3. A licensed Mobile Money provider is contractually approved.
4. Account custody and journal account mapping is reviewed.
5. Finance permissions and two-person approvals are approved.
6. Migration target and schema review are separately authorized.
7. Provider sandbox credentials are approved and stored outside Git.

No migration or real-money activation is authorized by FIN-002A.

## 14. Recommendation

Proceed to FIN-002B only with pure calculation and payout-eligibility modules, unit tests and feature-gated interfaces. Do not create provider adapters that make network calls or persist financial balances in this batch.
