import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
  calculateCommission,
  calculateGhanaWeek,
  calculateGhanaSettlementCutoff,
  calculatePayoutEligibility,
  calculateFoodAllocation,
  calculateRefundAndDispute,
  calculateServiceCommission,
  calculateEarningAllocationSummary,
  isWednesdayPayoutDay,
  rejectDuplicateEarningReferences,
  verifyRealEarningSource,
  requireSafeAdd,
  requireSafeSubtract,
  verifyServiceCompletionEvidence,
  type EarningReference,
} from "../../lib/financial-calculations";
import { isPaymentsEnabled, isPayoutsEnabled } from "../feature-flags";

function earning(overrides: Partial<EarningReference> = {}): EarningReference {
  return {
    earningReference: "earning-1",
    amountPesewas: 10_000,
    status: "CLEARED",
    clearedAt: "2026-12-02T10:00:00.000Z",
    source: "PERSISTENT_BOOKING",
    verified: true,
    ...overrides,
  };
}

describe("financial commission calculations", () => {
  it("calculates exact service splits and sums back to the gross", () => {
    const ride = calculateCommission(2_500, 1_500);
    expect(ride).toEqual({
      grossPesewas: 2_500,
      commissionBasisPoints: 1_500,
      commissionPesewas: 375,
      driverEarningPesewas: 2_125,
      currency: "GHS",
    });
    expect(ride.commissionPesewas + ride.driverEarningPesewas).toBe(ride.grossPesewas);
  });

  it("uses deterministic nearest-basis-point rounding", () => {
    expect(calculateCommission(201, 500).commissionPesewas).toBe(10);
    expect(calculateCommission(199, 500).commissionPesewas).toBe(10);
  });

  it("supports configurable ROVA service rates", () => {
    const result = calculateServiceCommission("FOOD", 5_001, {
      RIDE: 1_000,
      TAXI: 1_200,
      FOOD: 2_000,
      DELIVERY: 1_500,
    });
    expect(result.commissionPesewas).toBe(1_000);
    expect(result.driverEarningPesewas).toBe(4_001);
    expect(() => calculateServiceCommission("RIDE", 5_001, {})).toThrow("No commission rate");
  });

  it("rejects invalid, overflow-risk and negative values", () => {
    expect(() => calculateCommission(-1, 1_500)).toThrow("safe non-negative");
    expect(() => calculateCommission(100, -1)).toThrow("between 0 and 10000");
    expect(() => calculateCommission(100, 10_001)).toThrow("between 0 and 10000");
    expect(() => requireSafeAdd(Number.MAX_SAFE_INTEGER, 1)).toThrow("range");
    expect(() => requireSafeSubtract(100, 101)).toThrow("negative balance");
  });
});

describe("verified financial earning sources", () => {
  it("accepts verified persistent booking trip earnings", () => {
    expect(() => verifyRealEarningSource(earning())).not.toThrow();
  });

  it("rejects Trip Connect simulation, manual test and unverified earnings", () => {
    expect(() => verifyRealEarningSource(earning({ source: "TRIP_CONNECT_SIMULATION" })))
      .toThrow("simulation rides cannot create real payable earnings");
    expect(() => verifyRealEarningSource(earning({ source: "MANUAL_TEST" })))
      .toThrow("Manual test earnings");
    expect(() => verifyRealEarningSource(earning({ verified: false })))
      .toThrow("verified persistent");
  });

  it("rejects duplicate earning references", () => {
    expect(() => rejectDuplicateEarningReferences([earning(), earning()]))
      .toThrow("Duplicate earning reference");
  });

  it("requires completed canonical booking ownership and verified provider clearance", () => {
    const evidence = {
      sourceType: "PERSISTENT_BOOKING" as const,
      bookingReference: "booking-1",
      bookingStatus: "COMPLETED" as const,
      bookingStateVersion: 4,
      completedAt: "2026-12-02T20:00:00.000Z",
      operatorProfileId: "operator-1",
      assignedOperatorProfileId: "operator-1",
      providerReference: "provider-1",
      providerSignatureValid: true,
      providerStatus: "CLEARED" as const,
      providerClearedAt: "2026-12-02T20:01:00.000Z",
      requestFingerprint: "fingerprint-1",
    };

    expect(verifyServiceCompletionEvidence(evidence, {
      operatorProfileId: "operator-1",
      requestFingerprint: "fingerprint-1",
    })).toBe(evidence);

    expect(() => verifyServiceCompletionEvidence(evidence, {
      operatorProfileId: "operator-2",
      requestFingerprint: "fingerprint-1",
    })).toThrow("operator assignment");
    expect(() => verifyServiceCompletionEvidence({
      ...evidence,
      providerSignatureValid: false,
    }, {
      operatorProfileId: "operator-1",
      requestFingerprint: "fingerprint-1",
    })).toThrow("provider clearance");
  });

  it("rejects pending, held and disputed amounts from available cleared earnings", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    const result = calculatePayoutEligibility({
      now,
      accountClosed: false,
      earnings: [
        earning({ earningReference: "cleared", amountPesewas: 12_000, status: "CLEARED" }),
        earning({ earningReference: "pending", amountPesewas: 50_000, status: "PENDING", clearedAt: null }),
        earning({ earningReference: "held", amountPesewas: 20_000, status: "HELD", clearedAt: null }),
        earning({ earningReference: "disputed", amountPesewas: 30_000, status: "DISPUTED", clearedAt: null }),
      ],
    });
    expect(result.availablePesewas).toBe(12_000);
    expect(result.eligiblePesewas).toBe(12_000);
  });
});

