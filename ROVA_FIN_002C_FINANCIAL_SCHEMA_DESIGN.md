# ROVA FIN-002C - Financial Schema Design and Pre-Migration Review

**Branch:** `dev/customer-system`
**Policy reference:** ROVA-FIN-001
**Architecture reference:** ROVA-FIN-002A
**Calculation references:** ROVA-FIN-002B and ROVA-FIN-002B.1
**Status:** PROPOSAL ONLY / MIGRATION NOT AUTHORIZED OR EXECUTED
**Currency:** Ghana cedi (GHS); every monetary value is stored as integer pesewas
**Launch readiness:** 52/100, unchanged pending finance, legal and founder approval

## Executive decision

FIN-002C corrects the remaining pure calculation defects and proposes, but does not install, the PostgreSQL financial schema. No payment or payout has been activated.

The calculation corrections are:

1. Thirty-day age is evaluated at the actual Wednesday payout evaluation time, while an ordinary earning must still have been earned no later than the previous-Sunday cutoff.
2. A ROVA-absorbed food payment-provider fee is a company expense outside restaurant, delivery-partner and commission allocations.
3. Aggregate settled totals no longer double-deduct amounts already represented by per-earning settlement amounts.

The proposed financial ledger is isolated from:

- legacy `Trip` and `LedgerEntry` records;
- SQLite Trip Connect simulation state;
- booking and customer identity workflows.

No Prisma model in `prisma/schema.prisma`, no migration directory and no production/staging database is changed by FIN-002C.

## 1. Exact proposed Prisma schema

The following is the complete additive Prisma design. It is intentionally shown in this report instead of being copied into `prisma/schema.prisma`.

### 1.1 Finance enums

```prisma
enum FinancialCurrency {
  GHS
}

enum FinancialAccountType {
  CUSTOMER_COLLECTION_CLEARING
  PROVIDER_CLEARING
  BANK_CLEARING
  DRIVER_LIABILITY
  RESTAURANT_LIABILITY
  DELIVERY_PARTNER_LIABILITY
  ROVA_REVENUE
  PAYOUT_CLEARING
  REFUND_CLEARING
  CASH_COMMISSION_RECEIVABLE
  PROCESSING_FEE_EXPENSE
  SUSPENSE
}

enum FinancialJournalSourceType {
  CUSTOMER_COLLECTION
  SERVICE_EARNING
  COMMISSION_RECOGNITION
  PAYOUT_RESERVATION
  PAYOUT_CLEARING
  PAYOUT_REVERSAL
  REFUND
  REVERSAL
  FINANCIAL_ADJUSTMENT
  PROCESSING_FEE
  PROVIDER_RECONCILIATION
  FINAL_SETTLEMENT
}

enum FinancialJournalStatus {
  DRAFT
  POSTED
}

enum LedgerDirection {
  DEBIT
  CREDIT
}

enum FinancialTransactionKind {
  CUSTOMER_COLLECTION
  SERVICE_EARNING
  PAYOUT
  REFUND
  REVERSAL
  FINANCIAL_ADJUSTMENT
  PROCESSING_FEE
  FINAL_SETTLEMENT
}

enum FinancialTransactionStatus {
  PENDING
  VERIFIED
  CLEARED
  HELD
  DISPUTED
  PAID
  FAILED
  REVERSED
  UNDER_REVIEW
}

enum EarningSourceType {
  PERSISTENT_BOOKING_TRIP
}

enum EarningStatus {
  PENDING
  CLEARED
  HELD
  DISPUTED
  RESERVED
  SETTLED
  REVERSED
}

enum PayoutBatchStatus {
  SCHEDULED
  RESERVED
  SUBMITTED
  COMPLETED
  FAILED
  UNDER_REVIEW
}

enum PayoutStatus {
  SCHEDULED
  RESERVED
  SUBMITTED
  PROCESSING
  PAID
  FAILED
  REVERSED
  CANCELLED
  UNDER_REVIEW
}

enum RecipientMethod {
  MOBILE_MONEY
  BANK
}

enum RecipientAccountStatus {
  PENDING_VERIFICATION
  VERIFIED
  REJECTED
  SUSPENDED
}

enum DisputeStatus {
  OPEN
  UNDER_REVIEW
  RESOLVED_APPROVED
  RESOLVED_REJECTED
  CLOSED
}

enum AdjustmentType {
  REFUND
  REVERSAL
  GOODWILL
  CONTRACTUAL_DEDUCTION
  COMMISSION_CORRECTION
  PROVIDER_FEE_CORRECTION
}

enum AdjustmentStatus {
  DRAFT
  PENDING_APPROVAL
  APPROVED
  POSTED
  REJECTED
  REVERSED
}

enum ProviderEventType {
  COLLECTION_STATUS
  COLLECTION_REVERSAL
  PAYOUT_STATUS
  PAYOUT_REVERSAL
  SETTLEMENT
  FEE
  RAW_ADAPTER_EVENT
}

enum ReconciliationStatus {
  PENDING
  MATCHED
  EXCEPTION
  RESOLVED
}

enum PayoutAllocationStatus {
  RESERVED
  RELEASED
  SETTLED
  REVERSED
}
```

### 1.2 Existing-model relation additions

The following additions are required only if and when the proposal is approved. They are references, not changes made in this report.

```prisma
model User {
  // Existing fields remain unchanged.
  id                   String
  financialAccounts    FinancialAccount[]       @relation("AccountOwner")
  createdTransactions  FinancialTransaction[]   @relation("TransactionCreator")
  requestedFinanceAdjustments FinancialAdjustment[] @relation("AdjustmentRequester")
  createdFinanceAudit  FinancialAuditRecord[]   @relation("FinanceAuditActor")
  financeDisputes      FinancialDispute[]        @relation("DisputeResolver")
  financeAdjustments   FinancialAdjustment[]     @relation("AdjustmentApprover")
  reconciliationChecks ProviderReconciliationRecord[] @relation("ReconciliationReviewer")
}

model OperatorProfile {
  // Existing fields remain unchanged.
  id                  String
  financialAccounts   FinancialAccount[]
  financialTransactions FinancialTransaction[]
  driverEarnings      DriverEarning[]
  recipientAccounts   RecipientAccount[]
  payouts             Payout[]
}

model Trip {
  // Existing fields remain unchanged.
  id                    String
  financialTransactions FinancialTransaction[]
  driverEarnings        DriverEarning[]
}

model BookingRequest {
  // Existing fields remain unchanged.
  id                    String
  financialTransactions FinancialTransaction[]
}
```

### 1.3 Proposed finance models

