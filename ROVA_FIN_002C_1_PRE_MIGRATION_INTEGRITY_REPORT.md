# ROVA FIN-002C.1 - Pre-Migration Financial Integrity Report

**Branch:** `dev/customer-system`
**Reference:** FIN-002C financial schema design
**Status:** REVIEW COMPLETE / NOT READY FOR MIGRATION AUTHORIZATION
**Migration status:** NOT EXECUTED
**Payments/payouts:** DISABLED
**Launch readiness:** 52/100, unchanged

## Executive decision

FIN-002C contained a useful starting architecture, but it was not safe to authorize for migration. The principal blockers were:

1. `DriverEarning.tripId` depended on the legacy/demo `Trip` model instead of the canonical `BookingRequest`.
2. Allocation integrity checked only one payout at a time; concurrent payouts could reserve the same earning.
3. Failed/reversed payout restoration was not uniquely tied to one release journal.
4. Financial account identity could be changed after posting.
5. Reversal uniqueness, account/currency matching and inverse reversal validation were incomplete.
6. Adjustment idempotency was too coarse for independent partial refunds.
7. Audit sequencing used a database sequence without a serialized hash chain or external checkpoint.

FIN-002C.1 corrects the proposed models and migration design for these issues. It does **not** change `prisma/schema.prisma`, execute a migration, connect a provider, enable a feature gate, or activate a worker.

The design remains a proposal until the exact requirements in section 12 have been completed in a named isolated database.

## 1. Canonical booking integration

### 1.1 Approved source hierarchy

The new production finance schema is independent of:

- `Trip`;
- `LedgerEntry`;
- `SimulatedRide`, `SimulatedAssignment` and `SimulatedOffer`;
- Trip Connect SQLite records;
- demo store data;
- manual test earning references.

The only production earning source is a verified canonical `BookingRequest`.

FIN-002C's `DriverEarning.tripId`, its `Trip` relation and its one-earning-per-trip unique constraint are removed. The replacement is:

```prisma
model DriverEarning {
  id                          String            @id @default(cuid())
  reference                   String            @unique
  bookingRequestId            String
  serviceCompletionEvidenceId String            @unique
  operatorProfileId           String
  transactionId               String            @unique
  journalId                   String            @unique
  status                      EarningStatus     @default(PENDING)
  currency                    FinancialCurrency @default(GHS)
  grossPesewas                BigInt            @db.BigInt
  commissionPesewas           BigInt            @db.BigInt
  amountPesewas               BigInt            @db.BigInt
  processingFeePesewas        BigInt            @default(0) @db.BigInt
  earnedAt                    DateTime
  clearedAt                   DateTime
  settlementCutoffAt          DateTime?
  createdAt                   DateTime          @default(now())
  updatedAt                   DateTime          @updatedAt
  bookingRequest              BookingRequest     @relation(fields: [bookingRequestId], references: [id], onDelete: Restrict)
  completionEvidence          ServiceCompletionEvidence @relation(fields: [serviceCompletionEvidenceId], references: [id], onDelete: Restrict)
  operatorProfile             OperatorProfile   @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  transaction                 FinancialTransaction @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  journal                     FinancialJournal  @relation("EarningJournal", fields: [journalId], references: [id], onDelete: Restrict)
  payoutAllocations           PayoutEarningAllocation[]
  adjustments                 FinancialAdjustment[]
  disputes                    FinancialDispute[]

  @@unique([bookingRequestId])
  @@index([operatorProfileId, status, earnedAt])
  @@index([status, clearedAt])
}
```

`FinancialTransaction.tripId` is also removed. `BookingRequest` remains the only business reference shared by collection, verified completion and earning.

### 1.2 Verified service-completion evidence

`ServiceCompletionEvidence` is a required, one-to-one snapshot of the state that authorized an earning:

```prisma
model ServiceCompletionEvidence {
  id                     String                     @id @default(cuid())
  reference              String                     @unique
  bookingRequestId       String                     @unique
  transactionId          String                     @unique
  operatorProfileId      String
  service                ServiceType
  status                 VerificationEvidenceStatus @default(PENDING)
  bookingStatus          BookingRequestStatus
  bookingStateVersion    Int
  completedAt            DateTime
  assignmentDigest       String
  evidenceDigest         String
  providerName           String
  providerReference      String
  providerEventId        String
  providerSignatureValid Boolean
  providerClearedAt      DateTime
  requestFingerprint     String
  verifiedAt             DateTime?
  verifiedBySystem       String
  createdAt              DateTime                   @default(now())
  bookingRequest         BookingRequest             @relation(fields: [bookingRequestId], references: [id], onDelete: Restrict)
  transaction            FinancialTransaction       @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  operatorProfile        OperatorProfile            @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  providerEvent          ProviderEvent              @relation(fields: [providerEventId], references: [id], onDelete: Restrict)
  earning                DriverEarning?

  @@unique([providerName, providerReference])
  @@index([operatorProfileId, status, completedAt])
}
```