describe("payout earning allocation integrity", () => {
  it("counts reserved and settled allocations but restores released and reversed liabilities", () => {
    const result = calculateEarningAllocationSummary({
      earningAmountPesewas: 10_000,
      allocations: [
        { allocationId: "a1", payoutId: "p1", amountPesewas: 3_000, status: "RESERVED" },
        { allocationId: "a2", payoutId: "p2", amountPesewas: 2_000, status: "SETTLED" },
        { allocationId: "a3", payoutId: "p3", amountPesewas: 1_000, status: "RELEASED" },
        { allocationId: "a4", payoutId: "p4", amountPesewas: 500, status: "REVERSED" },
      ],
    });

    expect(result).toEqual({
      earningAmountPesewas: 10_000,
      deductedPesewas: 0,
      reservedPesewas: 3_000,
      settledPesewas: 2_000,
      outstandingPesewas: 5_000,
    });
  });

  it("rejects aggregate over-allocation and duplicate allocation records", () => {
    expect(() => calculateEarningAllocationSummary({
      earningAmountPesewas: 1_000,
      heldPesewas: 200,
      allocations: [
        { allocationId: "a1", payoutId: "p1", amountPesewas: 900, status: "RESERVED" },
      ],
    })).toThrow("negative balance");

    expect(() => calculateEarningAllocationSummary({
      earningAmountPesewas: 2_000,
      allocations: [
        { allocationId: "duplicate", payoutId: "p1", amountPesewas: 500, status: "RESERVED" },
        { allocationId: "duplicate", payoutId: "p2", amountPesewas: 500, status: "RESERVED" },
      ],
    })).toThrow("Duplicate payout allocation");
  });
});