```prisma
model FinancialAccount {
  id                String               @id @default(cuid())
  key               String               @unique
  accountType       FinancialAccountType
  currency          FinancialCurrency    @default(GHS)
  ownerUserId       String?
  operatorProfileId String?
  active            Boolean              @default(true)
  createdAt         DateTime             @default(now())
  ownerUser         User?                @relation("AccountOwner", fields: [ownerUserId], references: [id], onDelete: Restrict)
  operatorProfile   OperatorProfile?     @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  ledgerLines       LedgerLine[]

  @@index([accountType, active])
  @@index([ownerUserId, accountType])
  @@index([operatorProfileId, accountType])
}

model FinancialJournal {
  id                  String                     @id @default(cuid())
  reference           String                     @unique
  transactionKey      String                     @unique
  financialTransactionId String?
  sourceType          FinancialJournalSourceType
  sourceId            String
  currency            FinancialCurrency          @default(GHS)
  status              FinancialJournalStatus     @default(DRAFT)
  description         String
  postedAt            DateTime?
  reversalOfId        String?
  createdAt           DateTime                   @default(now())
  financialTransaction FinancialTransaction?     @relation(fields: [financialTransactionId], references: [id], onDelete: Restrict)
  reversalOf          FinancialJournal?          @relation("FinancialJournalReversal", fields: [reversalOfId], references: [id], onDelete: Restrict)
  reversals           FinancialJournal[]         @relation("FinancialJournalReversal")
  lines               LedgerLine[]
  driverEarning       DriverEarning?             @relation("EarningJournal")
  adjustment          FinancialAdjustment?       @relation("AdjustmentJournal")
  reservationPayout   Payout?                    @relation("PayoutReservationJournal")
  clearingPayout      Payout?                    @relation("PayoutClearingJournal")
  reversalPayout      Payout?                    @relation("PayoutReversalJournal")
  auditRecords        FinancialAuditRecord[]

  @@unique([sourceType, sourceId])
  @@index([status, createdAt])
  @@index([financialTransactionId])
  @@index([sourceType, sourceId])
}

model LedgerLine {
  id           String            @id @default(cuid())
  journalId    String
  accountId    String
  direction    LedgerDirection
  amountPesewas BigInt           @db.BigInt
  currency     FinancialCurrency @default(GHS)
  memo         String?
  createdAt    DateTime          @default(now())
  journal      FinancialJournal  @relation(fields: [journalId], references: [id], onDelete: Restrict)
  account      FinancialAccount  @relation(fields: [accountId], references: [id], onDelete: Restrict)

  @@index([journalId])
  @@index([accountId, createdAt])
}

model FinancialTransaction {
  id                  String                     @id @default(cuid())
  reference           String                     @unique
  kind                FinancialTransactionKind
  status              FinancialTransactionStatus @default(PENDING)
  currency            FinancialCurrency          @default(GHS)
  idempotencyKey      String
  requestFingerprint  String
  bookingRequestId    String?
  tripId              String?
  operatorProfileId   String?
  createdByUserId     String?
  providerName        String?
  providerReference   String?
  grossPesewas        BigInt                     @db.BigInt
  feePesewas          BigInt                     @default(0) @db.BigInt
  clearedAt           DateTime?
  reversedAt          DateTime?
  createdAt           DateTime                   @default(now())
  updatedAt           DateTime                   @updatedAt
  bookingRequest      BookingRequest?            @relation(fields: [bookingRequestId], references: [id], onDelete: Restrict)
  trip                Trip?                      @relation(fields: [tripId], references: [id], onDelete: Restrict)
  operatorProfile     OperatorProfile?           @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  createdByUser       User?                      @relation("TransactionCreator", fields: [createdByUserId], references: [id], onDelete: Restrict)
  journals            FinancialJournal[]
  driverEarnings      DriverEarning[]
  disputes            FinancialDispute[]
  adjustments         FinancialAdjustment[]
  providerEvents      ProviderEvent[]
  reconciliationItems ProviderReconciliationItem[]
  auditRecords        FinancialAuditRecord[]

  @@unique([kind, idempotencyKey])
  @@unique([providerName, providerReference])
  @@index([status, createdAt])
  @@index([operatorProfileId, status, createdAt])
  @@index([bookingRequestId])
  @@index([tripId])
}

model DriverEarning {
  id                    String                   @id @default(cuid())
  reference             String                   @unique
  sourceType            EarningSourceType
  sourceId              String
  tripId                String
  operatorProfileId     String
  transactionId         String
  journalId             String                   @unique
  status                EarningStatus            @default(PENDING)
  currency              FinancialCurrency        @default(GHS)
  grossPesewas          BigInt                   @db.BigInt
  commissionPesewas     BigInt                   @db.BigInt
  amountPesewas         BigInt                   @db.BigInt
  processingFeePesewas  BigInt                   @default(0) @db.BigInt
  earnedAt              DateTime
  clearedAt             DateTime?
  verifiedAt            DateTime
  verifiedBySystem      String
  settlementCutoffAt    DateTime?
  createdAt             DateTime                 @default(now())
  updatedAt             DateTime                 @updatedAt
  trip                  Trip                     @relation(fields: [tripId], references: [id], onDelete: Restrict)
  operatorProfile       OperatorProfile          @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  transaction           FinancialTransaction     @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  journal               FinancialJournal         @relation("EarningJournal", fields: [journalId], references: [id], onDelete: Restrict)
  payoutAllocations     PayoutEarningAllocation[]
  disputes              FinancialDispute[]

  @@unique([sourceType, sourceId])
  @@unique([transactionId])
  @@unique([tripId])
  @@index([operatorProfileId, status, earnedAt])
  @@index([status, clearedAt])
}

model PayoutBatch {
  id                  String            @id @default(cuid())
  reference           String            @unique
  idempotencyKey      String            @unique
  earningPeriodStart  DateTime
  settlementCutoffAt  DateTime
  scheduledFor        DateTime
  status              PayoutBatchStatus @default(SCHEDULED)
  reconciliationStatus ReconciliationStatus @default(PENDING)
  totalPesewas        BigInt            @default(0) @db.BigInt
  payoutCount         Int               @default(0)
  createdAt           DateTime          @default(now())
  updatedAt           DateTime          @updatedAt
  payouts             Payout[]

  @@unique([earningPeriodStart, settlementCutoffAt])
  @@index([status, scheduledFor])
}

model Payout {
  id                    String                   @id @default(cuid())
  reference             String                   @unique
  idempotencyKey        String                   @unique
  batchId               String?
  operatorProfileId     String
  recipientAccountId    String
  reservationJournalId  String?                  @unique
  clearingJournalId     String?                  @unique
  reversalJournalId     String?                  @unique
  amountPesewas         BigInt                   @db.BigInt
  feePesewas            BigInt                   @default(0) @db.BigInt
  status                PayoutStatus             @default(SCHEDULED)
  providerName          String?
  providerReference     String?
  providerStatus        String?
  version               Int                      @default(0)
  scheduledAt           DateTime
  reservedAt            DateTime?
  submittedAt           DateTime?
  paidAt                DateTime?
  failedAt              DateTime?
  reversedAt            DateTime?
  failureReasonCode     String?
  createdAt             DateTime                 @default(now())
  updatedAt             DateTime                 @updatedAt
  batch                 PayoutBatch?             @relation(fields: [batchId], references: [id], onDelete: Restrict)
  operatorProfile       OperatorProfile          @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  recipientAccount      RecipientAccount         @relation(fields: [recipientAccountId], references: [id], onDelete: Restrict)
  reservationJournal    FinancialJournal?        @relation("PayoutReservationJournal", fields: [reservationJournalId], references: [id], onDelete: Restrict)
  clearingJournal       FinancialJournal?        @relation("PayoutClearingJournal", fields: [clearingJournalId], references: [id], onDelete: Restrict)
  reversalJournal       FinancialJournal?        @relation("PayoutReversalJournal", fields: [reversalJournalId], references: [id], onDelete: Restrict)
  earningAllocations    PayoutEarningAllocation[]
  providerEvents        ProviderEvent[]
  reconciliationItems   ProviderReconciliationItem[]
  disputes              FinancialDispute[]
  auditRecords          FinancialAuditRecord[]

  @@unique([providerName, providerReference])
  @@index([batchId, status])
  @@index([operatorProfileId, status, scheduledAt])
  @@index([status, version])
}

model PayoutEarningAllocation {
  id                    String                 @id @default(cuid())
  payoutId              String
  earningId             String
  amountPesewas         BigInt                 @db.BigInt
  status                PayoutAllocationStatus @default(RESERVED)
  createdAt             DateTime               @default(now())
  settledAt             DateTime?
  reversedAt            DateTime?
  payout                Payout                 @relation(fields: [payoutId], references: [id], onDelete: Restrict)
  earning               DriverEarning          @relation(fields: [earningId], references: [id], onDelete: Restrict)

  @@unique([payoutId, earningId])
  @@index([earningId, status])
}

model RecipientAccount {
  id                    String                  @id @default(cuid())
  operatorProfileId     String
  provider              String
  method                RecipientMethod
  network               String
  encryptedAccount      Bytes
  accountDigest         String
  encryptionKeyId       String
  status                RecipientAccountStatus  @default(PENDING_VERIFICATION)
  verifiedAt            DateTime?
  verificationExpiresAt DateTime?
  reviewNotBefore       DateTime?
  createdAt             DateTime                @default(now())
  updatedAt             DateTime                @updatedAt
  operatorProfile       OperatorProfile         @relation(fields: [operatorProfileId], references: [id], onDelete: Restrict)
  payouts               Payout[]

  @@unique([provider, accountDigest])
  @@index([operatorProfileId, status])
  @@index([status, verificationExpiresAt])
}

model FinancialDispute {
  id                    String               @id @default(cuid())
  reference             String               @unique
  transactionId         String
  earningId             String?
  payoutId              String?
  status                DisputeStatus        @default(OPEN)
  reasonCode            String
  description           String
  evidenceReference     String
  holdPesewas           BigInt               @db.BigInt
  openedAt              DateTime             @default(now())
  resolvedAt            DateTime?
  resolvedByUserId      String?
  resolution            String?
  transaction           FinancialTransaction @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  resolvedByUser        User?                @relation("DisputeResolver", fields: [resolvedByUserId], references: [id], onDelete: Restrict)
  earning               DriverEarning?       @relation(fields: [earningId], references: [id], onDelete: Restrict)
  payout                Payout?              @relation(fields: [payoutId], references: [id], onDelete: Restrict)
  adjustments           FinancialAdjustment[]

  @@index([status, openedAt])
  @@index([transactionId, status])
}

model FinancialAdjustment {
  id                    String               @id @default(cuid())
  reference             String               @unique
  idempotencyKey        String               @unique
  transactionId         String
  disputeId             String?
  journalId             String?              @unique
  adjustmentType        AdjustmentType
  status                AdjustmentStatus     @default(DRAFT)
  amountPesewas         BigInt               @db.BigInt
  reason                String
  evidenceReference     String
  requestedByUserId     String
  approvedByUserId      String?
  approvedAt            DateTime?
  postedAt              DateTime?
  createdAt             DateTime             @default(now())
  transaction           FinancialTransaction @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  dispute               FinancialDispute?    @relation(fields: [disputeId], references: [id], onDelete: Restrict)
  journal               FinancialJournal?    @relation("AdjustmentJournal", fields: [journalId], references: [id], onDelete: Restrict)
  approvedByUser        User?                @relation("AdjustmentApprover", fields: [approvedByUserId], references: [id], onDelete: Restrict)
  requestedByUser       User                 @relation("AdjustmentRequester", fields: [requestedByUserId], references: [id], onDelete: Restrict)

  @@index([status, createdAt])
  @@index([transactionId, status])
}

model ProviderEvent {
  id                    String               @id @default(cuid())
  provider              String
  providerEventId       String
  eventType             ProviderEventType
  signatureValid        Boolean
  providerReference     String?
  transactionId         String?
  payoutId              String?
  eventOccurredAt       DateTime
  receivedAt            DateTime             @default(now())
  encryptedPayload      Bytes
  payloadHash           String
  encryptionKeyId       String
  normalizedStatus      String
  processedAt           DateTime?
  transaction           FinancialTransaction? @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  payout                Payout?               @relation(fields: [payoutId], references: [id], onDelete: Restrict)
  reconciliationItems   ProviderReconciliationItem[]

  @@unique([provider, providerEventId])
  @@index([provider, providerReference])
  @@index([receivedAt, processedAt])
}

model ProviderReconciliationRecord {
  id                    String                       @id @default(cuid())
  reference             String                       @unique
  provider              String
  settlementDate        DateTime                     @db.Date
  currency              FinancialCurrency            @default(GHS)
  providerGrossPesewas  BigInt                       @db.BigInt
  providerFeePesewas    BigInt                       @default(0) @db.BigInt
  providerNetPesewas    BigInt                       @db.BigInt
  internalNetPesewas    BigInt                       @db.BigInt
  differencePesewas     BigInt                       @db.BigInt
  status                ReconciliationStatus         @default(PENDING)
  providerFileDigest    String
  reviewedAt            DateTime?
  reviewedByUserId      String?
  resolutionNotes       String?
  createdAt             DateTime                     @default(now())
  reviewedByUser        User?                        @relation("ReconciliationReviewer", fields: [reviewedByUserId], references: [id], onDelete: Restrict)
  items                 ProviderReconciliationItem[]

  @@unique([provider, settlementDate, providerFileDigest])
  @@index([status, settlementDate])
}

model ProviderReconciliationItem {
  id                    String                       @id @default(cuid())
  reconciliationId      String
  transactionId         String?
  payoutId              String?
  providerEventId       String?
  providerReference     String
  status                ReconciliationStatus         @default(PENDING)
  providerAmountPesewas BigInt                       @db.BigInt
  internalAmountPesewas BigInt?                      @db.BigInt
  differencePesewas     BigInt                       @db.BigInt
  reasonCode            String?
  reviewedAt            DateTime?
  resolutionNotes       String?
  createdAt             DateTime                     @default(now())
  reconciliation        ProviderReconciliationRecord @relation(fields: [reconciliationId], references: [id], onDelete: Restrict)
  transaction           FinancialTransaction?         @relation(fields: [transactionId], references: [id], onDelete: Restrict)
  payout                Payout?                       @relation(fields: [payoutId], references: [id], onDelete: Restrict)
  providerEvent         ProviderEvent?                @relation(fields: [providerEventId], references: [id], onDelete: Restrict)

  @@index([reconciliationId, status])
  @@unique([reconciliationId, providerReference])
}

model FinancialAuditRecord {
  id                    String                @id @default(cuid())
  sequence              BigInt                @unique @default(autoincrement()) @db.BigInt
  action                String
  entityType            String
  entityId              String
  financialTransactionId String?
  journalId             String?
  payoutId              String?
  actorUserId           String?
  actorRole             String
  requestId             String?
  reason                String?
  beforeState           Json?
  afterState            Json?
  payloadHash           String
  previousRecordHash    String
  createdAt             DateTime              @default(now())
  financialTransaction  FinancialTransaction? @relation(fields: [financialTransactionId], references: [id], onDelete: Restrict)
  journal               FinancialJournal?     @relation(fields: [journalId], references: [id], onDelete: Restrict)
  payout                Payout?               @relation(fields: [payoutId], references: [id], onDelete: Restrict)
  actorUser             User?                 @relation("FinanceAuditActor", fields: [actorUserId], references: [id], onDelete: Restrict)

  @@index([entityType, entityId, createdAt])
  @@index([actorUserId, createdAt])
  @@index([journalId])
  @@index([payoutId])
}
```