The posting service must require all of the following in one serializable business transition:

1. the booking is `COMPLETED`;
2. the referenced booking `stateVersion` equals the verified evidence version;
3. the server-created assignment digest identifies the earning operator;
4. the expected operator equals the evidence operator;
5. the service is supported by that operator's verified service modes;
6. the evidence is `VERIFIED` and was produced by an approved internal verifier;
7. the linked `FinancialTransaction` is `CLEARED`;
8. the linked `ProviderEvent` has a valid signature and matching provider reference;
9. the provider event amount/fingerprint reconciles with the financial transaction;
10. no duplicate booking, transaction, completion evidence or earning key exists;
11. the source lifecycle has no later cancellation/reversal transition.

The existing `BookingRequest` model does not yet persist an operator assignment. That is an important remaining product prerequisite, not a reason to fall back to `Trip`. The future production dispatch/assignment model must atomically associate the canonical booking, operator and state version before finance can consume it. `assignmentDigest` is a hash of that verified assignment snapshot, never a client assertion.

### 1.3 Future services

The evidence model uses existing `ServiceType` and a generic completion snapshot, preserving a path for:

- motorcycle `RIDE`;
- `TAXI`;
- `FOOD`;
- `DELIVERY`.

Food and delivery extensions may add merchant/order references to separate immutable source-evidence tables. They must still point to one canonical `BookingRequest`, one verified operator/partner assignment and one cleared financial transaction. No service may create earnings through a nullable generic source or a free-text demo/manual source.

### 1.4 Posting guard

The database trigger for `DriverEarning` insertion/update must revalidate:

```sql
CREATE FUNCTION "assert_driver_earning_verified"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  completion "ServiceCompletionEvidence"%ROWTYPE;
  transaction "FinancialTransaction"%ROWTYPE;
  booking "BookingRequest"%ROWTYPE;
  provider_event "ProviderEvent"%ROWTYPE;
BEGIN
  SELECT * INTO completion
  FROM "ServiceCompletionEvidence"
  WHERE "id" = NEW."serviceCompletionEvidenceId"
  FOR KEY SHARE;

  SELECT * INTO transaction
  FROM "FinancialTransaction"
  WHERE "id" = NEW."transactionId"
  FOR KEY SHARE;

  SELECT * INTO booking
  FROM "BookingRequest"
  WHERE "id" = NEW."bookingRequestId"
  FOR KEY SHARE;

  SELECT * INTO provider_event
  FROM "ProviderEvent"
  WHERE "id" = completion."providerEventId"
  FOR KEY SHARE;

  IF completion."status" <> 'VERIFIED'
     OR completion."bookingRequestId" <> NEW."bookingRequestId"
     OR completion."operatorProfileId" <> NEW."operatorProfileId"
     OR completion."transactionId" <> NEW."transactionId"
     OR completion."bookingStatus" <> 'COMPLETED'
     OR booking."status" <> 'COMPLETED'
     OR completion."bookingStateVersion" <> booking."stateVersion"
     OR transaction."status" <> 'CLEARED'
     OR transaction."bookingRequestId" <> NEW."bookingRequestId"
     OR transaction."operatorProfileId" <> NEW."operatorProfileId"
     OR provider_event."signatureValid" IS NOT TRUE
     OR provider_event."providerReference" <> completion."providerReference"
     OR provider_event."providerReference" <> transaction."providerReference"
     OR NEW."commissionPesewas" < 0
     OR NEW."amountPesewas" < 0
     OR NEW."processingFeePesewas" < 0
     OR NEW."commissionPesewas" + NEW."amountPesewas" <> NEW."grossPesewas"
  THEN
    RAISE EXCEPTION 'earning requires canonical completed booking and provider clearance';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "DriverEarning_verified_source"
BEFORE INSERT OR UPDATE ON "DriverEarning"
FOR EACH ROW
EXECUTE FUNCTION "assert_driver_earning_verified"();
```

The trigger is defense in depth. The application service must also validate completion evidence, operator authorization, pricing snapshot and amount/fingerprint before beginning the posting transaction.

## 2. Payout integrity

### 2.1 Allocation states

The allocation amount is immutable after creation. Allowed state meanings are:

| State | Liability effect | Allowed transition |
|---|---|---|
| `RESERVED` | counts as unavailable | `SETTLED` on confirmed paid payout; `RELEASED` on confirmed pre-settlement failure/cancellation |
| `SETTLED` | remains unavailable and is no longer owed | `REVERSED` only on confirmed provider reversal/refund |
| `RELEASED` | no longer unavailable | terminal; original failure cannot be released twice |
| `REVERSED` | restored to outstanding liability | terminal |

