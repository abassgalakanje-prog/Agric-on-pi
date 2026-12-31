import { LogisticsMode, MilestonePlan, WholesaleOrder } from '../types';

export function roundPi(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export const MILESTONE_PLAN_OPTIONS: ReadonlyArray<{
  id: MilestonePlan;
  label: string;
  dispatchPct: 0 | 30 | 50;
}> = [
  { id: 'full_on_delivery', label: '100% on Delivery (Standard Escrow)', dispatchPct: 0 },
  { id: 'split_30_70', label: '30% Dispatch / 70% Delivery', dispatchPct: 30 },
  { id: 'split_50_50', label: '50% Dispatch / 50% Delivery', dispatchPct: 50 },
];

export function getMilestoneDispatchPct(
  plan?: MilestonePlan | string,
  logisticsMode?: LogisticsMode
): 0 | 30 | 50 {
  if (logisticsMode === 'farm_pickup') return 0;
  if (plan === 'split_30_70') return 30;
  if (plan === 'split_50_50') return 50;
  return 0;
}

export function getDispatchPctForPlan(
  plan?: MilestonePlan | string,
  logisticsMode?: LogisticsMode
): 0 | 30 | 50 {
  return getMilestoneDispatchPct(plan, logisticsMode);
}

export function normalizeMilestonePlan(
  plan?: MilestonePlan | string,
  logisticsMode?: LogisticsMode
): MilestonePlan {
  if (logisticsMode === 'farm_pickup') return 'full_on_delivery';
  if (plan === 'split_30_70' || plan === 'split_50_50') return plan;
  return 'full_on_delivery';
}

export function formatMilestonePlanLabel(
  plan?: MilestonePlan | string,
  logisticsMode?: LogisticsMode
): string {
  const normalized = normalizeMilestonePlan(plan, logisticsMode);
  if (normalized === 'split_30_70') return '30% Dispatch / 70% Delivery';
  if (normalized === 'split_50_50') return '50% Dispatch / 50% Delivery';
  return '100% on Delivery';
}

export function getOrderDeliveryFeePi(order: Pick<WholesaleOrder, 'deliveryFeePi' | 'logisticsMode'>): number {
  if (order.logisticsMode === 'farm_pickup') return 0;
  if (typeof order.deliveryFeePi === 'number' && Number.isFinite(order.deliveryFeePi) && order.deliveryFeePi > 0) {
    return roundPi(order.deliveryFeePi);
  }
  return 0;
}

export function getOrderCommoditySubtotalPi(
  order: Pick<WholesaleOrder, 'commoditySubtotalPi' | 'deliveryFeePi' | 'logisticsMode' | 'totalPi' | 'quantityKg' | 'unitPricePi'>
): number {
  if (
    typeof order.commoditySubtotalPi === 'number' &&
    Number.isFinite(order.commoditySubtotalPi) &&
    order.commoditySubtotalPi > 0
  ) {
    return roundPi(order.commoditySubtotalPi);
  }
  const deliveryFee = getOrderDeliveryFeePi(order);
  const derivedFromTotal = roundPi(Math.max(0, (order.totalPi || 0) - deliveryFee));
  if (derivedFromTotal > 0) return derivedFromTotal;
  return roundPi((order.quantityKg || 0) * (order.unitPricePi || 0));
}

export interface OrderEscrowBreakdown {
  commoditySubtotalPi: number;
  deliveryFeePi: number;
  totalPi: number;
  milestonePlan: MilestonePlan;
  dispatchReleasePct: 0 | 30 | 50;
  dispatchTargetPi: number;
  dispatchReleasedPi: number;
  finalProducerPaidPi: number;
  producerTotalPaidPi: number;
  distributorPaidPi: number;
  buyerRefundedPi: number;
  totalSettledPi: number;
  remainingEscrowPi: number;
  remainingProducerCommodityPi: number;
  remainingDistributorFeePi: number;
}

export function computeOrderEscrowBreakdown(order: WholesaleOrder): OrderEscrowBreakdown {
  const deliveryFeePi = getOrderDeliveryFeePi(order);
  const commoditySubtotalPi = getOrderCommoditySubtotalPi(order);
  const totalPi = roundPi(order.totalPi || commoditySubtotalPi + deliveryFeePi);
  const milestonePlan = normalizeMilestonePlan(order.milestonePlan, order.logisticsMode);
  const dispatchReleasePct =
    typeof order.dispatchReleasePct === 'number' &&
    (order.dispatchReleasePct === 0 || order.dispatchReleasePct === 30 || order.dispatchReleasePct === 50)
      ? order.logisticsMode === 'farm_pickup'
        ? 0
        : order.dispatchReleasePct
      : getMilestoneDispatchPct(milestonePlan, order.logisticsMode);

  const dispatchTargetPi =
    dispatchReleasePct > 0 ? roundPi((commoditySubtotalPi * dispatchReleasePct) / 100) : 0;

  const dispatchReleasedPi =
    order.dispatchPayoutStatus === 'completed' &&
    typeof order.dispatchPayoutAmountPi === 'number' &&
    order.dispatchPayoutAmountPi > 0
      ? roundPi(order.dispatchPayoutAmountPi)
      : 0;

  const finalProducerPaidPi =
    order.piPayoutStatus === 'completed' &&
    order.piPayoutDirection === 'producer_release' &&
    typeof order.piPayoutAmountPi === 'number' &&
    order.piPayoutAmountPi > 0
      ? roundPi(order.piPayoutAmountPi)
      : 0;

  const distributorPaidPi =
    order.distributorPayoutStatus === 'completed' &&
    typeof order.distributorPayoutAmountPi === 'number' &&
    order.distributorPayoutAmountPi > 0
      ? roundPi(order.distributorPayoutAmountPi)
      : 0;

  const fullRefundPi =
    order.piPayoutStatus === 'completed' &&
    order.piPayoutDirection === 'buyer_refund' &&
    typeof order.piPayoutAmountPi === 'number' &&
    order.piPayoutAmountPi > 0
      ? roundPi(order.piPayoutAmountPi)
      : 0;

  const partialRefundPi =
    typeof order.partialRefundAmountPi === 'number' &&
    order.partialRefundAmountPi > 0 &&
    Boolean(order.partialRefundPaymentId || order.partialRefundTxId)
      ? roundPi(order.partialRefundAmountPi)
      : 0;

  const buyerRefundedPi = roundPi(fullRefundPi + partialRefundPi);
  const producerTotalPaidPi = roundPi(dispatchReleasedPi + finalProducerPaidPi);
  const totalSettledPi = roundPi(producerTotalPaidPi + distributorPaidPi + buyerRefundedPi);
  const remainingEscrowPi = Math.max(0, roundPi(totalPi - totalSettledPi));
  const remainingProducerCommodityPi = Math.max(
    0,
    roundPi(commoditySubtotalPi - producerTotalPaidPi)
  );
  const remainingDistributorFeePi = Math.max(0, roundPi(deliveryFeePi - distributorPaidPi));

  return {
    commoditySubtotalPi,
    deliveryFeePi,
    totalPi,
    milestonePlan,
    dispatchReleasePct,
    dispatchTargetPi,
    dispatchReleasedPi,
    finalProducerPaidPi,
    producerTotalPaidPi,
    distributorPaidPi,
    buyerRefundedPi,
    totalSettledPi,
    remainingEscrowPi,
    remainingProducerCommodityPi,
    remainingDistributorFeePi,
  };
}

export function isTerminalOrderStatus(status: string): boolean {
  return (
    status === 'delivered' ||
    status === 'refunded' ||
    status === 'partially_refunded' ||
    status === 'cancelled'
  );
}
