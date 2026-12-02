export const GHANA_CURRENCY = "GHS" as const;
export const GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS = 10_000;
export const SMALL_BALANCE_30_DAY_MS = 30 * 86_400_000;
export const GHANA_SETTLEMENT_TIMEZONE = "UTC";

export type FinancialService = "RIDE" | "TAXI" | "FOOD" | "DELIVERY";
export type EarningStatus = "PENDING" | "CLEARED" | "HELD" | "DISPUTED";
export type FinancialSource = "PERSISTENT_BOOKING" | "TRIP_CONNECT_SIMULATION" | "MANUAL_TEST";

export type CommissionRatesBasisPoints = Partial<Record<FinancialService, number>>;

export type EarningReference = {
  earningReference: string;
  amountPesewas: number;
  status: EarningStatus;
  earnedAt?: string | null;
  clearedAt: string | null;
  settledPesewas?: number;
  adjustmentPesewas?: number;
  heldPesewas?: number;
  source: FinancialSource;
  verified: boolean;
};

export type PayoutEligibilityInput = {
  now: Date;
  settlementCutoffAt?: string;
  accountClosed: boolean;
  earnings: ReadonlyArray<EarningReference>;
  paidOutPesewas?: number;
  adjustmentsPesewas?: number;
  heldPesewas?: number;
};

export type PayoutEligibility = {
  availablePesewas: number;
  eligiblePesewas: number;
  carriedForwardPesewas: number;
  minimumThresholdPesewas: number;
  accountClosed: boolean;
  reason: "ACCOUNT_CLOSED" | "WEDNESDAY_THRESHOLD" | "SMALL_BALANCE_30_DAY" | "BELOW_THRESHOLD" | "NOT_PAYOUT_DAY";
};

export type CommissionBreakdown = {
  grossPesewas: number;
  commissionBasisPoints: number;
  commissionPesewas: number;
  driverEarningPesewas: number;
  currency: typeof GHANA_CURRENCY;
};

export type GhanaWeek = {
  mondayStart: Date;
  sundayCutoff: Date;
  nextWednesday: Date;
};

export type VerifiedServiceCompletionEvidence = {
  sourceType: "PERSISTENT_BOOKING";
  bookingReference: string;
  bookingStatus: "COMPLETED";
  bookingStateVersion: number;
  completedAt: string;
  operatorProfileId: string;
  assignedOperatorProfileId: string;
  providerReference: string;
  providerSignatureValid: boolean;
  providerStatus: "CLEARED";
  providerClearedAt: string;
  requestFingerprint: string;
};

export type PayoutAllocationStatus = "RESERVED" | "SETTLED" | "RELEASED" | "REVERSED";

export type PayoutEarningAllocation = {
  allocationId: string;
  payoutId: string;
  amountPesewas: number;
  status: PayoutAllocationStatus;
};

export type EarningAllocationSummary = {
  earningAmountPesewas: number;
  deductedPesewas: number;
  reservedPesewas: number;
  settledPesewas: number;
  outstandingPesewas: number;
};