The previous FIN-002C `PayoutAllocationStatus` remains, but `releasedAt` is added beside `settledAt` and `reversedAt`.

### 2.2 All-active-payout total

The current over-allocation risk is removed by locking the earning row and summing **all** active allocations across the database:

```sql
CREATE FUNCTION "assert_earning_allocation_available"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  earning "DriverEarning"%ROWTYPE;
  allocated BIGINT;
  held BIGINT;
  adjusted BIGINT;
  proposed BIGINT;
BEGIN
  SELECT * INTO earning
  FROM "DriverEarning"
  WHERE "id" = NEW."earningId"
  FOR UPDATE;

  SELECT COALESCE(SUM("amountPesewas"), 0) INTO allocated
  FROM "PayoutEarningAllocation"
  WHERE "earningId" = NEW."earningId"
    AND "status" IN ('RESERVED', 'SETTLED')
    AND "id" <> COALESCE(NEW."id", '');

  SELECT COALESCE(SUM("holdPesewas"), 0) INTO held
  FROM "FinancialDispute"
  WHERE "earningId" = NEW."earningId"
    AND "status" IN ('OPEN', 'UNDER_REVIEW');

  SELECT COALESCE(SUM("amountPesewas"), 0) INTO adjusted
  FROM "FinancialAdjustment"
  WHERE "earningId" = NEW."earningId"
    AND "status" = 'POSTED'
    AND "adjustmentType" IN (
      'REFUND', 'CONTRACTUAL_DEDUCTION', 'COMMISSION_CORRECTION'
    );

  proposed := allocated +
    CASE WHEN NEW."status" IN ('RESERVED', 'SETTLED')
      THEN NEW."amountPesewas" ELSE 0 END;

  IF NEW."amountPesewas" <= 0
     OR proposed + held + adjusted > earning."amountPesewas"
  THEN
    RAISE EXCEPTION 'payout allocation exceeds outstanding earning liability';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "PayoutAllocation_outstanding_guard"
BEFORE INSERT OR UPDATE OF "earningId", "amountPesewas", "status"
ON "PayoutEarningAllocation"
FOR EACH ROW
EXECUTE FUNCTION "assert_earning_allocation_available"();
```

The `FOR UPDATE` lock serializes competing workers on the same earning. The one-active-payout-per-operator partial index remains a second defense, but is not relied on for the earning-allocation invariant.

All payout allocations and their total must be committed in the same transaction as the payout `RESERVED` transition and reservation journal.

### 2.3 Immutable allocation amount

Once inserted, `earningId`, `payoutId` and `amountPesewas` must not be changed. Only state/timestamp transitions are allowed:

```sql
CREATE FUNCTION "assert_allocation_identity_immutable"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."earningId" <> OLD."earningId"
     OR NEW."payoutId" <> OLD."payoutId"
     OR NEW."amountPesewas" <> OLD."amountPesewas"
  THEN
    RAISE EXCEPTION 'payout allocation identity and amount are immutable';
  END IF;

  IF NOT (
    OLD."status" = 'RESERVED' AND NEW."status" IN ('SETTLED', 'RELEASED')
    OR OLD."status" = 'SETTLED' AND NEW."status" = 'REVERSED'
    OR OLD."status" = NEW."status"
  ) THEN
    RAISE EXCEPTION 'invalid payout allocation state transition';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "PayoutAllocation_state_guard"
BEFORE UPDATE ON "PayoutEarningAllocation"
FOR EACH ROW
EXECUTE FUNCTION "assert_allocation_identity_immutable"();
```

### 2.4 Payout release journal

FIN-002C's separate `reversalJournalId` is replaced by a single `releaseJournalId`. This is the unique journal which restores a failed or reversed payout:

```prisma
model Payout {
  // Existing reviewed fields remain unchanged.
  releaseJournalId String? @unique
  releaseJournal   FinancialJournal? @relation(
    "PayoutReleaseJournal",
    fields: [releaseJournalId],
    references: [id],
    onDelete: Restrict
  )
}
```

Effects:

- a pre-settlement failure uses one release journal and `RESERVED -> RELEASED` allocation transitions;
- a confirmed settled transfer reversal uses one release journal and `SETTLED -> REVERSED` transitions;
- a subsequent retry uses a distinct payout/idempotency key;
- duplicate failure/reversal webhooks encounter the terminal state and do not restore again.

The `FAILED` or `REVERSED` transition must be rejected unless:

1. `releaseJournalId` identifies a posted release journal;
2. every formerly active allocation is in the corresponding terminal restored state;
3. the restored allocation sum equals the original payout amount;
4. no earlier release journal exists.

### 2.5 Pure calculation support

