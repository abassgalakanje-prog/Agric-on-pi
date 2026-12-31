import React, { useEffect, useState } from 'react';
import { Star, Truck, X } from 'lucide-react';
import { BLUEPRINT_LIMITS, WholesaleOrder } from '../types';

interface DistributorReviewModalProps {
  order: WholesaleOrder | null;
  onClose: () => void;
  onSubmitReview: (params: {
    order: WholesaleOrder;
    rating: number;
    comment: string;
  }) => Promise<void>;
}

const RATING_LABELS: Record<number, string> = {
  1: '1 / 5 · Poor handling or major delay',
  2: '2 / 5 · Below expectations',
  3: '3 / 5 · Acceptable delivery',
  4: '4 / 5 · Reliable & careful transport',
  5: '5 / 5 · Excellent on-time cold/dry haulage',
};

export const DistributorReviewModal: React.FC<DistributorReviewModalProps> = ({
  order,
  onClose,
  onSubmitReview,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoveredRating, setHoveredRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setRating(5);
    setHoveredRating(null);
    setComment('');
    setErrorMsg(null);
    setSubmitting(false);
  }, [order?.id]);

  if (!order) return null;

  const activeStar = hoveredRating ?? rating;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanComment = comment.trim();
    if (cleanComment.length < 3) {
      setErrorMsg('Please share at least 3 characters of delivery feedback.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onSubmitReview({
        order,
        rating: Math.min(5, Math.max(1, Math.round(rating))),
        comment: cleanComment.slice(0, BLUEPRINT_LIMITS.REVIEW_COMMENT_MAX),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit distributor review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distributor-review-modal-title"
    >
      <div className="bg-white w-full max-w-lg rounded-xl border border-[#E2E5DF] shadow-xl overflow-hidden flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#4A5A52]">
              <Truck className="w-3.5 h-3.5 text-[#1B4332]" />
              <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                {order.orderNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>Confirmed Delivery Feedback</span>
            </div>
            <h2
              id="distributor-review-modal-title"
              className="text-lg font-bold text-[#18221D] mt-0.5"
            >
              Rate Local Distributor
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close review form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-1 text-xs">
            <div className="font-semibold text-sm text-[#18221D]">{order.distributorName}</div>
            <div className="text-[#4A5A52]">
              Delivered {order.quantityKg.toLocaleString()} kg {order.cropName} to{' '}
              {order.deliveryRegion}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#18221D]">
              Delivery Star Rating
            </label>
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = star <= activeStar;
                return (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star === 1 ? '' : 's'}`}
                    onMouseEnter={() => setHoveredRating(star)}
                    onMouseLeave={() => setHoveredRating(null)}
                    onClick={() => setRating(star)}
                    className={`w-11 h-11 rounded-lg border flex items-center justify-center transition-colors ${
                      filled
                        ? 'bg-[#FFFBEB] border-[#B45309]/50 text-[#B45309]'
                        : 'bg-white border-[#D4D8D0] text-[#9CA3AF] hover:border-[#B45309]/40'
                    }`}
                  >
                    <Star
                      className={`w-5 h-5 ${filled ? 'fill-[#B45309] text-[#B45309]' : ''}`}
                    />
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-medium text-[#B45309]">{RATING_LABELS[activeStar]}</div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="distributor-review-comment" className="font-semibold text-[#18221D]">
                Delivery &amp; Produce Handling Review
              </label>
              <span className="font-mono text-[#6B7280] tabular-nums">
                {comment.length}/{BLUEPRINT_LIMITS.REVIEW_COMMENT_MAX}
              </span>
            </div>
            <textarea
              id="distributor-review-comment"
              rows={3}
              required
              minLength={3}
              maxLength={BLUEPRINT_LIMITS.REVIEW_COMMENT_MAX}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How was the pickup timing, locator coordination, and cold/dry cargo condition on arrival?"
              className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          {errorMsg && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E2E5DF]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#4A5A52] hover:text-[#18221D]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Submitting Review...' : 'Submit Distributor Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
