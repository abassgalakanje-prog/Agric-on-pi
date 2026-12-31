import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flag, ShieldAlert, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  MODERATION_REPORT_REASONS,
  ModerationReportReason,
  ModerationTargetType,
} from '../types';

export interface ReportTargetSpec {
  type: ModerationTargetType;
  id: string;
  label: string;
}

interface ReportTargetModalProps {
  target: ReportTargetSpec | null;
  isSignedIn: boolean;
  onClose: () => void;
  onRequireSignIn: () => void;
  onSubmitReport: (payload: {
    targetType: ModerationTargetType;
    targetId: string;
    targetLabel: string;
    reason: ModerationReportReason;
    details: string;
  }) => Promise<void>;
}

export const ReportTargetModal: React.FC<ReportTargetModalProps> = ({
  target,
  isSignedIn,
  onClose,
  onRequireSignIn,
  onSubmitReport,
}) => {
  const [reason, setReason] = useState<ModerationReportReason>('misleading_grade');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (target) {
      setReason('misleading_grade');
      setDetails('');
      setErrorMsg(null);
      setSubmitted(false);
      setBusy(false);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSignedIn) {
      onClose();
      onRequireSignIn();
      return;
    }

    const trimmedDetails = details.trim().slice(0, BLUEPRINT_LIMITS.REPORT_DETAILS_MAX);
    if (trimmedDetails.length < 10) {
      setErrorMsg('Please describe the safety or compliance issue (at least 10 characters).');
      return;
    }

    setBusy(true);
    try {
      await onSubmitReport({
        targetType: target.type,
        targetId: target.id,
        targetLabel: target.label.slice(0, BLUEPRINT_LIMITS.TARGET_LABEL_MAX),
        reason,
        details: trimmedDetails,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit safety report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18221D]/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-target-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF] bg-[#F8F8F6]">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#B91C1C]" />
            <h2 id="report-target-title" className="text-base font-bold text-[#18221D]">
              Report {target.type === 'listing' ? 'Harvest Listing' : 'Directory Partner'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-sm text-[#166534]">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Safety report received by Agric on Pi Compliance</p>
                <p className="text-xs text-[#3F4E46]">
                  Moderators review flagged listings and partner accounts before pausing non-compliant supply or revoking
                  KYC badges.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="p-3 rounded-xl bg-[#F8F8F6] border border-[#E2E5DF] text-xs">
              <span className="text-[#4A5A52] block">Flagged Subject</span>
              <span className="font-semibold text-[#18221D]">{target.label}</span>
            </div>

            {!isSignedIn && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Sign in with Pi or Google to attach your verified reporter ID to this submission.</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="report-reason-select" className="block text-xs font-medium text-[#3F4E46]">
                Compliance Concern
              </label>
              <select
                id="report-reason-select"
                value={reason}
                onChange={(e) => setReason(e.target.value as ModerationReportReason)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              >
                {MODERATION_REPORT_REASONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#4A5A52]">
                {MODERATION_REPORT_REASONS.find((r) => r.id === reason)?.description}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-details-input" className="block text-xs font-medium text-[#3F4E46]">
                Specific Evidence or Context ({details.length}/{BLUEPRINT_LIMITS.REPORT_DETAILS_MAX})
              </label>
              <textarea
                id="report-details-input"
                rows={4}
                maxLength={BLUEPRINT_LIMITS.REPORT_DETAILS_MAX}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe what happened (e.g., seller requested off-platform wallet payment, moisture cert date mismatch, wrong pickup location)..."
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E5DF]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#4A5A52] hover:text-[#18221D] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] disabled:opacity-50"
              >
                {!isSignedIn ? 'Sign In to Report' : busy ? 'Submitting...' : 'Submit Safety Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
