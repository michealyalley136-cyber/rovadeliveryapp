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
