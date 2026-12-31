import { SlaOutcome, WholesaleOrder } from '../types';

export const DEFAULT_FUNDING_SLA_HOURS = 24;
export const DEFAULT_DISPATCH_SLA_HOURS = 72;
export const FARM_PICKUP_PICKUP_GRACE_HOURS = 48;
export const URGENT_SLA_THRESHOLD_MS = 6 * 3600 * 1000;

export type EscrowSlaStage =
  | 'funding_window'
  | 'dispatch_window'
  | 'inspection_window'
  | 'dispute_paused'
  | 'closed';

export type EscrowSlaAction =
  | 'auto_cancel_unpaid'
  | 'sla_refund_buyer'
  | 'sla_release_producer'
  | null;

export interface EscrowSlaState {
  stage: EscrowSlaStage;
  label: string;
  ruleSummary: string;
  startMs: number | null;
  deadlineMs: number | null;
  totalDurationMs: number | null;
  remainingMs: number | null;
  progressPct: number;
  isBreached: boolean;
  isUrgent: boolean;
  countdownText: string;
  enforcementAction: EscrowSlaAction;
  enforcementHint: string;
}

export function toEpochMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  if (value && typeof value === 'object') {
    const obj = value as {
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      return obj.seconds * 1000;
    }
    if (typeof obj._seconds === 'number' && Number.isFinite(obj._seconds) && obj._seconds > 0) {
      return obj._seconds * 1000;
    }
  }
  return null;
}

export function formatSlaDuration(ms: number): string {
  const absSec = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const days = Math.floor(absSec / 86400);
  const hours = Math.floor((absSec % 86400) / 3600);
  const minutes = Math.floor((absSec % 3600) / 60);
  const seconds = absSec % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, '0')}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds.toString().padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function formatSlaOutcomeLabel(outcome?: SlaOutcome): string {
  switch (outcome) {
    case 'auto_cancelled_unpaid':
      return 'Auto-Cancelled (24h Funding SLA Expired)';
    case 'auto_refunded_dispatch_overdue':
      return 'Auto-Refunded via Pi A2U (Dispatch SLA Breached)';
    case 'auto_released_inspection_expired':
      return 'Auto-Released via Pi A2U (Inspection SLA Completed)';
    default:
      return 'Closed';
  }
}