`calculateEarningAllocationSummary` was added to [financial-calculations.ts](/workspaces/rovadeliveryapp/src/lib/financial-calculations.ts). It:

- counts all `RESERVED` and `SETTLED` allocations;
- excludes `RELEASED` and `REVERSED` allocations;
- rejects duplicate allocation identifiers;
- subtracts documented holds/adjustments once;
- rejects a total above the earning amount.

Focused tests cover aggregate over-allocation, released/reversed liability restoration and duplicate allocation records.

## 3. Accounting protections

### 3.1 Financial-account immutability

Before any ledger posting, account activation/configuration may be prepared. After the first ledger line exists, these fields are immutable:

- owner user;
- operator profile;
- account type;
- currency;
- stable account key.

`active` may change only through an approved administrative transaction.

```sql
CREATE FUNCTION "protect_financial_account_identity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    NEW."key" <> OLD."key"
    OR NEW."ownerUserId" IS DISTINCT FROM OLD."ownerUserId"
    OR NEW."operatorProfileId" IS DISTINCT FROM OLD."operatorProfileId"
    OR NEW."accountType" <> OLD."accountType"
    OR NEW."currency" <> OLD."currency"
  ) AND EXISTS (
    SELECT 1 FROM "LedgerLine" WHERE "accountId" = OLD."id"
  ) THEN
    RAISE EXCEPTION 'posted financial account identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FinancialAccount_identity_guard"
BEFORE UPDATE ON "FinancialAccount"
FOR EACH ROW
EXECUTE FUNCTION "protect_financial_account_identity"();
```

Partner categories have separate account keys and account types: `RESTAURANT_LIABILITY` and `DELIVERY_PARTNER_LIABILITY` remain distinct from `DRIVER_LIABILITY` and `ROVA_REVENUE`. A global suspense account is never a substitute for beneficiary ownership.

### 3.2 Atomic balanced posting

The approved posting transaction:

1. inserts a draft journal;
2. inserts all lines;
3. locks the journal and its account rows;
4. verifies currency and account active state;
5. transitions `DRAFT -> POSTED`;
6. commits source status, earning/adjustment links and audit record atomically.

The PostgreSQL balance trigger requires:

- at least two lines;
- positive amounts;
- every line currency equals journal currency;
- every account currency equals journal currency;
- equal debit and credit totals;
- a posted timestamp.

Every line insertion/update/delete obtains `FOR UPDATE` on its journal. That serializes line writes with posting and prevents a draft line from being inserted after a balance check.

Posted lines, posted journal fields and posted source identifiers are immutable. Corrections use a new journal.

### 3.3 Reversal uniqueness and inverse validation

`FinancialJournal.reversalOfId` is a one-to-one unique relation. A reversal:

- may be created only for a posted original;
- may not reverse a journal which is itself a reversal;
- may occur only once;
- must have `sourceType = REVERSAL` or a documented payout/refund reversal type;
- must have exactly the original lines with opposite direction, same accounts and same amounts;
- must be posted in the same transaction that updates the related source state.

The trigger compares each original line with one inverse line and rejects extra/missing lines:

```sql
CREATE FUNCTION "assert_reversal_matches_original"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  original "FinancialJournal"%ROWTYPE;
  mismatch_count INTEGER;
BEGIN
  IF NEW."status" <> 'POSTED' OR NEW."reversalOfId" IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO original
  FROM "FinancialJournal"
  WHERE "id" = NEW."reversalOfId"
  FOR UPDATE;

  IF original."status" <> 'POSTED' OR original."reversalOfId" IS NOT NULL THEN
    RAISE EXCEPTION 'reversal must reference one posted, non-reversal journal';
  END IF;

  SELECT COUNT(*) INTO mismatch_count
  FROM (
    SELECT
      COALESCE(original_line."accountId", reversal_line."accountId") AS "accountId",
      COALESCE(original_line."direction", reversal_line."direction") AS "direction",
      COALESCE(original_line."amountPesewas", reversal_line."amountPesewas") AS "amountPesewas",
      COALESCE(original_count, 0) AS original_count,
      COALESCE(reversal_count, 0) AS reversal_count
    FROM
      (
        SELECT "accountId", "direction", "amountPesewas", COUNT(*) AS original_count
        FROM "LedgerLine"
        WHERE "journalId" = original."id"
        GROUP BY "accountId", "direction", "amountPesewas"
      ) original_line
    FULL JOIN
      (
        SELECT
          "accountId",
          CASE "direction" WHEN 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END AS "direction",
          "amountPesewas",
          COUNT(*) AS reversal_count
        FROM "LedgerLine"
        WHERE "journalId" = NEW."id"
        GROUP BY "accountId",
          CASE "direction" WHEN 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END,
          "amountPesewas"
      ) reversal_line
      ON original_line."accountId" = reversal_line."accountId"
     AND original_line."direction" = reversal_line."direction"
     AND original_line."amountPesewas" = reversal_line."amountPesewas"
    WHERE original_count IS DISTINCT FROM reversal_count
  ) mismatches;

  IF mismatch_count <> 0 THEN
    RAISE EXCEPTION 'reversal journal is not the exact inverse';
  END IF;

  RETURN NEW;
END;
$$;
```