### 1.4 Prisma-specific notes

- `BigInt` backed by PostgreSQL `BIGINT` avoids the PostgreSQL 32-bit range of Prisma `Int`.
- Prisma serializes `BigInt` explicitly at API boundaries; no financial value is converted to floating point.
- Raw PostgreSQL constraints and triggers below are required because Prisma cannot express balanced-journal, append-only and partial-unique invariants.
- `Payout` optional journal links allow preparation, reservation and clearing to occur as distinct atomic transitions.
- `EarningSourceType` has only `PERSISTENT_BOOKING_TRIP`; neither `MANUAL_TEST` nor `TRIP_CONNECT_SIMULATION` is representable in production finance records.

## 2. Proposed PostgreSQL migration SQL

**This SQL is a review artifact. It must not be executed until section 10 is completed and approved.**

```sql
BEGIN;

CREATE TYPE "FinancialCurrency" AS ENUM ('GHS');
CREATE TYPE "FinancialAccountType" AS ENUM (
  'CUSTOMER_COLLECTION_CLEARING',
  'PROVIDER_CLEARING',
  'BANK_CLEARING',
  'DRIVER_LIABILITY',
  'RESTAURANT_LIABILITY',
  'DELIVERY_PARTNER_LIABILITY',
  'ROVA_REVENUE',
  'PAYOUT_CLEARING',
  'REFUND_CLEARING',
  'CASH_COMMISSION_RECEIVABLE',
  'PROCESSING_FEE_EXPENSE',
  'SUSPENSE'
);
CREATE TYPE "FinancialJournalSourceType" AS ENUM (
  'CUSTOMER_COLLECTION', 'SERVICE_EARNING', 'COMMISSION_RECOGNITION',
  'PAYOUT_RESERVATION', 'PAYOUT_CLEARING', 'PAYOUT_REVERSAL', 'REFUND',
  'REVERSAL', 'FINANCIAL_ADJUSTMENT', 'PROCESSING_FEE',
  'PROVIDER_RECONCILIATION', 'FINAL_SETTLEMENT'
);
CREATE TYPE "FinancialJournalStatus" AS ENUM ('DRAFT', 'POSTED');
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "FinancialTransactionKind" AS ENUM (
  'CUSTOMER_COLLECTION', 'SERVICE_EARNING', 'PAYOUT', 'REFUND',
  'REVERSAL', 'FINANCIAL_ADJUSTMENT', 'PROCESSING_FEE', 'FINAL_SETTLEMENT'
);
CREATE TYPE "FinancialTransactionStatus" AS ENUM (
  'PENDING', 'VERIFIED', 'CLEARED', 'HELD', 'DISPUTED',
  'PAID', 'FAILED', 'REVERSED', 'UNDER_REVIEW'
);
CREATE TYPE "EarningSourceType" AS ENUM ('PERSISTENT_BOOKING_TRIP');
CREATE TYPE "EarningStatus" AS ENUM (
  'PENDING', 'CLEARED', 'HELD', 'DISPUTED', 'RESERVED', 'SETTLED', 'REVERSED'
);
CREATE TYPE "PayoutBatchStatus" AS ENUM (
  'SCHEDULED', 'RESERVED', 'SUBMITTED', 'COMPLETED', 'FAILED', 'UNDER_REVIEW'
);
CREATE TYPE "PayoutStatus" AS ENUM (
  'SCHEDULED', 'RESERVED', 'SUBMITTED', 'PROCESSING',
  'PAID', 'FAILED', 'REVERSED', 'CANCELLED', 'UNDER_REVIEW'
);
CREATE TYPE "RecipientMethod" AS ENUM ('MOBILE_MONEY', 'BANK');
CREATE TYPE "RecipientAccountStatus" AS ENUM (
  'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'SUSPENDED'
);
CREATE TYPE "DisputeStatus" AS ENUM (
  'OPEN', 'UNDER_REVIEW', 'RESOLVED_APPROVED', 'RESOLVED_REJECTED', 'CLOSED'
);
CREATE TYPE "AdjustmentType" AS ENUM (
  'REFUND', 'REVERSAL', 'GOODWILL', 'CONTRACTUAL_DEDUCTION',
  'COMMISSION_CORRECTION', 'PROVIDER_FEE_CORRECTION'
);
CREATE TYPE "AdjustmentStatus" AS ENUM (
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'REJECTED', 'REVERSED'
);
CREATE TYPE "ProviderEventType" AS ENUM (
  'COLLECTION_STATUS', 'COLLECTION_REVERSAL', 'PAYOUT_STATUS',
  'PAYOUT_REVERSAL', 'SETTLEMENT', 'FEE', 'RAW_ADAPTER_EVENT'
);
CREATE TYPE "ReconciliationStatus" AS ENUM (
  'PENDING', 'MATCHED', 'EXCEPTION', 'RESOLVED'
);
CREATE TYPE "PayoutAllocationStatus" AS ENUM (
  'RESERVED', 'RELEASED', 'SETTLED', 'REVERSED'
);

CREATE TABLE "FinancialAccount" (
  "id" TEXT PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "accountType" "FinancialAccountType" NOT NULL,
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "ownerUserId" TEXT,
  "operatorProfileId" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialAccount_owner_check" CHECK (
    "ownerUserId" IS NULL OR "operatorProfileId" IS NULL
  ),
  CONSTRAINT "FinancialAccount_ownerUserId_fkey"
    FOREIGN KEY ("ownerUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAccount_operatorProfileId_fkey"
    FOREIGN KEY ("operatorProfileId") REFERENCES "OperatorProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "FinancialTransaction" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "kind" "FinancialTransactionKind" NOT NULL,
  "status" "FinancialTransactionStatus" NOT NULL DEFAULT 'PENDING',
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "idempotencyKey" TEXT NOT NULL,
  "requestFingerprint" TEXT NOT NULL,
  "bookingRequestId" TEXT,
  "tripId" TEXT,
  "operatorProfileId" TEXT,
  "createdByUserId" TEXT,
  "providerName" TEXT,
  "providerReference" TEXT,
  "grossPesewas" BIGINT NOT NULL,
  "feePesewas" BIGINT NOT NULL DEFAULT 0,
  "clearedAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialTransaction_amount_check"
    CHECK ("grossPesewas" >= 0 AND "feePesewas" >= 0),
  CONSTRAINT "FinancialTransaction_provider_check" CHECK (
    ("providerName" IS NULL) = ("providerReference" IS NULL)
  ),
  CONSTRAINT "FinancialTransaction_bookingRequestId_fkey"
    FOREIGN KEY ("bookingRequestId") REFERENCES "BookingRequest"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialTransaction_tripId_fkey"
    FOREIGN KEY ("tripId") REFERENCES "Trip"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialTransaction_operatorProfileId_fkey"
    FOREIGN KEY ("operatorProfileId") REFERENCES "OperatorProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialTransaction_createdByUserId_fkey"
    FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "FinancialJournal" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "transactionKey" TEXT NOT NULL UNIQUE,
  "financialTransactionId" TEXT,
  "sourceType" "FinancialJournalSourceType" NOT NULL,
  "sourceId" TEXT NOT NULL,
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "status" "FinancialJournalStatus" NOT NULL DEFAULT 'DRAFT',
  "description" TEXT NOT NULL,
  "postedAt" TIMESTAMP(3),
  "reversalOfId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialJournal_posted_check" CHECK (
    ("status" = 'DRAFT' AND "postedAt" IS NULL)
    OR ("status" = 'POSTED' AND "postedAt" IS NOT NULL)
  ),
  CONSTRAINT "FinancialJournal_reversal_check"
    CHECK ("id" <> "reversalOfId"),
  CONSTRAINT "FinancialJournal_transaction_fkey"
    FOREIGN KEY ("financialTransactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialJournal_reversal_fkey"
    FOREIGN KEY ("reversalOfId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "LedgerLine" (
  "id" TEXT PRIMARY KEY,
  "journalId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "direction" "LedgerDirection" NOT NULL,
  "amountPesewas" BIGINT NOT NULL CHECK ("amountPesewas" > 0),
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "memo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LedgerLine_journal_fkey"
    FOREIGN KEY ("journalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "LedgerLine_account_fkey"
    FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "DriverEarning" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "sourceType" "EarningSourceType" NOT NULL,
  "sourceId" TEXT NOT NULL,
  "tripId" TEXT NOT NULL UNIQUE,
  "operatorProfileId" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL UNIQUE,
  "journalId" TEXT NOT NULL UNIQUE,
  "status" "EarningStatus" NOT NULL DEFAULT 'PENDING',
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "grossPesewas" BIGINT NOT NULL,
  "commissionPesewas" BIGINT NOT NULL,
  "amountPesewas" BIGINT NOT NULL,
  "processingFeePesewas" BIGINT NOT NULL DEFAULT 0,
  "earnedAt" TIMESTAMP(3) NOT NULL,
  "clearedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3) NOT NULL,
  "verifiedBySystem" TEXT NOT NULL,
  "settlementCutoffAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriverEarning_amount_check" CHECK (
    "grossPesewas" >= 0
    AND "commissionPesewas" >= 0
    AND "amountPesewas" >= 0
    AND "processingFeePesewas" >= 0
    AND "commissionPesewas" + "amountPesewas" = "grossPesewas"
  ),
  CONSTRAINT "DriverEarning_trip_fkey"
    FOREIGN KEY ("tripId") REFERENCES "Trip"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DriverEarning_operator_fkey"
    FOREIGN KEY ("operatorProfileId") REFERENCES "OperatorProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DriverEarning_transaction_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DriverEarning_journal_fkey"
    FOREIGN KEY ("journalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "PayoutBatch" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "earningPeriodStart" TIMESTAMP(3) NOT NULL,
  "settlementCutoffAt" TIMESTAMP(3) NOT NULL,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "status" "PayoutBatchStatus" NOT NULL DEFAULT 'SCHEDULED',
  "reconciliationStatus" "ReconciliationStatus" NOT NULL DEFAULT 'PENDING',
  "totalPesewas" BIGINT NOT NULL DEFAULT 0 CHECK ("totalPesewas" >= 0),
  "payoutCount" INTEGER NOT NULL DEFAULT 0 CHECK ("payoutCount" >= 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayoutBatch_calendar_check"
    CHECK (
      "settlementCutoffAt" >= "earningPeriodStart"
      AND "scheduledFor" > "settlementCutoffAt"
    )
);

CREATE TABLE "RecipientAccount" (
  "id" TEXT PRIMARY KEY,
  "operatorProfileId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "method" "RecipientMethod" NOT NULL,
  "network" TEXT NOT NULL,
  "encryptedAccount" BYTEA NOT NULL,
  "accountDigest" TEXT NOT NULL,
  "encryptionKeyId" TEXT NOT NULL,
  "status" "RecipientAccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
  "verifiedAt" TIMESTAMP(3),
  "verificationExpiresAt" TIMESTAMP(3),
  "reviewNotBefore" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RecipientAccount_verified_check" CHECK (
    "status" <> 'VERIFIED' OR "verifiedAt" IS NOT NULL
  ),
  CONSTRAINT "RecipientAccount_operator_fkey"
    FOREIGN KEY ("operatorProfileId") REFERENCES "OperatorProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "Payout" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "batchId" TEXT,
  "operatorProfileId" TEXT NOT NULL,
  "recipientAccountId" TEXT NOT NULL,
  "reservationJournalId" TEXT UNIQUE,
  "clearingJournalId" TEXT UNIQUE,
  "reversalJournalId" TEXT UNIQUE,
  "amountPesewas" BIGINT NOT NULL CHECK ("amountPesewas" > 0),
  "feePesewas" BIGINT NOT NULL DEFAULT 0 CHECK ("feePesewas" >= 0),
  "status" "PayoutStatus" NOT NULL DEFAULT 'SCHEDULED',
  "providerName" TEXT,
  "providerReference" TEXT,
  "providerStatus" TEXT,
  "version" INTEGER NOT NULL DEFAULT 0 CHECK ("version" >= 0),
  "scheduledAt" TIMESTAMP(3) NOT NULL,
  "reservedAt" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3),
  "failureReasonCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payout_state_time_check" CHECK (
    ("reservedAt" IS NOT NULL OR "status" = 'SCHEDULED')
    AND ("paidAt" IS NULL OR "status" IN ('PAID', 'REVERSED'))
    AND ("reversedAt" IS NULL OR "status" = 'REVERSED')
  ),
  CONSTRAINT "Payout_batch_fkey"
    FOREIGN KEY ("batchId") REFERENCES "PayoutBatch"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Payout_operator_fkey"
    FOREIGN KEY ("operatorProfileId") REFERENCES "OperatorProfile"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Payout_recipient_fkey"
    FOREIGN KEY ("recipientAccountId") REFERENCES "RecipientAccount"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Payout_reservation_journal_fkey"
    FOREIGN KEY ("reservationJournalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Payout_clearing_journal_fkey"
    FOREIGN KEY ("clearingJournalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Payout_reversal_journal_fkey"
    FOREIGN KEY ("reversalJournalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "PayoutEarningAllocation" (
  "id" TEXT PRIMARY KEY,
  "payoutId" TEXT NOT NULL,
  "earningId" TEXT NOT NULL,
  "amountPesewas" BIGINT NOT NULL CHECK ("amountPesewas" > 0),
  "status" "PayoutAllocationStatus" NOT NULL DEFAULT 'RESERVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settledAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3),
  CONSTRAINT "PayoutAllocation_payout_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "Payout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PayoutAllocation_earning_fkey"
    FOREIGN KEY ("earningId") REFERENCES "DriverEarning"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "FinancialDispute" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "transactionId" TEXT NOT NULL,
  "earningId" TEXT,
  "payoutId" TEXT,
  "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
  "reasonCode" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "evidenceReference" TEXT NOT NULL,
  "holdPesewas" BIGINT NOT NULL CHECK ("holdPesewas" >= 0),
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolvedByUserId" TEXT,
  "resolution" TEXT,
  CONSTRAINT "FinancialDispute_transaction_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialDispute_earning_fkey"
    FOREIGN KEY ("earningId") REFERENCES "DriverEarning"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialDispute_payout_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "Payout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialDispute_resolver_fkey"
    FOREIGN KEY ("resolvedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "FinancialAdjustment" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "transactionId" TEXT NOT NULL,
  "disputeId" TEXT,
  "journalId" TEXT UNIQUE,
  "adjustmentType" "AdjustmentType" NOT NULL,
  "status" "AdjustmentStatus" NOT NULL DEFAULT 'DRAFT',
  "amountPesewas" BIGINT NOT NULL CHECK ("amountPesewas" > 0),
  "reason" TEXT NOT NULL,
  "evidenceReference" TEXT NOT NULL,
  "requestedByUserId" TEXT NOT NULL,
  "approvedByUserId" TEXT,
  "approvedAt" TIMESTAMP(3),
  "postedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialAdjustment_transaction_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAdjustment_dispute_fkey"
    FOREIGN KEY ("disputeId") REFERENCES "FinancialDispute"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAdjustment_journal_fkey"
    FOREIGN KEY ("journalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAdjustment_approver_fkey"
    FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAdjustment_requester_fkey"
    FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ProviderEvent" (
  "id" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL,
  "providerEventId" TEXT NOT NULL,
  "eventType" "ProviderEventType" NOT NULL,
  "signatureValid" BOOLEAN NOT NULL,
  "providerReference" TEXT,
  "transactionId" TEXT,
  "payoutId" TEXT,
  "eventOccurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "encryptedPayload" BYTEA NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "encryptionKeyId" TEXT NOT NULL,
  "normalizedStatus" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "ProviderEvent_transaction_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProviderEvent_payout_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "Payout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ProviderReconciliationRecord" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "provider" TEXT NOT NULL,
  "settlementDate" DATE NOT NULL,
  "currency" "FinancialCurrency" NOT NULL DEFAULT 'GHS',
  "providerGrossPesewas" BIGINT NOT NULL CHECK ("providerGrossPesewas" >= 0),
  "providerFeePesewas" BIGINT NOT NULL DEFAULT 0 CHECK ("providerFeePesewas" >= 0),
  "providerNetPesewas" BIGINT NOT NULL,
  "internalNetPesewas" BIGINT NOT NULL,
  "differencePesewas" BIGINT NOT NULL,
  "status" "ReconciliationStatus" NOT NULL DEFAULT 'PENDING',
  "providerFileDigest" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3),
  "reviewedByUserId" TEXT,
  "resolutionNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProviderReconciliation_math_check" CHECK (
    "providerGrossPesewas" - "providerFeePesewas" = "providerNetPesewas"
    AND "internalNetPesewas" - "providerNetPesewas" = "differencePesewas"
  ),
  CONSTRAINT "ProviderReconciliation_reviewer_fkey"
    FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ProviderReconciliationItem" (
  "id" TEXT PRIMARY KEY,
  "reconciliationId" TEXT NOT NULL,
  "transactionId" TEXT,
  "payoutId" TEXT,
  "providerEventId" TEXT,
  "providerReference" TEXT NOT NULL,
  "status" "ReconciliationStatus" NOT NULL DEFAULT 'PENDING',
  "providerAmountPesewas" BIGINT NOT NULL,
  "internalAmountPesewas" BIGINT,
  "differencePesewas" BIGINT NOT NULL,
  "reasonCode" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "resolutionNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProviderReconciliationItem_record_fkey"
    FOREIGN KEY ("reconciliationId") REFERENCES "ProviderReconciliationRecord"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProviderReconciliationItem_transaction_fkey"
    FOREIGN KEY ("transactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProviderReconciliationItem_payout_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "Payout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ProviderReconciliationItem_event_fkey"
    FOREIGN KEY ("providerEventId") REFERENCES "ProviderEvent"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE SEQUENCE "FinancialAuditRecord_sequence_seq";

CREATE TABLE "FinancialAuditRecord" (
  "id" TEXT PRIMARY KEY,
  "sequence" BIGINT NOT NULL DEFAULT nextval('"FinancialAuditRecord_sequence_seq"') UNIQUE,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "financialTransactionId" TEXT,
  "journalId" TEXT,
  "payoutId" TEXT,
  "actorUserId" TEXT,
  "actorRole" TEXT NOT NULL,
  "requestId" TEXT,
  "reason" TEXT,
  "beforeState" JSONB,
  "afterState" JSONB,
  "payloadHash" TEXT NOT NULL,
  "previousRecordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialAuditRecord_transaction_fkey"
    FOREIGN KEY ("financialTransactionId") REFERENCES "FinancialTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAuditRecord_journal_fkey"
    FOREIGN KEY ("journalId") REFERENCES "FinancialJournal"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAuditRecord_payout_fkey"
    FOREIGN KEY ("payoutId") REFERENCES "Payout"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "FinancialAuditRecord_actor_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "FinancialAccount_operator_account_key"
  ON "FinancialAccount"("operatorProfileId", "accountType", "currency")
  WHERE "operatorProfileId" IS NOT NULL;
CREATE INDEX "FinancialAccount_accountType_active_idx"
  ON "FinancialAccount"("accountType", "active");
CREATE INDEX "FinancialAccount_ownerUserId_accountType_idx"
  ON "FinancialAccount"("ownerUserId", "accountType");

CREATE UNIQUE INDEX "FinancialTransaction_kind_idempotencyKey_key"
  ON "FinancialTransaction"("kind", "idempotencyKey");
CREATE UNIQUE INDEX "FinancialTransaction_provider_reference_key"
  ON "FinancialTransaction"("providerName", "providerReference")
  WHERE "providerReference" IS NOT NULL;
CREATE INDEX "FinancialTransaction_status_createdAt_idx"
  ON "FinancialTransaction"("status", "createdAt");
CREATE INDEX "FinancialTransaction_operator_status_createdAt_idx"
  ON "FinancialTransaction"("operatorProfileId", "status", "createdAt");

CREATE UNIQUE INDEX "FinancialJournal_source_key"
  ON "FinancialJournal"("sourceType", "sourceId");
CREATE INDEX "FinancialJournal_status_createdAt_idx"
  ON "FinancialJournal"("status", "createdAt");
CREATE INDEX "FinancialJournal_transaction_idx"
  ON "FinancialJournal"("financialTransactionId");
CREATE INDEX "LedgerLine_journal_idx" ON "LedgerLine"("journalId");
CREATE INDEX "LedgerLine_account_createdAt_idx"
  ON "LedgerLine"("accountId", "createdAt");

CREATE UNIQUE INDEX "DriverEarning_source_key"
  ON "DriverEarning"("sourceType", "sourceId");
CREATE INDEX "DriverEarning_operator_status_earned_idx"
  ON "DriverEarning"("operatorProfileId", "status", "earnedAt");
CREATE INDEX "DriverEarning_status_cleared_idx"
  ON "DriverEarning"("status", "clearedAt");

CREATE UNIQUE INDEX "PayoutBatch_period_key"
  ON "PayoutBatch"("earningPeriodStart", "settlementCutoffAt");
CREATE INDEX "PayoutBatch_status_scheduled_idx"
  ON "PayoutBatch"("status", "scheduledFor");

CREATE UNIQUE INDEX "RecipientAccount_provider_digest_key"
  ON "RecipientAccount"("provider", "accountDigest");
CREATE INDEX "RecipientAccount_operator_status_idx"
  ON "RecipientAccount"("operatorProfileId", "status");

CREATE UNIQUE INDEX "Payout_provider_reference_key"
  ON "Payout"("providerName", "providerReference")
  WHERE "providerReference" IS NOT NULL;
CREATE UNIQUE INDEX "Payout_one_active_per_operator_key"
  ON "Payout"("operatorProfileId")
  WHERE "status" IN ('SCHEDULED', 'RESERVED', 'SUBMITTED', 'PROCESSING', 'UNDER_REVIEW');
CREATE INDEX "Payout_batch_status_idx" ON "Payout"("batchId", "status");
CREATE INDEX "Payout_operator_status_scheduled_idx"
  ON "Payout"("operatorProfileId", "status", "scheduledAt");

CREATE UNIQUE INDEX "PayoutEarningAllocation_payout_earning_key"
  ON "PayoutEarningAllocation"("payoutId", "earningId");
CREATE INDEX "PayoutEarningAllocation_earning_status_idx"
  ON "PayoutEarningAllocation"("earningId", "status");

CREATE INDEX "FinancialDispute_status_opened_idx"
  ON "FinancialDispute"("status", "openedAt");
CREATE INDEX "FinancialDispute_transaction_status_idx"
  ON "FinancialDispute"("transactionId", "status");
CREATE INDEX "FinancialAdjustment_status_created_idx"
  ON "FinancialAdjustment"("status", "createdAt");

CREATE UNIQUE INDEX "ProviderEvent_provider_event_key"
  ON "ProviderEvent"("provider", "providerEventId");
CREATE INDEX "ProviderEvent_provider_reference_idx"
  ON "ProviderEvent"("provider", "providerReference");
CREATE UNIQUE INDEX "ProviderReconciliation_provider_date_file_key"
  ON "ProviderReconciliationRecord"("provider", "settlementDate", "providerFileDigest");
CREATE INDEX "ProviderReconciliation_status_date_idx"
  ON "ProviderReconciliationRecord"("status", "settlementDate");
CREATE UNIQUE INDEX "ProviderReconciliationItem_record_reference_key"
  ON "ProviderReconciliationItem"("reconciliationId", "providerReference");

CREATE INDEX "FinancialAuditRecord_entity_created_idx"
  ON "FinancialAuditRecord"("entityType", "entityId", "createdAt");
CREATE INDEX "FinancialAuditRecord_actor_created_idx"
  ON "FinancialAuditRecord"("actorUserId", "createdAt");

CREATE FUNCTION "assert_financial_journal_balanced"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  debit_total BIGINT;
  credit_total BIGINT;
  line_count INTEGER;
  invalid_line_count INTEGER;
BEGIN
  IF NEW."status" <> 'POSTED' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD."status" = 'POSTED' THEN
    RAISE EXCEPTION 'posted financial journals are immutable';
  END IF;

  SELECT
    COALESCE(SUM(line."amountPesewas") FILTER (WHERE line."direction" = 'DEBIT'), 0),
    COALESCE(SUM(line."amountPesewas") FILTER (WHERE line."direction" = 'CREDIT'), 0),
    COUNT(*),
    COUNT(*) FILTER (
      WHERE line."currency" <> NEW."currency"
         OR account."currency" <> NEW."currency"
         OR line."amountPesewas" <= 0
    )
  INTO debit_total, credit_total, line_count, invalid_line_count
  FROM "LedgerLine" line
  JOIN "FinancialAccount" account ON account."id" = line."accountId"
  WHERE line."journalId" = NEW."id";

  IF line_count < 2 OR invalid_line_count <> 0 OR debit_total = 0 THEN
    RAISE EXCEPTION 'posted journal requires at least two valid lines';
  END IF;

  IF debit_total <> credit_total THEN
    RAISE EXCEPTION 'posted journal is not balanced';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "FinancialJournal_balance_before_post"
BEFORE INSERT OR UPDATE OF "status"
ON "FinancialJournal"
FOR EACH ROW
EXECUTE FUNCTION "assert_financial_journal_balanced"();

CREATE FUNCTION "protect_posted_financial_rows"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  journal_status "FinancialJournalStatus";
BEGIN
  SELECT "status" INTO journal_status
  FROM "FinancialJournal"
  WHERE "id" = COALESCE(NEW."journalId", OLD."journalId")
  FOR UPDATE;

  IF journal_status = 'POSTED' THEN
    RAISE EXCEPTION 'posted ledger lines are immutable';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "LedgerLine_immutable_when_posted"
BEFORE INSERT OR UPDATE OR DELETE
ON "LedgerLine"
FOR EACH ROW
EXECUTE FUNCTION "protect_posted_financial_rows"();

CREATE FUNCTION "protect_posted_financial_journal"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."status" = 'POSTED' THEN
    RAISE EXCEPTION 'posted financial journals are immutable; post a reversal';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "FinancialJournal_delete_when_posted"
BEFORE DELETE ON "FinancialJournal"
FOR EACH ROW
WHEN (OLD."status" = 'POSTED')
EXECUTE FUNCTION "protect_posted_financial_journal"();

CREATE FUNCTION "assert_payout_reservation_complete"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allocation_total BIGINT;
  reservation_posted BOOLEAN;
BEGIN
  IF NEW."status" = 'RESERVED'
     AND (TG_OP = 'INSERT' OR OLD."status" <> 'RESERVED') THEN
    SELECT COALESCE(SUM("amountPesewas"), 0)
    INTO allocation_total
    FROM "PayoutEarningAllocation"
    WHERE "payoutId" = NEW."id"
      AND "status" = 'RESERVED';

    SELECT "status" = 'POSTED'
    INTO reservation_posted
    FROM "FinancialJournal"
    WHERE "id" = NEW."reservationJournalId";

    IF NEW."reservationJournalId" IS NULL
       OR NEW."reservedAt" IS NULL
       OR reservation_posted IS DISTINCT FROM TRUE
       OR allocation_total <> NEW."amountPesewas" THEN
      RAISE EXCEPTION 'reserved payout requires a posted reservation journal and exact earning allocations';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Payout_exact_reservation"
BEFORE INSERT OR UPDATE OF "status"
ON "Payout"
FOR EACH ROW
EXECUTE FUNCTION "assert_payout_reservation_complete"();

CREATE TRIGGER "FinancialJournal_update_when_posted"
BEFORE UPDATE ON "FinancialJournal"
FOR EACH ROW
WHEN (OLD."status" = 'POSTED')
EXECUTE FUNCTION "protect_posted_financial_journal"();

CREATE FUNCTION "protect_financial_audit_record"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'financial audit records are append-only';
END;
$$;

CREATE TRIGGER "FinancialAuditRecord_append_only_update"
BEFORE UPDATE OR DELETE ON "FinancialAuditRecord"
FOR EACH ROW
EXECUTE FUNCTION "protect_financial_audit_record"();

COMMIT;
```