export function computeEscrowSlaState(
  order: WholesaleOrder,
  nowMs: number = Date.now()
): EscrowSlaState {
  if (
    order.status === 'delivered' ||
    order.status === 'refunded' ||
    order.status === 'partially_refunded' ||
    order.status === 'cancelled'
  ) {
    return {
      stage: 'closed',
      label: order.slaOutcome ? formatSlaOutcomeLabel(order.slaOutcome) : 'Escrow Settled',
      ruleSummary: order.slaOutcome
        ? formatSlaOutcomeLabel(order.slaOutcome)
        : 'Contract reached terminal settlement status.',
      startMs: null,
      deadlineMs: null,
      totalDurationMs: null,
      remainingMs: null,
      progressPct: 100,
      isBreached: false,
      isUrgent: false,
      countdownText: order.slaOutcome ? 'SLA Enforced' : 'Closed',
      enforcementAction: null,
      enforcementHint: '',
    };
  }

  if (order.status === 'disputed') {
    return {
      stage: 'dispute_paused',
      label: 'SLA Timers Paused (Dispute Hold)',
      ruleSummary:
        'Automatic dispatch refunds and inspection auto-releases are frozen while dispute review or arbitration is open.',
      startMs: null,
      deadlineMs: null,
      totalDurationMs: null,
      remainingMs: null,
      progressPct: 50,
      isBreached: false,
      isUrgent: false,
      countdownText: 'Paused · Dispute Open',
      enforcementAction: null,
      enforcementHint:
        'Resolve mutually or escalate to Compliance Arbitration to unfreeze escrow.',
    };
  }

  if (order.status === 'pending_pi_payment') {
    const hours =
      typeof order.fundingSlaHours === 'number' && order.fundingSlaHours > 0
        ? order.fundingSlaHours
        : DEFAULT_FUNDING_SLA_HOURS;
    const totalDurationMs = hours * 3600 * 1000;
    const startMs = order.createdAtMs ?? toEpochMs(order.createdAt);
    const deadlineMs =
      order.fundingDeadlineAtMs ?? (startMs ? startMs + totalDurationMs : null);

    if (!deadlineMs) {
      return {
        stage: 'funding_window',
        label: `Pi Payment SLA (${hours}h)`,
        ruleSummary: `Buyer must fund Pi escrow within ${hours} hours or reserved farm stock auto-releases.`,
        startMs,
        deadlineMs: null,
        totalDurationMs,
        remainingMs: totalDurationMs,
        progressPct: 0,
        isBreached: false,
        isUrgent: false,
        countdownText: `${hours}h payment window`,
        enforcementAction: null,
        enforcementHint: 'Complete Pi checkout before the payment timer expires.',
      };
    }

    const remainingMs = deadlineMs - nowMs;
    const elapsedMs = Math.max(0, totalDurationMs - remainingMs);
    const progressPct = Math.min(100, Math.max(0, Math.round((elapsedMs / totalDurationMs) * 100)));
    const isBreached = remainingMs <= 0;
    const isUrgent = !isBreached && remainingMs <= URGENT_SLA_THRESHOLD_MS;

    return {
      stage: 'funding_window',
      label: `Pi Payment SLA (${hours}h)`,
      ruleSummary: `Unpaid staged contracts auto-cancel after ${hours}h so locked farm tonnage returns to the marketplace.`,
      startMs: startMs ?? deadlineMs - totalDurationMs,
      deadlineMs,
      totalDurationMs,
      remainingMs,
      progressPct,
      isBreached,
      isUrgent,
      countdownText: isBreached
        ? `Expired ${formatSlaDuration(remainingMs)} ago`
        : `${formatSlaDuration(remainingMs)} left to pay`,
      enforcementAction: isBreached ? 'auto_cancel_unpaid' : null,
      enforcementHint: isBreached
        ? 'Funding window expired — cancel contract now to restore reserved harvest inventory.'
        : 'Fund Pi escrow before the deadline to prevent automatic cancellation.',
    };
  }

  if (order.status === 'escrow_funded' && order.logisticsMode === 'local_distributor') {
    const hours =
      typeof order.dispatchSlaHours === 'number' && order.dispatchSlaHours > 0
        ? order.dispatchSlaHours
        : DEFAULT_DISPATCH_SLA_HOURS;
    const totalDurationMs = hours * 3600 * 1000;
    const startMs = order.escrowFundedAtMs ?? toEpochMs(order.escrowFundedAt);
    const deadlineMs =
      order.dispatchDeadlineAtMs ?? (startMs ? startMs + totalDurationMs : null);

    if (!deadlineMs) {
      return {
        stage: 'dispatch_window',
        label: `Dispatch SLA (${hours}h)`,
        ruleSummary: `Producer must dispatch goods within ${hours}h of escrow funding or buyer becomes eligible for automatic Pi A2U refund.`,
        startMs,
        deadlineMs: null,
        totalDurationMs,
        remainingMs: totalDurationMs,
        progressPct: 0,
        isBreached: false,
        isUrgent: false,
        countdownText: `${hours}h dispatch window`,
        enforcementAction: null,
        enforcementHint: 'Awaiting farm dispatch confirmation.',
      };
    }

    const remainingMs = deadlineMs - nowMs;
    const elapsedMs = Math.max(0, totalDurationMs - remainingMs);
    const progressPct = Math.min(100, Math.max(0, Math.round((elapsedMs / totalDurationMs) * 100)));
    const isBreached = remainingMs <= 0;
    const isUrgent = !isBreached && remainingMs <= URGENT_SLA_THRESHOLD_MS;

    return {
      stage: 'dispatch_window',
      label: `Producer Dispatch SLA (${hours}h)`,
      ruleSummary: `Producer must confirm dispatch within ${hours}h of escrow lock; overdue contracts unlock buyer Pi A2U refund.`,
      startMs: startMs ?? deadlineMs - totalDurationMs,
      deadlineMs,
      totalDurationMs,
      remainingMs,
      progressPct,
      isBreached,
      isUrgent,
      countdownText: isBreached
        ? `Overdue ${formatSlaDuration(remainingMs)}`
        : `${formatSlaDuration(remainingMs)} to dispatch`,
      enforcementAction: isBreached ? 'sla_refund_buyer' : null,
      enforcementHint: isBreached
        ? 'Producer missed dispatch deadline — buyer can enforce an automatic Pi A2U refund.'
        : 'Farmer must mark goods In Transit before the dispatch timer runs out.',
    };
  }

  // Inspection & Auto-Release window (in_transit OR farm_pickup escrow_funded)
  const inspectHours =
    typeof order.escrowInspectionHours === 'number' && order.escrowInspectionHours > 0
      ? order.escrowInspectionHours
      : 48;
  const effectiveHours =
    order.status === 'escrow_funded' && order.logisticsMode === 'farm_pickup'
      ? inspectHours + FARM_PICKUP_PICKUP_GRACE_HOURS
      : inspectHours;
  const totalDurationMs = effectiveHours * 3600 * 1000;
  const startMs =
    order.status === 'in_transit'
      ? order.dispatchedAtMs ?? toEpochMs(order.dispatchedAt)
      : order.escrowFundedAtMs ?? toEpochMs(order.escrowFundedAt);
  const deadlineMs =
    order.inspectionDeadlineAtMs ?? (startMs ? startMs + totalDurationMs : null);

  if (!deadlineMs) {
    return {
      stage: 'inspection_window',
      label: `Inspection SLA (${effectiveHours}h)`,
      ruleSummary: `Buyer has ${effectiveHours}h to inspect cargo or open a dispute before Pi A2U auto-releases to the producer.`,
      startMs,
      deadlineMs: null,
      totalDurationMs,
      remainingMs: totalDurationMs,
      progressPct: 0,
      isBreached: false,
      isUrgent: false,
      countdownText: `${effectiveHours}h inspection window`,
      enforcementAction: null,
      enforcementHint: 'Confirm delivery once cargo arrives or open a dispute hold.',
    };
  }

  const remainingMs = deadlineMs - nowMs;
  const elapsedMs = Math.max(0, totalDurationMs - remainingMs);
  const progressPct = Math.min(100, Math.max(0, Math.round((elapsedMs / totalDurationMs) * 100)));
  const isBreached = remainingMs <= 0;
  const isUrgent = !isBreached && remainingMs <= URGENT_SLA_THRESHOLD_MS;

  return {
    stage: 'inspection_window',
    label:
      order.status === 'escrow_funded' && order.logisticsMode === 'farm_pickup'
        ? `Pickup & Inspection SLA (${effectiveHours}h)`
        : `Inspection Auto-Release (${effectiveHours}h)`,
    ruleSummary: `If no dispute is filed within ${effectiveHours}h after ${
      order.status === 'in_transit' ? 'dispatch' : 'farm-pickup funding'
    }, escrow becomes eligible for automatic Pi A2U release to ${order.farmName}.`,
    startMs: startMs ?? deadlineMs - totalDurationMs,
    deadlineMs,
    totalDurationMs,
    remainingMs,
    progressPct,
    isBreached,
    isUrgent,
    countdownText: isBreached
      ? `Expired ${formatSlaDuration(remainingMs)} ago`
      : `${formatSlaDuration(remainingMs)} inspection left`,
    enforcementAction: isBreached ? 'sla_release_producer' : null,
    enforcementHint: isBreached
      ? 'Inspection window elapsed with no dispute — ready for automatic Pi A2U release to producer.'
      : 'Buyer may confirm delivery early or freeze escrow with a dispute before timer ends.',
  };
}