### 3.4 Idempotency for multiple adjustments and refunds

FIN-002C's global `FinancialAdjustment.idempotencyKey @unique` is removed. The replacement is:

```prisma
model FinancialAdjustment {
  id                  String         @id @default(cuid())
  idempotencyKey      String
  requestFingerprint  String
  transactionId       String
  earningId           String?
  providerOperationId String?
  sequenceNumber      Int
  // remaining reviewed fields

  @@unique([transactionId, idempotencyKey])
  @@unique([transactionId, providerOperationId])
  @@unique([transactionId, sequenceNumber])
}
```

This permits legitimate multiple partial refunds while preventing the same provider operation or application action from posting twice. Reusing a key with a different fingerprint is an error. Refund totals must not exceed the transaction/earning amount after prior posted refunds and reversal corrections.

## 4. Audit integrity

### 4.1 Sequence and hash chain

PostgreSQL sequence allocation alone is insufficient for a hash chain because concurrent transaction rollback can leave gaps and allocation order can differ from commit order. FIN-002C.1 therefore adds:

```prisma
model FinancialAuditAnchor {
  id           String   @id @default("singleton")
  lastSequence BigInt   @default(0) @db.BigInt
  headHash     String
  updatedAt    DateTime @updatedAt
}

model FinancialAuditRecord {
  id         String   @id @default(cuid())
  sequence   BigInt   @unique @db.BigInt
  payloadHash String
  previousRecordHash String
  recordHash String
  // entity, actor and state fields from FIN-002C
}
```

The `sequence` has no `autoincrement()`. The trusted append function must:

1. require the finance audit insert permission;
2. lock the single anchor row `FOR UPDATE`;
3. read `lastSequence` and `headHash`;
4. canonicalize a payload;
5. compute `payloadHash`;
6. set `sequence = lastSequence + 1`;
7. set `previousRecordHash = headHash`;
8. compute `recordHash = sha256(previousHash || payloadHash || sequence || canonical fields)`;
9. insert the record;
10. update the anchor head and sequence;
11. return only the new record reference.

This serializes the small audit critical section and gives commit order equal to chain order.

The required append entry point is:

```sql
CREATE FUNCTION "append_financial_audit"(
  action_text TEXT,
  entity_type_text TEXT,
  entity_id_text TEXT,
  transaction_id_text TEXT,
  journal_id_text TEXT,
  payout_id_text TEXT,
  actor_user_id_text TEXT,
  actor_role_text TEXT,
  request_id_text TEXT,
  reason_text TEXT,
  before_state JSONB,
  after_state JSONB
)
RETURNS TABLE ("recordId" TEXT, "recordSequence" BIGINT, "recordHash" TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  anchor "FinancialAuditAnchor"%ROWTYPE;
  next_sequence BIGINT;
  payload JSONB;
  payload_hash TEXT;
  hash_value TEXT;
  audit_id TEXT;
BEGIN
  SELECT * INTO anchor
  FROM public."FinancialAuditAnchor"
  WHERE "id" = 'singleton'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'financial audit anchor is missing';
  END IF;

  next_sequence := anchor."lastSequence" + 1;
  payload := jsonb_build_object(
    'action', action_text,
    'entityType', entity_type_text,
    'entityId', entity_id_text,
    'financialTransactionId', transaction_id_text,
    'journalId', journal_id_text,
    'payoutId', payout_id_text,
    'actorUserId', actor_user_id_text,
    'actorRole', actor_role_text,
    'requestId', request_id_text,
    'reason', reason_text,
    'beforeState', before_state,
    'afterState', after_state
  );
  payload_hash := encode(
    public.digest(convert_to(payload::TEXT, 'UTF8'), 'sha256'),
    'hex'
  );
  hash_value := encode(
    public.digest(
      convert_to(
        anchor."headHash" || ':' || next_sequence::TEXT || ':' || payload_hash,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
  audit_id := public.gen_random_uuid()::TEXT;

  INSERT INTO public."FinancialAuditRecord" (
    "id", "sequence", "action", "entityType", "entityId",
    "financialTransactionId", "journalId", "payoutId", "actorUserId",
    "actorRole", "requestId", "reason", "beforeState", "afterState",
    "payloadHash", "previousRecordHash", "recordHash", "createdAt"
  ) VALUES (
    audit_id, next_sequence, action_text, entity_type_text, entity_id_text,
    transaction_id_text, journal_id_text, payout_id_text, actor_user_id_text,
    actor_role_text, request_id_text, reason_text, before_state, after_state,
    payload_hash, anchor."headHash", hash_value, clock_timestamp()
  );

  UPDATE public."FinancialAuditAnchor"
  SET "lastSequence" = next_sequence,
      "headHash" = hash_value,
      "updatedAt" = clock_timestamp()
  WHERE "id" = 'singleton';

  RETURN QUERY SELECT audit_id, next_sequence, hash_value;
END;
$$;
```