describe("Ghana weekly payout eligibility", () => {
  it("excludes the new Monday-to-cutoff period at Wednesday settlement", () => {
    const cutoff = calculateGhanaSettlementCutoff(new Date("2026-12-09T12:00:00.000Z"));
    expect(cutoff.cutoff.toISOString()).toBe("2026-12-06T23:59:59.999Z");

    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      settlementCutoffAt: cutoff.cutoff.toISOString(),
      accountClosed: false,
      earnings: [
        earning({ earningReference: "previous", amountPesewas: 12_000, clearedAt: "2026-12-05T12:00:00.000Z" }),
        earning({ earningReference: "new-period", amountPesewas: 20_000, clearedAt: "2026-12-09T10:00:00.000Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(12_000);
    expect(result.eligiblePesewas).toBe(12_000);
  });

  it("includes prior unpaid periods at the Wednesday cutoff", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      settlementCutoffAt: "2026-12-06T23:59:59.999Z",
      accountClosed: false,
      earnings: [
        earning({ earningReference: "two-weeks", amountPesewas: 4_000, clearedAt: "2026-11-25T10:00:00.000Z" }),
        earning({ earningReference: "last-week", amountPesewas: 7_000, clearedAt: "2026-12-03T10:00:00.000Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(11_000);
    expect(result.eligiblePesewas).toBe(11_000);
  });

  it("uses Ghana UTC week boundaries and Wednesday", () => {
    const week = calculateGhanaWeek(new Date("2026-12-09T12:00:00.000Z"));
    expect(week.mondayStart.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(week.sundayCutoff.toISOString()).toBe("2026-12-13T23:59:59.999Z");
    expect(week.nextWednesday.toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(isWednesdayPayoutDay(new Date("2026-12-09T12:00:00.000Z"))).toBe(true);
  });

  it("requires GH₵100 and pays the full cleared balance", () => {
    const exact = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ amountPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS })],
    });
    expect(exact.reason).toBe("WEDNESDAY_THRESHOLD");
    expect(exact.eligiblePesewas).toBe(10_000);

    const full = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ earningReference: "a", amountPesewas: 7_500 }), earning({ earningReference: "b", amountPesewas: 9_500 })],
    });
    expect(full.eligiblePesewas).toBe(17_000);
  });

  it("automatically carries below-threshold balances forward", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ amountPesewas: 6_400 })],
    });
    expect(result.reason).toBe("BELOW_THRESHOLD");
    expect(result.eligiblePesewas).toBe(0);
    expect(result.carriedForwardPesewas).toBe(6_400);
  });

  it("combines balances across multiple weeks", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [
        earning({ earningReference: "week-1", amountPesewas: 6_400, clearedAt: "2026-11-30T10:00:00.000Z" }),
        earning({ earningReference: "week-2", amountPesewas: 5_200, clearedAt: "2026-12-03T10:00:00.000Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(11_600);
    expect(result.eligiblePesewas).toBe(11_600);
  });

  it("calculates 30-day age only from the oldest unpaid outstanding earning", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    const cutoff = "2026-12-06T23:59:59.999Z";
    const result = calculatePayoutEligibility({
      now,
      settlementCutoffAt: cutoff,
      accountClosed: false,
      earnings: [
        earning({ earningReference: "old-settled", amountPesewas: 10_000, settledPesewas: 10_000, clearedAt: "2026-10-01T10:00:00.000Z" }),
        earning({ earningReference: "remaining-old", amountPesewas: 10_000, settledPesewas: 6_500, clearedAt: "2026-11-06T23:59:59.999Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(3_500);
    expect(result.reason).toBe("SMALL_BALANCE_30_DAY");
  });

  it("does not let fully settled older earnings trigger the 30-day safeguard", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      settlementCutoffAt: "2026-12-06T23:59:59.999Z",
      accountClosed: false,
      earnings: [
        earning({ earningReference: "old-settled", amountPesewas: 10_000, settledPesewas: 10_000, clearedAt: "2026-10-01T10:00:00.000Z" }),
        earning({ earningReference: "new-unpaid", amountPesewas: 2_000, settledPesewas: 0, clearedAt: "2026-12-05T10:00:00.000Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(2_000);
    expect(result.reason).toBe("BELOW_THRESHOLD");
  });

  it("handles partial payout and adjustments against the remaining unpaid earning", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      settlementCutoffAt: "2026-12-06T23:59:59.999Z",
      accountClosed: false,
      earnings: [
        earning({ earningReference: "part-paid", amountPesewas: 10_000, settledPesewas: 4_000, adjustmentPesewas: 500, clearedAt: "2026-11-06T23:59:59.999Z" }),
      ],
    });
    expect(result.availablePesewas).toBe(5_500);
    expect(result.reason).toBe("SMALL_BALANCE_30_DAY");
  });

  it("pays an eligible small balance on the 30th calendar day on Wednesday", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    const result = calculatePayoutEligibility({
      now,
      settlementCutoffAt: "2026-12-06T23:59:59.999Z",
      accountClosed: false,
      earnings: [earning({ amountPesewas: 3_500, clearedAt: "2026-11-09T12:00:00.000Z" })],
    });
    expect(result.reason).toBe("SMALL_BALANCE_30_DAY");
    expect(result.eligiblePesewas).toBe(3_500);
  });

  it("does not delay 30-day eligibility until the Sunday cutoff reaches 30 days", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      settlementCutoffAt: "2026-12-06T23:59:59.999Z",
      accountClosed: false,
      earnings: [earning({
        amountPesewas: 3_500,
        earnedAt: "2026-11-09T12:00:00.000Z",
        clearedAt: "2026-11-09T12:00:00.000Z",
      })],
    });

    expect(result.reason).toBe("SMALL_BALANCE_30_DAY");
    expect(result.eligiblePesewas).toBe(3_500);
  });

  it("keeps a small balance carried on a non-Wednesday", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-08T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ amountPesewas: 3_500, clearedAt: "2026-11-08T12:00:00.000Z" })],
    });
    expect(result.reason).toBe("NOT_PAYOUT_DAY");
    expect(result.eligiblePesewas).toBe(0);
  });

  it("waives the threshold and pays the full balance on account closure", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-08T12:00:00.000Z"),
      accountClosed: true,
      earnings: [earning({ amountPesewas: 3_500 })],
    });
    expect(result.reason).toBe("ACCOUNT_CLOSED");
    expect(result.eligiblePesewas).toBe(3_500);
  });

  it("subtracts paid payouts and approved adjustments and rejects negative balances", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ amountPesewas: 12_000 })],
      paidOutPesewas: 2_000,
      adjustmentsPesewas: 500,
      heldPesewas: 1_000,
    });
    expect(result.availablePesewas).toBe(8_500);
    expect(result.eligiblePesewas).toBe(0);

    expect(() => calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [earning({ amountPesewas: 100 })],
      paidOutPesewas: 200,
    })).toThrow("negative balance");
  });

  it("does not deduct aggregate payout totals already allocated per earning", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [
        earning({ amountPesewas: 12_000, settledPesewas: 4_000 }),
      ],
      paidOutPesewas: 4_000,
    });

    expect(result.availablePesewas).toBe(8_000);
  });

  it("deducts only the unallocated remainder of an aggregate payout total", () => {
    const result = calculatePayoutEligibility({
      now: new Date("2026-12-09T12:00:00.000Z"),
      accountClosed: false,
      earnings: [
        earning({ earningReference: "allocated", amountPesewas: 12_000, settledPesewas: 4_000 }),
        earning({ earningReference: "unallocated", amountPesewas: 5_000 }),
      ],
      paidOutPesewas: 5_000,
    });

    expect(result.availablePesewas).toBe(12_000);
  });
});