### 2.1 Required migration implementation checks

Before this SQL can be considered executable, the implementing migration must:

1. be generated from the approved Prisma addition and reviewed for drift;
2. validate that all trigger table/enum names match the deployed PostgreSQL schema;
3. add database-role grants after confirming the actual application role;
4. replace `TEXT` primary-key defaults in the SQL only if the repository has adopted a database-generated UUID/CUID convention;
5. run `prisma validate`, migration dry-run and isolated integration tests;
6. verify the journal-posting trigger permits only draft-to-posted and blocks all further ledger mutation.

## 3. Database constraints and indexes

### 3.1 Financial invariants

| Invariant | Enforcement |
|---|---|
| One currency per journal | Journal/line equality trigger and `FinancialCurrency` enum |
| Positive lines only | `LedgerLine_amountPesewas > 0` check |
| Debits equal credits | Posting trigger |
| Two or more balanced arms | Posting trigger `line_count >= 2` |
| Posted journal immutability | Update/delete and ledger-line triggers |
| Audit append-only | `FinancialAuditRecord` update/delete trigger |
| Exact ride earning split | `commission + amount = gross` constraint |
| Exact payout reservation | Reservation trigger requires posted reservation reference and exact earning-allocation sum |
| Non-negative fees and balances | SQL `CHECK` constraints plus application safe-integer validation |
| No duplicate posting | `FinancialJournal.transactionKey` and `(sourceType, sourceId)` unique |
| No duplicate earning | Unique trip, source, transaction and journal links |
| One active payout per operator | Partial unique index over non-terminal payout states |
| No duplicate provider webhook | Unique `(provider, providerEventId)` |
| No duplicate payout allocation | Unique `(payoutId, earningId)` |
| No duplicate recipient | Unique provider/account digest |
| No negative provider reconciliation | Gross/fee checks and exact net equation |