`gen_random_uuid()` is from `pgcrypto`; alternatively the exact application CUID generator may be passed into this function. The selected ID strategy must be consistent before migration. The external verifier independently recomputes the payload and record hashes; a changed row or missing sequence is never accepted.

### 4.2 Required database access

- enable `pgcrypto` during the approved migration;
- revoke direct `INSERT`, `UPDATE` and `DELETE` on `FinancialAuditRecord` from the application role;
- grant `EXECUTE` only on the append function;
- prohibit direct access to the anchor except for a dedicated verification role;
- retain the existing append-only update/delete triggers as additional defense.

### 4.3 External integrity verification

A local PostgreSQL hash chain is not sufficient against a privileged database operator. A recurring finance verifier must:

1. stream records in sequence and validate every hash;
2. ensure no gaps and exact anchor continuity;
3. create a signed checkpoint containing the sequence, head hash, time and verifier identity;
4. write the checkpoint to independent WORM/object-lock storage with retention enabled;
5. retain a second copy in a licensed audit/transparency system or offline signed archive;
6. compare the PostgreSQL anchor with the latest external checkpoint daily;
7. raise a critical exception on mismatch.

No cloud/S3 provider is selected or enabled by FIN-002C.1. The retention period, signing key and external trust authority remain founder/finance/legal approvals.

### 4.4 Audit tests required in the isolated database

- 32 concurrent inserts produce 32 contiguous committed sequences;
- rollback of a concurrent insertion leaves no consumed visible audit gap;
- changing payload bytes changes/rejects hash verification;
- direct record update fails;
- direct record deletion fails;
- direct anchor mutation by application role fails;
- omitted/mismatched predecessor hash fails;
- truncated sequence range fails verifier;
- external signed checkpoint mismatch is reported.

## 5. Final Prisma differences from FIN-002C

| FIN-002C proposal | FIN-002C.1 correction |
|---|---|
| `DriverEarning.tripId` / `Trip` relation | Removed; `bookingRequestId` is canonical and unique |
| `FinancialTransaction.tripId` | Removed |
| Implicit completion trust | Required `ServiceCompletionEvidence` |
| No booking operator assignment snapshot | Required `operatorProfileId`, assignment digest and booking state version |
| One payout allocation overage check | Aggregate allocation sum under earning row lock |
| Missing allocation release timestamp | Added `releasedAt` |
| `reversalJournalId` on payout | Replaced with one `releaseJournalId` for failure/reversal restoration |
| Account identity mutable | Locked after first ledger line |
| Adjustment idempotency globally unique | Scoped by transaction plus provider operation and request fingerprint |
| Adjustment cannot point to earning | Added optional `earningId` |
| Reversal relation allowed multiple reversals conceptually | `reversalOfId @unique` plus exact inverse trigger |
| Audit autoincrement sequence | Serialized anchor-based sequence |
| Local hash only | Required external signed/WORM anchor checkpoint |
| Legacy Trip and finance relation additions | No finance relation additions to `Trip` |

The complete proposed finance models are additive to the existing schema. Required relation additions are limited to `User`, `OperatorProfile` and `BookingRequest`; no relation is added to legacy `Trip` or `LedgerEntry`.

## 6. Prisma and PostgreSQL validation results

### 6.1 Prisma validation

An isolated combined schema was created outside the repository by appending the corrected finance addon to the current `prisma/schema.prisma` and adding only the required back-relations to `User`, `OperatorProfile` and `BookingRequest`.

Validation command:

```text
DATABASE_URL=postgresql://validate:validate@localhost:5432/validate \
  npx prisma validate --schema <isolated combined schema>
```

Result:

```text
The schema at <isolated combined schema> is valid
```

Prisma version: 7.10.1.

Combined candidate SHA-256:

```text
25098a8b35fa7b71f57573e586de35c77b4d15c82b8cae8ee23251038333c140
```

The first validation attempt found two missing reconciliation back-relations. They were added; final validation passed. No repository schema was modified.

### 6.2 Prisma-generated PostgreSQL DDL

The validated candidate was diffed from empty:

```text
npx prisma migrate diff \
  --from-empty \
  --to-schema <isolated combined schema> \
  --script
```

Result:

- 1,571 lines of syntactically generated PostgreSQL DDL;
- includes existing schema plus finance additions;
- generated types, tables, indexes, constraints and foreign keys;
- output SHA-256:

```text
c5c0de911ea94cdcadadd2cd32e461522058634db5c0d43ae321216e349aba0f
```

This command confirms Prisma-level PostgreSQL target generation. It is not proof that the custom trigger SQL has executed. No PostgreSQL database was started and no migration was executed.

### 6.3 PostgreSQL compatibility findings requiring isolated execution

The following are PostgreSQL 16/Prisma-compatible patterns but require runtime execution:

- PL/pgSQL row types for existing generated tables;
- partial unique index for one active operator payout;
- enum-array comparisons in allocation/reversal triggers;
- `FOR UPDATE`/`FOR KEY SHARE` lock interaction;
- `pgcrypto.digest`;
- `FULL JOIN` grouped inverse-line validation;
- role grants and `SECURITY DEFINER` function search path;
- transaction-level deadlock/constraint behavior.

No claim of successful runtime migration is made.

## 7. Revised migration structure for review

The approved migration must be generated by Prisma from the validated candidate, then completed with custom SQL in this order:

```text
1. BEGIN
2. CREATE TYPE finance enums
3. CREATE finance tables, including ServiceCompletionEvidence and FinancialAuditAnchor
4. CREATE Prisma-generated unique/foreign-key/index DDL
5. CREATE pgcrypto
6. CREATE balance, immutability, evidence, allocation and reversal functions
7. CREATE triggers
8. REVOKE direct finance/audit grants
9. GRANT narrow service/function permissions
10. INSERT the single audit anchor only during authorized initialization
11. COMMIT
```

The migration must be reviewed as an additive diff against the current schema. It must not:

- recreate the existing application schema;
- rename existing tables;
- backfill legacy `Trip` or `LedgerEntry`;
- insert real earnings;
- initialize live recipient accounts;
- seed payment-provider credentials;
- enable payments or payouts.

Required custom payout index:

```sql
CREATE UNIQUE INDEX "Payout_one_active_per_operator_key"
ON "Payout"("operatorProfileId")
WHERE "status" IN (
  'SCHEDULED',
  'RESERVED',
  'SUBMITTED',
  'PROCESSING',
  'UNDER_REVIEW'
);
```

Required allocation/provider indexes:

```sql
CREATE INDEX "PayoutEarningAllocation_earning_active_idx"
ON "PayoutEarningAllocation"("earningId", "status")
WHERE "status" IN ('RESERVED', 'SETTLED');

CREATE UNIQUE INDEX "ProviderEvent_provider_event_key"
ON "ProviderEvent"("provider", "providerEventId");

CREATE UNIQUE INDEX "Payout_provider_reference_key"
ON "Payout"("providerName", "providerReference")
WHERE "providerReference" IS NOT NULL;
```

The custom trigger set comprises:

1. account identity immutability;
2. verified earning source;
3. journal balanced-posting;
4. line/journal immutability;
5. allocation overage/state;
6. exact payout reservation and release;
7. reversal uniqueness/inverse lines;
8. adjustment cumulative limit;
9. audit append-only;
10. recipient verification and ownership guards.

The trigger functions must set a fixed safe `search_path`. The service role must not own the finance tables in a way that permits bypass through table ownership.

## 8. Targeted implementation and tests

### 8.1 Implemented FIN-002C.1 pure support

Added to [financial-calculations.ts](/workspaces/rovadeliveryapp/src/lib/financial-calculations.ts):

- `verifyServiceCompletionEvidence`;
- `calculateEarningAllocationSummary`;
- explicit `RESERVED`, `SETTLED`, `RELEASED`, `REVERSED` allocation states.

The verifier rejects:

- non-canonical booking source;
- incomplete booking lifecycle;
- invalid completion version;
- mismatched assigned/operator identity;
- fingerprint mismatch;
- invalid or uncleared provider evidence.

The allocation calculator rejects:

- duplicate allocation identifiers;
- active reserved/settled totals above earning liability;
- negative/unsafe values;
- duplicate settlement counting for released/reversed allocations.

### 8.2 Test coverage

Focused finance tests added to [financial-calculations.test.ts](/workspaces/rovadeliveryapp/src/server/__tests__/financial-calculations.test.ts):

- canonical completed booking acceptance;
- owner mismatch rejection;
- unsigned provider evidence rejection;
- aggregate reserved and settled allocation accounting;
- released and reversed liability restoration;
- over-allocation rejection;
- duplicate allocation rejection.

Current focused result: **35/35 passed**. The combined finance, booking and Trip Connect regression selection passes **75/75 tests**.

The isolated database test is still required before authorization; pure tests do not prove PostgreSQL concurrency behavior.

## 9. Exact isolated migration test