describe("financial feature gates", () => {
  it("keeps payment and payout processing disabled unless explicitly enabled", () => {
    vi.stubEnv("PAYMENTS_ENABLED", "false");
    vi.stubEnv("PAYOUTS_ENABLED", "false");
    expect(isPaymentsEnabled()).toBe(false);
    expect(isPayoutsEnabled()).toBe(false);

    vi.stubEnv("PAYMENTS_ENABLED", "true");
    vi.stubEnv("PAYOUTS_ENABLED", "true");
    expect(isPaymentsEnabled()).toBe(true);
    expect(isPayoutsEnabled()).toBe(true);
  });
});

describe("multi-party food allocation", () => {
  it("allocates restaurant, delivery partner, ROVA commission and fee exactly", () => {
    expect(calculateFoodAllocation({
      grossPesewas: 20_000,
      restaurantPesewas: 13_500,
      deliveryPartnerPesewas: 4_000,
      rovaCommissionPesewas: 2_500,
      rovaProcessingFeePesewas: 1_000,
    })).toEqual({
      grossPesewas: 20_000,
      restaurantPesewas: 13_500,
      deliveryPartnerPesewas: 4_000,
      rovaCommissionPesewas: 2_500,
      rovaProcessingFeePesewas: 1_000,
      currency: "GHS",
    });
  });

  it("treats an absorbed provider fee as a ROVA expense outside partner allocations", () => {
    const withFee = calculateFoodAllocation({
      grossPesewas: 20_000,
      restaurantPesewas: 13_500,
      deliveryPartnerPesewas: 4_000,
      rovaCommissionPesewas: 2_500,
      rovaProcessingFeePesewas: 1_000,
    });

    expect(withFee.restaurantPesewas + withFee.deliveryPartnerPesewas).toBe(17_500);
    expect(withFee.rovaCommissionPesewas).toBe(2_500);
  });

  it("does not assume a delivery partner receives the remaining post-commission amount", () => {
    expect(() => calculateFoodAllocation({
      grossPesewas: 20_000,
      restaurantPesewas: 10_000,
      deliveryPartnerPesewas: 5_000,
      rovaCommissionPesewas: 3_000,
      rovaProcessingFeePesewas: 500,
    })).toThrow("reconcile exactly");
  });

  it("rejects allocations that do not sum exactly to gross", () => {
    expect(() => calculateFoodAllocation({
      grossPesewas: 10_000,
      restaurantPesewas: 6_000,
      deliveryPartnerPesewas: 3_000,
      rovaCommissionPesewas: 500,
    })).toThrow("reconcile exactly");
  });

  it("rejects a processing expense larger than the gross collection", () => {
    expect(() => calculateFoodAllocation({
      grossPesewas: 1_000,
      restaurantPesewas: 700,
      deliveryPartnerPesewas: 200,
      rovaCommissionPesewas: 100,
      rovaProcessingFeePesewas: 1_001,
    })).toThrow("cannot exceed");
  });
});

describe("refund and dispute arithmetic", () => {
  it("reconciles refund and hold amounts exactly", () => {
    expect(calculateRefundAndDispute({
      grossPesewas: 10_000,
      refundPesewas: 2_500,
      disputedHoldPesewas: 1_000,
    })).toEqual({
      grossPesewas: 10_000,
      refundPesewas: 2_500,
      disputedHoldPesewas: 1_000,
      refundedNetPesewas: 7_500,
      postHoldAvailablePesewas: 6_500,
    });
  });

  it("rejects refund or hold above gross and negative values", () => {
    expect(() => calculateRefundAndDispute({ grossPesewas: 100, refundPesewas: 101, disputedHoldPesewas: 0 }))
      .toThrow("Refund cannot exceed");
    expect(() => calculateRefundAndDispute({ grossPesewas: 100, refundPesewas: 0, disputedHoldPesewas: 101 }))
      .toThrow("Dispute hold cannot exceed");
    expect(() => calculateRefundAndDispute({ grossPesewas: -1, refundPesewas: 0, disputedHoldPesewas: 0 }))
      .toThrow("safe non-negative");
  });
});