### 3.2 Query/index coverage

- Operator balances: `(operatorProfileId, status, earnedAt)`, then immutable journal lines by account/time.
- Weekly batch: payout status/schedule and period/cutoff unique key.
- Payout locking: one-active-payout partial index plus `(operatorProfileId, status, scheduledAt)`.
- Provider matching: provider reference and provider event indexes.
- Audit/support: entity/action timestamps and actor timestamps.
- Dispute/adjustment review: status/time and transaction/status indexes.
- Reconciliation exceptions: status/settlement-date indexes.

### 3.3 Security and permission controls

The finance tables must be inaccessible to the general Prisma application role except through narrowly scoped service grants. Proposed permissions are:

- `FINANCE_READ`
- `FINANCE_RECONCILE`
- `FINANCE_ADJUSTMENT_REQUEST`
- `FINANCE_ADJUSTMENT_APPROVE`
- `PAYOUT_EXCEPTION_APPROVE`
- `RECIPIENT_ACCOUNT_APPROVE`
- `FINANCIAL_EXPORT`

The requestor and approver must be different for adjustments and payout exceptions. No role receives direct SQL access to `RecipientAccount.encryptedAccount`, `ProviderEvent.encryptedPayload`, journal posting or audit deletion. General administrative APIs must continue to have no finance permission by implication.

