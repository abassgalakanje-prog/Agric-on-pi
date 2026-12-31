import { DistributorReview, Producer, WholesaleOrder } from '../types';

export interface DistributorRatingSummary {
  averageRating: number | null;
  reviewCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: DistributorReview[];
}

export function buildReviewIdForOrder(orderId: string): string {
  return `review-${orderId}`;
}

export function findPartnerForOrderDistributor(
  order: WholesaleOrder,
  partners: Producer[]
): Producer | null {
  if (order.logisticsMode !== 'local_distributor' || !order.distributorName?.trim()) {
    return null;
  }
  const target = order.distributorName.trim().toLowerCase();
  return (
    partners.find(
      (p) =>
        p.partnerType === 'distributor' &&
        p.businessName.trim().toLowerCase() === target
    ) ||
    partners.find((p) => p.businessName.trim().toLowerCase() === target) ||
    null
  );
}

export function resolveDistributorIdForOrder(
  order: WholesaleOrder,
  partners: Producer[]
): string {
  const matched = findPartnerForOrderDistributor(order, partners);
  if (matched) return matched.id;
  const slug = order.distributorName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug ? `dist-${slug}` : `dist-${order.id.slice(0, 32)}`;
}

export function getDistributorReviewsForPartner(
  partner: Producer,
  reviews: DistributorReview[]
): DistributorReview[] {
  const partnerName = partner.businessName.trim().toLowerCase();
  return reviews
    .filter(
      (r) =>
        r.distributorId === partner.id ||
        r.distributorName.trim().toLowerCase() === partnerName
    )
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export function summarizeDistributorRatings(
  reviews: DistributorReview[]
): DistributorRatingSummary {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (reviews.length === 0) {
    return {
      averageRating: null,
      reviewCount: 0,
      distribution,
      reviews: [],
    };
  }

  let total = 0;
  for (const rev of reviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(rev.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
    total += clamped;
  }

  return {
    averageRating: Number((total / reviews.length).toFixed(1)),
    reviewCount: reviews.length,
    distribution,
    reviews: [...reviews].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
  };
}
