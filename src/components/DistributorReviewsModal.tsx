import React from 'react';
import { MapPin, Star, Truck, X } from 'lucide-react';
import { summarizeDistributorRatings } from '../lib/reviews';
import { DistributorReview, Producer } from '../types';

interface DistributorReviewsModalProps {
  partner: Producer | null;
  reviews: DistributorReview[];
  onClose: () => void;
}

function formatReviewDate(ms?: number, fallbackCreatedAt?: unknown): string {
  let timestampMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (!timestampMs && fallbackCreatedAt && typeof fallbackCreatedAt === 'object') {
    const maybeTs = fallbackCreatedAt as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      timestampMs = maybeTs.toMillis();
    } else if (typeof maybeTs.seconds === 'number') {
      timestampMs = maybeTs.seconds * 1000;
    }
  }
  if (!timestampMs) return 'Confirmed delivery';
  try {
    return new Date(timestampMs).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Confirmed delivery';
  }
}

export const DistributorReviewsModal: React.FC<DistributorReviewsModalProps> = ({
  partner,
  reviews,
  onClose,
}) => {
  if (!partner) return null;

  const summary = summarizeDistributorRatings(reviews);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distributor-reviews-title"
    >
      <div className="bg-white w-full max-w-xl rounded-xl border border-[#E2E5DF] shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#4A5A52]">
              <Truck className="w-3.5 h-3.5 text-[#1B4332]" />
              <span>Local Distributor Profile &amp; Farmer Feedback</span>
            </div>
            <h2
              id="distributor-reviews-title"
              className="text-lg font-bold text-[#18221D] mt-0.5"
            >
              {partner.businessName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close distributor reviews"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Distributor Metadata */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A5A52]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#1B4332]" />
              <span>{partner.region}</span>
            </span>
            {partner.ghanaPostGps && (
              <span className="font-mono text-[#18221D] tabular-nums">
                {partner.ghanaPostGps}
              </span>
            )}
            <span className="font-mono tabular-nums">
              {partner.capacityTonsPerMonth} tons/mo · {partner.deliveryRadiusKm} km radius
            </span>
            <span>{partner.coldChainAvailable ? 'Cold-chain equipped' : 'Dry-bulk fleet'}</span>
          </div>

          {/* Aggregate Rating Summary & Star Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl items-center">
            <div className="sm:col-span-5 text-center sm:text-left sm:border-r sm:border-[#E2E5DF] sm:pr-4">
              <div className="font-mono text-3xl font-bold text-[#18221D] tabular-nums">
                {summary.averageRating !== null ? summary.averageRating.toFixed(1) : '—'}
                <span className="text-base font-normal text-[#6B7280]"> / 5</span>
              </div>
              <div className="flex items-center justify-center sm:justify-start gap-1 mt-1.5">
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled =
                    summary.averageRating !== null && star <= Math.round(summary.averageRating);
                  return (
                    <Star
                      key={star}
                      className={`w-4 h-4 ${
                        filled ? 'fill-[#B45309] text-[#B45309]' : 'text-[#D4D8D0]'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="text-xs text-[#4A5A52] mt-1.5 tabular-nums">
                {summary.reviewCount === 0
                  ? 'No farmer reviews yet'
                  : `Based on ${summary.reviewCount} confirmed ${
                      summary.reviewCount === 1 ? 'delivery' : 'deliveries'
                    }`}
              </div>
            </div>

            <div className="sm:col-span-7 space-y-1.5">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count = summary.distribution[star];
                const pct =
                  summary.reviewCount > 0 ? Math.round((count / summary.reviewCount) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2 text-xs">
                    <span className="font-mono w-7 text-[#4A5A52] tabular-nums">{star} ★</span>
                    <div className="flex-1 h-2 bg-[#E2E5DF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#B45309] rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono w-7 text-right text-[#4A5A52] tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Individual Reviews */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#18221D]">
              Verified Farmer Delivery Reviews
            </h3>
            {summary.reviews.length === 0 ? (
              <div className="p-6 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl text-center text-xs text-[#4A5A52]">
                Ratings appear here after a farmer leaves feedback on a confirmed delivery handled by{' '}
                {partner.businessName}.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E5DF] border border-[#E2E5DF] rounded-xl bg-white">
                {summary.reviews.map((rev) => (
                  <div key={rev.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star <= rev.rating
                                  ? 'fill-[#B45309] text-[#B45309]'
                                  : 'text-[#D4D8D0]'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="font-semibold text-[#18221D]">{rev.farmerName}</span>
                      </div>
                      <div className="text-[#6B7280] font-mono text-[11px] tabular-nums">
                        {rev.orderNumber} · {formatReviewDate(rev.createdAtMs, rev.createdAt)}
                      </div>
                    </div>
                    <p className="text-sm text-[#3F4E46] leading-relaxed">{rev.comment}</p>
                    <div className="text-[11px] text-[#6B7280]">
                      Route region: {rev.deliveryRegion}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