Recipient data controls:

- envelope encryption under a managed key;
- only a digest, not account text, participates in uniqueness;
- no plaintext recipient number in journal descriptions, logs, audit payloads or provider error fields;
- recipient changes return to `PENDING_VERIFICATION`;
- approved changes are versioned; an old row is never repurposed;
- high-risk changes require `reviewNotBefore` and identity re-verification.

## 4. Financial posting and reconciliation examples

### 4.1 Ride collection and earning

Gross GH₵25.00; ROVA commission 375 pesewas; driver earning 2125 pesewas.

Collection attribution:

```text
DEBIT  Provider clearing                       2500
CREDIT Driver liability                        2125
CREDIT ROVA revenue                             375
```

The `FinancialTransaction`, `DriverEarning`, journal and lines are written in one database transaction. The `DriverEarning` row is cleared only after the provider event is signature-valid and reconciled and the persistent `Trip` is verified.

### 4.2 ROVA-absorbed processing fee

If the licensed provider retains a GH₵10.00 fee on the GH₵25.00 example:

```text
DEBIT  Bank clearing                            1500
DEBIT  Processing fee expense                   1000
CREDIT Provider clearing                        2500
```

This fee never changes the driver credit of GH₵21.25 or ROVA commission of GH₵3.75.

### 4.3 Food collection