function requireSafePesewas(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a safe non-negative integer in pesewas.`);
  }
  return value;
}

export function requireSafeAdd(leftPesewas: number, rightPesewas: number, label = "Amount") {
  const left = requireSafePesewas(leftPesewas, `${label} left operand`);
  const right = requireSafePesewas(rightPesewas, `${label} right operand`);
  const result = left + right;
  if (!Number.isSafeInteger(result)) throw new Error(`${label} exceeds the supported integer range.`);
  return result;
}

export function requireSafeSubtract(leftPesewas: number, rightPesewas: number, label = "Amount") {
  const left = requireSafePesewas(leftPesewas, `${label} left operand`);
  const right = requireSafePesewas(rightPesewas, `${label} right operand`);
  if (right > left) throw new Error(`${label} cannot create a negative balance.`);
  return left - right;
}

export function calculateCommission(
  grossPesewas: number,
  commissionBasisPoints: number,
): CommissionBreakdown {
  const gross = requireSafePesewas(grossPesewas, "Gross fare");
  if (!Number.isSafeInteger(commissionBasisPoints) || commissionBasisPoints < 0 || commissionBasisPoints > 10_000) {
    throw new Error("Commission basis points must be an integer between 0 and 10000.");
  }

  const commission = Number(
    (BigInt(gross) * BigInt(commissionBasisPoints) + 5_000n) / 10_000n,
  );
  if (!Number.isSafeInteger(commission)) throw new Error("Commission exceeds the supported integer range.");

  return {
    grossPesewas: gross,
    commissionBasisPoints,
    commissionPesewas: commission,
    driverEarningPesewas: gross - commission,
    currency: GHANA_CURRENCY,
  };
}

export function calculateServiceCommission(
  service: FinancialService,
  grossPesewas: number,
  ratesBasisPoints: CommissionRatesBasisPoints,
) {
  const rate = ratesBasisPoints[service];
  if (rate === undefined) throw new Error(`No commission rate is configured for ${service}.`);
  return calculateCommission(grossPesewas, rate);
}

export function verifyRealEarningSource(earning: EarningReference) {
  if (earning.source === "TRIP_CONNECT_SIMULATION") {
    throw new Error("Trip Connect simulation rides cannot create real payable earnings.");
  }
  if (earning.source === "MANUAL_TEST") {
    throw new Error("Manual test earnings cannot create real payable earnings.");
  }
  if (!earning.verified) throw new Error("Financial earnings require a verified persistent booking source.");
  if (earning.status !== "CLEARED" || !earning.clearedAt) {
    throw new Error("Financial earnings require a cleared transaction.");
  }
  requireSafePesewas(earning.amountPesewas, "Earning amount");
  if (!earning.earningReference.trim()) throw new Error("Earning reference is required.");
}

export function rejectDuplicateEarningReferences(entries: ReadonlyArray<EarningReference>) {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.earningReference.trim()) throw new Error("Earning reference is required.");
    if (seen.has(entry.earningReference)) {
      throw new Error(`Duplicate earning reference: ${entry.earningReference}`);
    }
    seen.add(entry.earningReference);
  }
  return entries;
}

export function verifyServiceCompletionEvidence(
  evidence: VerifiedServiceCompletionEvidence,
  expected: {
    operatorProfileId: string;
    requestFingerprint: string;
  },
) {
  if (evidence.sourceType !== "PERSISTENT_BOOKING") {
    throw new Error("Only canonical persistent bookings can create real payable earnings.");
  }
  if (!evidence.bookingReference.trim()) throw new Error("Booking reference is required.");
  if (evidence.bookingStatus !== "COMPLETED") {
    throw new Error("Financial earnings require a completed persistent booking.");
  }
  if (!Number.isSafeInteger(evidence.bookingStateVersion) || evidence.bookingStateVersion < 0) {
    throw new Error("Booking state version must be a safe non-negative integer.");
  }
  if (!Number.isFinite(new Date(evidence.completedAt).getTime())) {
    throw new Error("Service completion timestamp is invalid.");
  }
  if (
    evidence.operatorProfileId !== evidence.assignedOperatorProfileId
    || evidence.operatorProfileId !== expected.operatorProfileId
  ) {
    throw new Error("Earning owner must match the verified booking operator assignment.");
  }
  if (evidence.requestFingerprint !== expected.requestFingerprint) {
    throw new Error("Verified service evidence does not match the earning request fingerprint.");
  }
  if (
    evidence.providerStatus !== "CLEARED"
    || !evidence.providerSignatureValid
    || !evidence.providerReference.trim()
    || !Number.isFinite(new Date(evidence.providerClearedAt).getTime())
  ) {
    throw new Error("Financial earnings require signature-verified provider clearance.");
  }
  return evidence;
}

export function calculateEarningAllocationSummary(input: {
  earningAmountPesewas: number;
  adjustmentPesewas?: number;
  heldPesewas?: number;
  allocations: ReadonlyArray<PayoutEarningAllocation>;
}): EarningAllocationSummary {
  const earningAmount = requireSafePesewas(input.earningAmountPesewas, "Earning amount");
  const adjustment = requireSafePesewas(input.adjustmentPesewas ?? 0, "Earning adjustment");
  const held = requireSafePesewas(input.heldPesewas ?? 0, "Earning hold");
  const deducted = requireSafeAdd(adjustment, held, "Earning deductions");
  const allocationIds = new Set<string>();
  let reserved = 0;
  let settled = 0;

  for (const allocation of input.allocations) {
    if (!allocation.allocationId.trim() || !allocation.payoutId.trim()) {
      throw new Error("Payout allocation identifiers are required.");
    }
    if (allocationIds.has(allocation.allocationId)) {
      throw new Error(`Duplicate payout allocation: ${allocation.allocationId}`);
    }
    allocationIds.add(allocation.allocationId);
    const amount = requireSafePesewas(allocation.amountPesewas, "Payout allocation");

    if (allocation.status === "RESERVED") {
      reserved = requireSafeAdd(reserved, amount, "Reserved payout allocations");
    } else if (allocation.status === "SETTLED") {
      settled = requireSafeAdd(settled, amount, "Settled payout allocations");
    }
  }

  const unavailable = requireSafeAdd(deducted, requireSafeAdd(reserved, settled), "Allocated earning");
  return {
    earningAmountPesewas: earningAmount,
    deductedPesewas: deducted,
    reservedPesewas: reserved,
    settledPesewas: settled,
    outstandingPesewas: requireSafeSubtract(earningAmount, unavailable, "Outstanding earning allocation"),
  };
}

export function calculateGhanaWeek(now: Date): GhanaWeek {
  if (!Number.isFinite(now.getTime())) throw new Error("Payout date is invalid.");
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const weekday = now.getUTCDay();
  const dayStart = new Date(Date.UTC(year, month, day));
  const mondayOffset = (weekday + 6) % 7;
  const mondayStart = new Date(dayStart.getTime() - mondayOffset * 86_400_000);
  const sundayCutoff = new Date(mondayStart.getTime() + 7 * 86_400_000 - 1);
  const nextWednesday = new Date(mondayStart.getTime() + 9 * 86_400_000);
  return { mondayStart, sundayCutoff, nextWednesday };
}

export function isWednesdayPayoutDay(now: Date) {
  if (!Number.isFinite(now.getTime())) throw new Error("Payout date is invalid.");
  return now.getUTCDay() === 3;
}

export function calculateGhanaSettlementCutoff(now: Date) {
  const week = calculateGhanaWeek(now);
  const previousSunday = new Date(week.mondayStart.getTime() - 1);
  return { cutoff: previousSunday, currentPeriodStart: week.mondayStart };
}

export function calculatePayoutEligibility(input: PayoutEligibilityInput): PayoutEligibility {
  rejectDuplicateEarningReferences(input.earnings);
  const globalPaidOut = requireSafePesewas(input.paidOutPesewas ?? 0, "Paid-out amount");
  const globalAdjustments = requireSafePesewas(input.adjustmentsPesewas ?? 0, "Adjustment amount");
  const globalHeld = requireSafePesewas(input.heldPesewas ?? 0, "Held amount");

  const cutoff = input.settlementCutoffAt
    ? new Date(input.settlementCutoffAt)
    : calculateGhanaSettlementCutoff(input.now).cutoff;
  if (!Number.isFinite(cutoff.getTime())) throw new Error("Settlement cutoff timestamp is invalid.");

  const outstanding: Array<{ amount: number; clearedAt: Date }> = [];
  let perEarningSettledPesewas = 0;

  for (const earning of input.earnings) {
    if (earning.status !== "CLEARED") continue;
    if (earning.source === "TRIP_CONNECT_SIMULATION" || earning.source === "MANUAL_TEST" || !earning.verified) {
      throw new Error("Only verified persistent cleared earnings are payable.");
    }
    if (!earning.clearedAt) throw new Error("Cleared earnings require a cleared timestamp.");

    const earnedAt = earning.earnedAt ? new Date(earning.earnedAt) : new Date(earning.clearedAt);
    if (!Number.isFinite(earnedAt.getTime())) throw new Error("Earning timestamp is invalid.");

    if (!input.accountClosed && earnedAt.getTime() > cutoff.getTime()) continue;

    const amount = requireSafePesewas(earning.amountPesewas, "Cleared earning");
    const settled = requireSafePesewas(earning.settledPesewas ?? 0, "Settled earning amount");
    const adjustment = requireSafePesewas(earning.adjustmentPesewas ?? 0, "Earning adjustment");
    const held = requireSafePesewas(earning.heldPesewas ?? 0, "Earning hold");
    const deductions = requireSafeAdd(settled, requireSafeAdd(adjustment, held, "Per-earning deductions"), "Per-earning settlement deductions");
    const remaining = requireSafeSubtract(amount, deductions, "Outstanding earning");
    perEarningSettledPesewas = requireSafeAdd(
      perEarningSettledPesewas,
      settled,
      "Per-earning settled amount",
    );

    if (remaining > 0) {
      const clearedAt = new Date(earning.clearedAt);
      if (!Number.isFinite(clearedAt.getTime())) throw new Error("Cleared earning timestamp is invalid.");
      outstanding.push({ amount: remaining, clearedAt });
    }
  }

  outstanding.sort((left, right) => left.clearedAt.getTime() - right.clearedAt.getTime());

  const remainingPaidOut = Math.max(globalPaidOut - perEarningSettledPesewas, 0);
  const remainingGlobalAdjustments = globalAdjustments;
  const remainingGlobalHeld = globalHeld;

  function applyGlobalDeduction(deduction: number) {
    let remaining = deduction;
    for (const item of outstanding) {
      if (remaining === 0) break;
      const applied = Math.min(item.amount, remaining);
      item.amount -= applied;
      remaining -= applied;
    }
    return remaining;
  }

  if (applyGlobalDeduction(remainingPaidOut) !== 0) throw new Error("Available earnings cannot create a negative balance.");
  if (applyGlobalDeduction(remainingGlobalAdjustments) !== 0) throw new Error("Available earnings cannot create a negative balance.");
  if (applyGlobalDeduction(remainingGlobalHeld) !== 0) throw new Error("Available earnings cannot create a negative balance.");

  let available = 0;
  let oldestCleared: Date | null = null;
  for (const item of outstanding) {
    if (item.amount <= 0) continue;
    available = requireSafeAdd(available, item.amount, "Available cleared earnings");
    if (!oldestCleared || item.clearedAt < oldestCleared) oldestCleared = item.clearedAt;
  }

  if (input.accountClosed) {
    return {
      availablePesewas: available,
      eligiblePesewas: available,
      carriedForwardPesewas: 0,
      minimumThresholdPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
      accountClosed: true,
      reason: "ACCOUNT_CLOSED",
    };
  }

  if (available >= GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS && isWednesdayPayoutDay(input.now)) {
    return {
      availablePesewas: available,
      eligiblePesewas: available,
      carriedForwardPesewas: 0,
      minimumThresholdPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
      accountClosed: false,
      reason: "WEDNESDAY_THRESHOLD",
    };
  }

  if (
    oldestCleared
    && available > 0
    && input.now.getTime() - oldestCleared.getTime() >= SMALL_BALANCE_30_DAY_MS
  ) {
    if (isWednesdayPayoutDay(input.now)) {
      return {
        availablePesewas: available,
        eligiblePesewas: available,
        carriedForwardPesewas: 0,
        minimumThresholdPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
        accountClosed: false,
        reason: "SMALL_BALANCE_30_DAY",
      };
    }
  }

  if (!isWednesdayPayoutDay(input.now)) {
    return {
      availablePesewas: available,
      eligiblePesewas: 0,
      carriedForwardPesewas: available,
      minimumThresholdPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
      accountClosed: false,
      reason: "NOT_PAYOUT_DAY",
    };
  }

  return {
    availablePesewas: available,
    eligiblePesewas: 0,
    carriedForwardPesewas: available,
    minimumThresholdPesewas: GHANA_CEDI_MINIMUM_PAYOUT_PESEWAS,
    accountClosed: false,
    reason: "BELOW_THRESHOLD",
  };
}

export type FoodAllocationInput = {
  grossPesewas: number;
  restaurantPesewas: number;
  deliveryPartnerPesewas: number;
  rovaCommissionPesewas: number;
  rovaProcessingFeePesewas?: number;
};

export type FoodAllocation = {
  grossPesewas: number;
  restaurantPesewas: number;
  deliveryPartnerPesewas: number;
  rovaCommissionPesewas: number;
  rovaProcessingFeePesewas: number;
  currency: typeof GHANA_CURRENCY;
};

export function calculateFoodAllocation(input: FoodAllocationInput): FoodAllocation {
  const gross = requireSafePesewas(input.grossPesewas, "Gross food collection");
  const restaurant = requireSafePesewas(input.restaurantPesewas, "Restaurant allocation");
  const deliveryPartner = requireSafePesewas(input.deliveryPartnerPesewas, "Delivery partner allocation");
  const rovaCommission = requireSafePesewas(input.rovaCommissionPesewas, "ROVA commission allocation");
  const processingFee = requireSafePesewas(input.rovaProcessingFeePesewas ?? 0, "ROVA processing fee");
  if (processingFee > gross) throw new Error("ROVA processing fee cannot exceed the gross food collection.");
  const allocated = requireSafeAdd(
    restaurant,
    requireSafeAdd(deliveryPartner, rovaCommission, "Food party and commission allocation"),
    "Food total allocation",
  );
  if (allocated !== gross) {
    throw new Error(
      "Food partner and commission allocations must reconcile exactly with the gross collection before ROVA processing expenses.",
    );
  }
  return {
    grossPesewas: gross,
    restaurantPesewas: restaurant,
    deliveryPartnerPesewas: deliveryPartner,
    rovaCommissionPesewas: rovaCommission,
    rovaProcessingFeePesewas: processingFee,
    currency: GHANA_CURRENCY,
  };
}

export function calculateRefundAndDispute(input: {
  grossPesewas: number;
  refundPesewas: number;
  disputedHoldPesewas: number;
}) {
  const gross = requireSafePesewas(input.grossPesewas, "Gross amount");
  const refund = requireSafePesewas(input.refundPesewas, "Refund amount");
  const disputed = requireSafePesewas(input.disputedHoldPesewas, "Disputed hold");

  if (refund > gross) throw new Error("Refund cannot exceed gross transaction amount.");
  if (disputed > gross) throw new Error("Dispute hold cannot exceed gross transaction amount.");

  const refundedNet = requireSafeSubtract(gross, refund, "Refunded transaction");
  const postHoldAvailable = requireSafeSubtract(refundedNet, disputed, "Disputed transaction balance");

  return {
    grossPesewas: gross,
    refundPesewas: refund,
    disputedHoldPesewas: disputed,
    refundedNetPesewas: refundedNet,
    postHoldAvailablePesewas: postHoldAvailable,
  };
}