The migration test requires all of the following:

### 9.1 Environment

- a new disposable PostgreSQL 16 database;
- no production or staging data;
- no shared connection with Trip Connect SQLite;
- database name and host recorded in the approval request;
- `PAYMENTS_ENABLED=false`;
- `PAYOUTS_ENABLED=false`;
- no payment-provider credential variables;
- no payout worker or provider adapter started.

### 9.2 Backup and restore

Before applying:

- full schema dump;
- cluster/database backup identifier;
- restore command tested in a second disposable database;
- existing application table counts recorded;
- Prisma migration history recorded;
- rollback DDL and snapshot strategy signed by the test operator.

### 9.3 Forward migration

Run exactly one reviewed migration artifact generated from the approved candidate plus custom constraints. Verify:

```text
prisma migrate status
prisma validate
schema diff after migration is empty
```

No `prisma db push` is acceptable for this test.

### 9.4 Required database integrity cases

- concurrent earning allocation reservation against the same earning;
- multiple distinct earnings/payouts with valid totals;
- failed payout release exactly once;
- duplicate failure/reversal event no second restoration;
- paid payout and provider reversal restoration;
- active payout uniqueness under concurrent sessions;
- unbalanced posting rejection;
- line/account currency mismatch rejection;
- mutation of posted line/journal rejection;
- account owner/type/currency mutation rejection;
- inverse reversal acceptance and duplicate reversal rejection;
- multiple independent partial refunds and duplicate refund replay;
- cumulative refund overage rejection;
- unverified booking/completion/provider evidence rejection;
- canonical booking version/operator mismatch rejection;
- ROVA, driver, restaurant and delivery-partner account separation;
- concurrent audit append ordering and rollback behavior;
- audit tampering/deletion/hash-chain detection;
- external checkpoint mismatch detection in the verifier.

### 9.5 Regression cases

After migration:

- current booking create/cancel service and database suites;
- customer identity/session suites;
- Trip Connect local store and simulation suites;
- finance pure suite;
- typecheck;
- lint;
- no schema or row changes to Trip Connect SQLite;
- no changes to legacy `Trip` or `LedgerEntry` row counts;
- no provider network calls;
- no real recipient account rows.

### 9.6 Rollback

Before any finance data exists, reverse the additive DDL and verify existing application tests. After any finance row exists, the isolated rollback test must retain/restore the full snapshot and reconcile every audit sequence; destructive table deletion is not an operational rollback path.

## 10. Remaining risks

FIN-002C.1 reduces schema risk but does not eliminate:

1. canonical `BookingRequest` assignment persistence is not implemented;
2. service-completion evidence producer is not implemented;
3. provider collection finality and settlement semantics require licensed-provider review;
4. the exact Ghana legal/accounting treatment of custody, tax and partner liabilities is unresolved;
5. audit WORM/signing infrastructure is unselected;
6. account/recipient encryption key custody and rotation are unselected;
7. custom triggers have not run on PostgreSQL;
8. deadlock ordering requires load testing;
9. commission/pricing snapshots require separate approval and immutability;
10. partial refunds need founder/accounting policy for commission and partner reversal allocation;
11. employee/contractor classification and final-settlement obligations require professional review;
12. database/service roles and least-privilege grants are not yet named;
13. no migration authorization is requested by this report.

## 11. Safety confirmation

FIN-002C.1 intentionally does not:

- edit `prisma/schema.prisma`;
- create or execute a Prisma migration;
- connect to PostgreSQL for migration;
- connect a payment provider;
- activate Mobile Money;
- submit or reserve a real payout;
- change `PAYMENTS_ENABLED=false`;
- change `PAYOUTS_ENABLED=false`;
- change SQLite Trip Connect;
- change customer or booking behavior;
- implement vehicle financing.

The pure helper additions are disabled calculation primitives and are not called by an API, worker or provider adapter.

## 12. Requirements before requesting migration authorization

A later authorization request may be prepared only after:

1. a canonical booking assignment and completion evidence design is approved;
2. the exact validated Prisma candidate and generated DDL hashes are committed for review;
3. all custom trigger SQL is code-reviewed separately;
4. PostgreSQL 16 isolated forward and rollback tests pass;
5. audit hash/anchor and external WORM checkpoint design is approved;
6. database roles and finance permissions are named;
7. provider/custody accounting treatment is approved;
8. commission, food and partner allocation contracts are approved;
9. Ghanaian legal/financial review is recorded;
10. exact disposable database, operator, backup and restore owners are named;
11. the request reconfirms both feature gates remain false;
12. founder and finance reviewers sign the schema and isolated-test result.

Until every condition is satisfied, the correct status remains:

> **FIN-002C.1 reviewed; migration not authorized and not executed.**

**End of FIN-002C.1 report.**