Gross GH₵200.00:

- restaurant: GH₵135.00;
- delivery partner: GH₵40.00;
- ROVA commission: GH₵25.00;
- provider fee absorbed by ROVA: GH₵10.00.

The liability/revenue recognition is:

```text
DEBIT  Provider clearing                       20000
CREDIT Restaurant liability                    13500
CREDIT Delivery-partner liability               4000
CREDIT ROVA revenue                             2500
```

Provider settlement is:

```text
DEBIT  Bank clearing                           19000
DEBIT  Processing fee expense                   1000
CREDIT Provider clearing                       20000
```

The fee is not subtracted from either partner allocation.

### 4.4 Payout reservation

A GH₵85.00 payout allocation:

```text
DEBIT  Driver liability                         8500
CREDIT Payout clearing                          8500
```

Reservation is recorded atomically with the payout `RESERVED` state and earning-allocation rows. The external provider call is not performed inside the database transaction.

### 4.5 Paid payout

On final provider confirmation:

```text
DEBIT  Payout clearing                          8500
CREDIT Bank/provider clearing                   8500
```

The provider reference, final event, allocation states and payout `PAID` state are committed with the clearing journal.

### 4.6 Failed or reversed payout

If a reserved transfer fails or is reversed:

```text
DEBIT  Payout clearing                          8500
CREDIT Driver liability                         8500
```

This is a new reversal journal. Original reservation and clearing lines remain immutable. A retry receives a distinct payout idempotency key and references the original payout in audit metadata.

### 4.7 Refund

A confirmed authorized refund never edits prior postings. It reverses the relevant original arms in a new journal, after commission/partner impact has been approved by policy and accounting review. The original customer, partner and ROVA effects must remain traceable.

### 4.8 Daily reconciliation

For each provider and settlement date:

```text
provider net = provider gross - provider fee
difference = internal net - provider net
```

Every provider event and statement line maps to a `FinancialTransaction` or `Payout`. Unmatched items create `ProviderReconciliationItem` rows with `EXCEPTION`; they do not silently alter a balance. Daily ROVA commission totals are compared to posted commission-revenue lines.

## 5. Existing data compatibility analysis

### 5.1 Legacy `Trip`

`Trip` may be a verified source reference for a future approved earning, but it is not a ledger:

- legacy `Trip.finalFarePesewas` is not copied into a payable balance;
- an earning requires separate `DriverEarning`, `FinancialTransaction` and immutable journal rows;
- a legacy trip produces at most one `DriverEarning` through the unique `tripId`;
- legacy statuses do not establish provider clearance;
- no backfill is included in this proposal.

### 5.2 Legacy `LedgerEntry`

`LedgerEntry` is retained and treated as read-only legacy/demo data:

- its rows are never read as production balances;
- no foreign key connects it to `FinancialAccount`;
- no backfill classifies it as a driver liability or ROVA revenue;
- no update, deletion or semantic reinterpretation occurs.

### 5.3 Booking and identity

The schema is additive and does not:

- alter booking creation/cancellation behavior;
- alter customer sessions or identity;
- require application `User` identity behavior to change;
- reinterpret a `BookingRequest` as cleared money.

Only an explicit service-generated `FinancialTransaction` may join a booking/trip to finance.

### 5.4 SQLite Trip Connect

Trip Connect remains separate SQLite simulation data. The proposed `EarningSourceType` enum cannot encode a simulation source, and the finance service must reject simulation and manual-test provenance. No SQLite schema, record, API or payout behavior changes are permitted.

### 5.5 Prisma migration ordering

The future migration must be additive. The expected sequence is:

1. create enums and finance tables;
2. add indexes and foreign keys;
3. add checks and triggers;
4. grant narrowly scoped role permissions;
5. deploy read-only/disabled finance services;
6. run a validation/reconciliation period;
7. create backfills only under a separately approved data migration.

No destructive rename, legacy-table conversion or existing-row update is authorized.

## 6. Concurrency and idempotency protections

### 6.1 Atomic posting boundary

The posting service must use one PostgreSQL transaction to:

1. acquire source/earning locks;
2. validate the source, provider clearing and idempotency fingerprint;
3. insert the `FinancialTransaction` and `FinancialJournal` as draft;
4. insert all ledger lines;
5. post the journal, causing the balance trigger to run;
6. create earning/reservation/allocation records and immutable audit rows;
7. create an outbox intent if external work follows;
8. commit.

No external provider call is made while holding the posting transaction.

### 6.2 Payout preparation

For an operator payout:

1. lock the operator or use `pg_advisory_xact_lock(hashtextextended(...))`;
2. re-query posted ledger balances;
3. lock eligible earnings in a deterministic order;
4. reject any held/disputed amount;
5. create one payout and its allocations;
6. insert the reservation journal and post it;
7. rely on the one-active-payout partial unique index;
8. use a conditional `version` update for transitions.

These controls prevent two workers from reserving or submitting the same operator balance.

### 6.3 Idempotency fingerprint

Every business action has:

- a unique stable key for write deduplication;
- a request fingerprint for amount/source conflict detection;
- a provider reference for external matching;
- an audit request ID.

A repeated identical request returns the prior result. A reused key with a different fingerprint is a hard exception, not a silent update.

### 6.4 Per-earning and aggregate settlement

`PayoutEarningAllocation` is the authoritative bridge between payout and earning:

- the payout amount equals the sum of reserved allocations;
- allocations for one payout are unique per earning;
- the sum of reserved/settled allocations cannot exceed the earning amount minus holds, adjustments and reversed allocations;
- aggregate payout reporting is derived from allocations;
- applications must never subtract both an allocation and an aggregate amount for the same transaction.

The pure calculation now also excludes per-earning settled totals from the remainder of an aggregate `paidOutPesewas` total.

### 6.5 Unknown provider finality

A timeout or unknown provider status remains `UNDER_REVIEW`. Workers may reconcile status but must not assume failure and submit a duplicate. Only a terminal provider-confirmed failure or a documented reversal releases a reservation and permits a separately keyed retry.

## 7. Migration rollback and backup strategy

### 7.1 Before execution

Mandatory preconditions:

- verified logical backup and point-in-time recovery snapshot;
- record current Prisma migration history and database version;
- execute only in a disposable clone first;
- confirm database connection points to the approved isolated target;
- stop finance workers (none are currently implemented);
- export schema-only DDL and row counts for existing tables;
- preserve backup restore credentials outside the application repository.

### 7.2 Approved forward run

Use a single Prisma migration transaction where feasible. If the migration is split, deploy only additive DDL in an initial operation; triggers and grants follow after validation. Never set feature gates on as part of migration execution.

### 7.3 Rollback without financial data

If validation fails before finance data is written:

1. stop the release;
2. verify no finance records exist;
3. execute the separately reviewed inverse migration dropping triggers, finance tables and enums in reverse dependency order;
4. restore the application version;
5. verify `prisma migrate status`, existing table counts and all booking/identity suites.

### 7.4 Rollback after financial data

Once a finance record exists, schema dropping is not the normal rollback:

1. freeze writes and outbound provider operations;
2. snapshot the failed state;
3. retain all finance rows and ledger history;
4. correct forward with a new approved migration or reversal;
5. restore the previous full database snapshot only if the restore point and data-loss window have founder/finance authorization;
6. reconcile every provider/ledger record before reopening traffic.

There must be no application-level script that deletes audit, posted journals or provider events for rollback.

## 8. Expanded test plan

### 8.1 Implemented pure calculation tests

The focused suite passes 32/32 after the FIN-002C corrections:

- Wednesday eligibility evaluates 30 days at the payout date, not the Sunday cutoff.
- An earning after the prior-Sunday cutoff remains excluded from an ordinary payout.
- Below-threshold carry-forward remains unchanged.
- Food provider fee is outside partner/commission allocation.
- Oversized processing fees fail.
- Matching per-earning and aggregate settlement amounts are not deducted twice.
- An aggregate payout remainder is deducted once.
- Existing commission, threshold, closure, refund, source-verification and feature-gate tests remain passing.

The combined finance and persistence-boundary regression command passes 72/72 tests across financial calculations, booking service behavior, Trip Connect local storage and Trip Connect simulation. TypeScript typecheck and focused ESLint also pass.

### 8.2 Proposed database tests

- Reject an unbalanced journal at post transition.
- Reject a posted journal with one line, mismatched currency or zero amount.
- Reject update/delete of posted journals and lines.
- Reverse a posted journal with equal-and-opposite entries.
- Reject duplicate journal transaction keys and source references.
- Reject duplicate provider event delivery.
- Accept replayed provider event with no extra balance effect.
- Reject mismatched idempotency fingerprints.
- Reject a second concurrent active payout for one operator.
- Verify exactly one payout reservation under simultaneous workers.
- Verify conditional version update rejects stale state changes.
- Sum payout allocations exactly to the payout amount.
- Reject allocation above unpaid earning amount.
- Verify failed payout reversal restores the driver liability exactly once.
- Verify unknown status cannot release reservation or be retried as failed.
- Verify final settlement bypasses GH₵100 without bypassing holds.
- Verify small-balance cutoff and 30-day evaluation against UTC.

### 8.3 Source and compatibility tests

- Accept only `PERSISTENT_BOOKING_TRIP` production source.
- Reject `MANUAL_TEST` and `TRIP_CONNECT_SIMULATION` at type/service/database boundaries.
- Reject missing/unverified trip/operator/cleared transaction references.
- Confirm legacy `LedgerEntry` has no effect on finance balances.
- Confirm existing booking, cancellation, sessions and customer identity behave unchanged.
- Confirm Trip Connect SQLite state remains byte/schema independent.

### 8.4 Reconciliation and permissions tests

- Match provider gross, fee and net exactly.
- Route mismatches to `EXCEPTION`, never a silent correction.
- Test duplicate settlement files by digest.
- Test signed/invalid webhook handling and encrypted raw payload access.
- Verify non-finance roles cannot read recipient/account payload or write journals.
- Verify two-person adjustment approval and separation of duties.
- Verify admin override cannot delete or rewrite audit/posted data.
- Verify plaintext recipient identifiers never appear in logs or audit JSON.

### 8.5 Required provider sandbox tests after separate approval

- collection, payout, terminal status and reversal;
- provider timeouts and replay;
- settlement files and fee records;
- key rotation and encryption failure;
- zero live credential and zero real-money assertions.

## 9. Risks requiring founder approval

Founder, finance and qualified Ghanaian professional review is required for:

1. the account chart and custody mapping;
2. treatment of provider-held funds and finality;
3. Ghana employee/contractor legal classification;
4. tax, withholding, payroll and statutory obligations not resolved by this schema;
5. who may approve exceptions, adjustments and recipient-account changes;
6. fee contracts and whether a provider fee is ROVA-absorbed or later customer/partner-facing;
7. food restaurant/delivery-partner contract and commission splits;
8. refund ownership and reversal allocation;
9. dispute-hold authority and retention of outstanding liabilities;
10. data retention and audit export rules for personal/financial data;
11. encryption key custody, rotation and break-glass procedure;
12. account-closure final settlement and employee statutory deadlines;
13. database role, backup operator and production restore authority;
14. licensed provider selection, sandbox agreement and production credentials.

This report does not establish legal or accounting advice. In particular, the schema must not be treated as authority to collect, remit, hold or pay funds.

## 10. Separate migration authorization request

### Requested authorization

> **FIN-002C requests review only. It does not request execution.**

After the risks above are resolved, a separate written request may authorize:

1. creation of the reviewed migration on `dev/customer-system`;
2. execution against one named disposable PostgreSQL clone;
3. no activation of payment or payout gates;
4. no live Mobile Money credentials;
5. no staging or production execution;
6. no backfill from legacy `Trip`, `LedgerEntry` or Trip Connect;
7. schema validation, isolated tests and rollback rehearsal;
8. a report back with exact database name, backup identifier, migration checksum and test evidence.

Execution authority must name:

- approved schema/migration commit SHA;
- target environment and exact database;
- backup/restore owner;
- authorized operator;
- maintenance and rollback window;
- finance and technical approvers;
- confirmation that `PAYMENTS_ENABLED=false` and `PAYOUTS_ENABLED=false`.

If any item is absent, migration execution is not authorized.

## 11. FIN-002C implementation and safety verification

### Implemented

- three pure calculation corrections in `src/lib/financial-calculations.ts`;
- targeted tests in `src/server/__tests__/financial-calculations.test.ts`;
- this design and pre-migration report.

### Intentionally not implemented

- Prisma schema changes;
- migration files or migration execution;
- database backfill;
- provider integration;
- payout workers or outbox workers;
- live/sandbox credential configuration;
- payment or payout activation;
- Trip Connect SQLite changes;
- customer or booking behavior changes;
- vehicle-financing fields or deductions.

### Payment feature gates

The existing defaults remain:

```text
PAYMENTS_ENABLED=false
PAYOUTS_ENABLED=false
```

FIN-002C preserves the requirement that both remain disabled unless a later, separately approved activation phase explicitly changes them.

## 12. Founder review decision form

Record one decision:

- [ ] APPROVED FOR REVIEWED DISPOSABLE-DATABASE MIGRATION PREPARATION
- [ ] APPROVED WITH CONDITIONS
- [ ] RETURN FOR REVISION
- [ ] NOT APPROVED

Required notes/conditions:

```text
Founder:
Finance reviewer:
Legal reviewer:
Schema commit:
Named test database:
Backup identifier:
Conditions:
```

**End of FIN-002C proposal. No financial migration has been executed.**
