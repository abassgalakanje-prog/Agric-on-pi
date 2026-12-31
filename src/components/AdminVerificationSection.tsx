import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  Globe,
  HelpCircle,
  KeyRound,
  Lock,
  RefreshCw,
  Scale,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { computeOrderEscrowBreakdown, roundPi } from '../lib/escrowSplits';
import {
  fetchProtectedUploadBlobUrl,
  formatFileSize,
  isSafeUploadUrl,
} from '../lib/mediaUpload';
import {
  AdminPiReadiness,
  AdminPiReadinessTestResult,
  BLUEPRINT_LIMITS,
  MediaAttachment,
  MODERATION_REPORT_REASONS,
  ModerationReport,
  ModerationReportAction,
  ModerationReportStatus,
  PartnerVerificationStatus,
  Producer,
  SUPPORT_TICKET_CATEGORIES,
  SupportTicket,
  SupportTicketStatus,
  WholesaleOrder,
} from '../types';

export interface AdminQueuePartner extends Producer {
  ledgerSource: 'cloud' | 'pi_server';
}

export interface AdminQueueDispute extends WholesaleOrder {
  ledgerSource: 'cloud' | 'pi_server';
}

export interface AdminQueueReport extends ModerationReport {
  ledgerSource: 'cloud' | 'pi_server';
}

interface AdminVerificationSectionProps {
  isAdmin: boolean;
  partners: AdminQueuePartner[];
  disputedOrders: AdminQueueDispute[];
  reports?: AdminQueueReport[];
  supportTickets?: SupportTicket[];
  loading: boolean;
  piA2uWalletConfigured: boolean;
  piReadiness?: AdminPiReadiness | null;
  onPiReadinessUpdated?: (readiness: AdminPiReadiness) => void;
  getAuthTokens?: () => Promise<{ authToken: string; piToken?: string } | null>;
  onRefreshQueue: () => Promise<void>;
  onVerifyPartnerKyc: (
    partner: AdminQueuePartner,
    nextStatus: PartnerVerificationStatus,
    notes?: string
  ) => Promise<void>;
  onArbitrateDispute: (
    order: AdminQueueDispute,
    decision: 'producer_release' | 'buyer_refund' | 'partial_split',
    notes: string,
    partialSplit?: {
      refundBuyerPi: number;
      releaseProducerPi: number;
      releaseDistributorPi: number;
    }
  ) => Promise<void>;
  onResolveReport?: (
    report: AdminQueueReport,
    status: ModerationReportStatus,
    actionTaken: ModerationReportAction,
    reviewNotes: string
  ) => Promise<void>;
  onResolveSupportTicket?: (
    ticket: SupportTicket,
    status: SupportTicketStatus,
    adminNotes: string
  ) => Promise<void>;
  onInspectOrder: (order: WholesaleOrder) => void;
  onAdminSignIn?: () => Promise<void>;
  isSignedIn?: boolean;
  currentUserEmail?: string | null;
  onBackToMarket: () => void;
}

const PARTNER_TYPE_LABEL: Record<Producer['partnerType'], string> = {
  farmer: 'Farmer / Producer',
  distributor: 'Local Distributor',
  buyer: 'Wholesale Buyer / Trader',
};

const ProtectedKycDocTile: React.FC<{
  docItem: MediaAttachment;
  getAuthTokens?: () => Promise<{ authToken: string; piToken?: string } | null>;
}> = ({ docItem, getAuthTokens }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [errorLoading, setErrorLoading] = useState(false);

  useEffect(() => {
    if (!getAuthTokens || !isSafeUploadUrl(docItem.url)) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setErrorLoading(false);

    void fetchProtectedUploadBlobUrl(docItem.url, getAuthTokens)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (active) setErrorLoading(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [docItem.url, getAuthTokens]);

  const resolvedHref = getAuthTokens ? blobUrl || '#' : docItem.url;

  if (docItem.mimeType === 'application/pdf') {
    return (
      <a
        href={resolvedHref}
        download={getAuthTokens ? docItem.name : undefined}
        target={getAuthTokens ? undefined : '_blank'}
        rel="noopener noreferrer"
        className="flex flex-col items-center justify-center p-3 h-24 bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg text-center hover:border-[#1B4332]"
      >
        <FileText className="w-5 h-5 text-[#1B4332] mb-1" />
        <span className="text-[11px] font-medium text-[#18221D] truncate w-full">
          {docItem.name}
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-[#4A5A52]">
          <Lock className="w-2.5 h-2.5 text-[#1B4332]" />
          <span>{errorLoading ? 'Restricted PDF' : `PDF · ${formatFileSize(docItem.sizeBytes)}`}</span>
        </span>
      </a>
    );
  }

  return (
    <a
      href={resolvedHref}
      download={getAuthTokens ? docItem.name : undefined}
      target={getAuthTokens ? undefined : '_blank'}
      rel="noopener noreferrer"
      className="flex items-center justify-center h-24 rounded-lg overflow-hidden border border-[#D4D8D0] bg-[#ECEEE8]"
      title={docItem.name}
    >
      {getAuthTokens ? (
        blobUrl ? (
          <img src={blobUrl} alt={docItem.name} className="w-full h-full object-cover" />
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#4A5A52] px-2 text-center">
            <Lock className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
            <span>{errorLoading ? 'Restricted KYC' : 'Loading...'}</span>
          </span>
        )
      ) : (
        <img src={docItem.url} alt={docItem.name} className="w-full h-full object-cover" />
      )}
    </a>
  );
};

export const AdminVerificationSection: React.FC<AdminVerificationSectionProps> = ({
  isAdmin,
  partners,
  disputedOrders,
  reports = [],
  supportTickets = [],
  loading,
  piA2uWalletConfigured,
  piReadiness = null,
  onPiReadinessUpdated,
  getAuthTokens,
  onRefreshQueue,
  onVerifyPartnerKyc,
  onArbitrateDispute,
  onResolveReport,
  onResolveSupportTicket,
  onInspectOrder,
  onAdminSignIn,
  isSignedIn = false,
  currentUserEmail = null,
  onBackToMarket,
}) => {
  const [subTab, setSubTab] = useState<'kyc' | 'disputes' | 'reports' | 'support' | 'pi_portal'>('kyc');
  const [kycFilter, setKycFilter] = useState<'all' | PartnerVerificationStatus>('pending');
  const [disputeFilter, setDisputeFilter] = useState<'all' | 'escalated'>('all');
  const [reportFilter, setReportFilter] = useState<'open' | 'all'>('open');
  const [supportFilter, setSupportFilter] = useState<'open' | 'all'>('open');
  const [searchTerm, setSearchTerm] = useState('');
  const [partnerNotes, setPartnerNotes] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [splitPanelOpen, setSplitPanelOpen] = useState<Record<string, boolean>>({});
  const [splitDrafts, setSplitDrafts] = useState<
    Record<
      string,
      { refundBuyerPi: string; releaseProducerPi: string; releaseDistributorPi: string }
    >
  >({});
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [supportNotes, setSupportNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [adminSigningIn, setAdminSigningIn] = useState(false);
  const [adminSignInError, setAdminSignInError] = useState<string | null>(null);
  const [piTestRunning, setPiTestRunning] = useState(false);
  const [piTestResult, setPiTestResult] = useState<AdminPiReadinessTestResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const metrics = useMemo(() => {
    let pending = 0;
    let verified = 0;
    let rejected = 0;
    for (const p of partners) {
      if (p.verificationStatus === 'verified') verified += 1;
      else if (p.verificationStatus === 'rejected') rejected += 1;
      else pending += 1;
    }
    const escalated = disputedOrders.filter((o) => o.disputeEscalated).length;
    const openReports = reports.filter((r) => r.status === 'open').length;
    const openSupportTickets = supportTickets.filter((t) => t.status === 'open').length;
    return {
      pending,
      verified,
      rejected,
      totalDisputed: disputedOrders.length,
      escalated,
      openReports,
      openSupportTickets,
    };
  }, [partners, disputedOrders, reports, supportTickets]);

  const filteredPartners = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return partners
      .filter((p) => {
        if (kycFilter !== 'all' && p.verificationStatus !== kycFilter) return false;
        if (!q) return true;
        return (
          p.businessName.toLowerCase().includes(q) ||
          p.region.toLowerCase().includes(q) ||
          p.specialty.toLowerCase().includes(q) ||
          (p.businessRegNumber || '').toLowerCase().includes(q) ||
          (p.ghanaPostGps || '').toLowerCase().includes(q) ||
          p.ownerId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (s: PartnerVerificationStatus) =>
          s === 'pending' ? 0 : s === 'rejected' ? 1 : 2;
        const diff = rank(a.verificationStatus) - rank(b.verificationStatus);
        if (diff !== 0) return diff;
        return a.businessName.localeCompare(b.businessName);
      });
  }, [partners, kycFilter, searchTerm]);

  const filteredDisputes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return disputedOrders
      .filter((o) => {
        if (disputeFilter === 'escalated' && !o.disputeEscalated) return false;
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.cropName.toLowerCase().includes(q) ||
          o.farmName.toLowerCase().includes(q) ||
          o.buyerName.toLowerCase().includes(q) ||
          (o.disputeReason || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.disputeEscalated) !== Boolean(b.disputeEscalated)) {
          return a.disputeEscalated ? -1 : 1;
        }
        return b.orderNumber.localeCompare(a.orderNumber);
      });
  }, [disputedOrders, disputeFilter, searchTerm]);

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports
      .filter((r) => {
        if (reportFilter === 'open' && r.status !== 'open') return false;
        if (!q) return true;
        return (
          r.targetLabel.toLowerCase().includes(q) ||
          r.targetId.toLowerCase().includes(q) ||
          r.reporterName.toLowerCase().includes(q) ||
          r.details.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'open' ? -1 : b.status === 'open' ? 1 : 0;
        }
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
  }, [reports, reportFilter, searchTerm]);

  const filteredSupportTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return supportTickets
      .filter((t) => {
        if (supportFilter === 'open' && t.status !== 'open') return false;
        if (!q) return true;
        return (
          t.ticketNumber.toLowerCase().includes(q) ||
          t.requesterName.toLowerCase().includes(q) ||
          t.requesterEmail.toLowerCase().includes(q) ||
          (t.referenceCode || '').toLowerCase().includes(q) ||
          t.message.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'open' ? -1 : 1;
        }
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      });
  }, [supportTickets, supportFilter, searchTerm]);

  const handleRefresh = async () => {
    setActionError(null);
    setRefreshing(true);
    try {
      await onRefreshQueue();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to refresh verification queue.');
    } finally {
      setRefreshing(false);
    }
  };

  const handlePartnerAction = async (
    partner: AdminQueuePartner,
    nextStatus: PartnerVerificationStatus
  ) => {
    setActionError(null);
    const note = (partnerNotes[partner.id] ?? partner.verificationNotes ?? '').trim();
    if (nextStatus === 'rejected' && note.length < 3) {
      setActionError(
        `Enter compliance feedback (at least 3 characters) before rejecting "${partner.businessName}".`
      );
      return;
    }
    setBusyId(partner.id);
    try {
      await onVerifyPartnerKyc(partner, nextStatus, note || undefined);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update partner KYC status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDisputeArbitration = async (
    order: AdminQueueDispute,
    decision: 'producer_release' | 'buyer_refund' | 'partial_split',
    partialSplit?: {
      refundBuyerPi: number;
      releaseProducerPi: number;
      releaseDistributorPi: number;
    }
  ) => {
    setActionError(null);
    const note = (disputeNotes[order.id] || '').trim();
    if (note.length < 3) {
      setActionError(
        `Enter an arbitration ruling summary (at least 3 characters) for ${order.orderNumber}.`
      );
      return;
    }
    if (decision === 'partial_split') {
      const breakdown = computeOrderEscrowBreakdown(order);
      if (!partialSplit || partialSplit.refundBuyerPi <= 0) {
        setActionError('Buyer partial refund must be greater than 0.00 π.');
        return;
      }
      const total = roundPi(
        partialSplit.refundBuyerPi +
          partialSplit.releaseProducerPi +
          partialSplit.releaseDistributorPi
      );
      if (total > breakdown.remainingEscrowPi + 0.02) {
        setActionError(
          `3-way split sum (${total.toFixed(2)} π) exceeds remaining escrow (${breakdown.remainingEscrowPi.toFixed(2)} π).`
        );
        return;
      }
      if (partialSplit.releaseDistributorPi > breakdown.remainingDistributorFeePi + 0.02) {
        setActionError(
          `Distributor payout cannot exceed unpaid delivery fee (${breakdown.remainingDistributorFeePi.toFixed(2)} π).`
        );
        return;
      }
    }
    setBusyId(order.id);
    try {
      await onArbitrateDispute(order, decision, note, partialSplit);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to execute admin escrow arbitration.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReportDecision = async (
    report: AdminQueueReport,
    status: ModerationReportStatus,
    actionTaken: ModerationReportAction
  ) => {
    if (!onResolveReport) return;
    setActionError(null);
    const note = (reportNotes[report.id] ?? report.reviewNotes ?? '').trim();
    if (status !== 'open' && note.length < 3) {
      setActionError('Enter moderation review notes (at least 3 characters) before closing this report.');
      return;
    }
    setBusyId(report.id);
    try {
      await onResolveReport(report, status, actionTaken, note);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update safety report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSupportTicketDecision = async (
    ticket: SupportTicket,
    status: SupportTicketStatus
  ) => {
    if (!onResolveSupportTicket) return;
    setActionError(null);
    const note = (supportNotes[ticket.id] ?? ticket.adminNotes ?? '').trim();
    if (status === 'resolved' && note.length < 3) {
      setActionError('Enter support resolution notes (at least 3 characters) before closing this ticket.');
      return;
    }
    setBusyId(ticket.id);
    try {
      await onResolveSupportTicket(ticket, status, note);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update support ticket.');
    } finally {
      setBusyId(null);
    }
  };

  const activePiReadiness = piTestResult?.readiness || piReadiness;
  const piReadyCount = activePiReadiness
    ? [
        activePiReadiness.serverKeyConfigured,
        activePiReadiness.a2uWalletConfigured,
        activePiReadiness.validationKeyConfigured,
      ].filter(Boolean).length
    : 0;
  const piPortalAllReady = piReadyCount === 3;

  const resolvedOrigin =
    activePiReadiness?.appUrl ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanOrigin = resolvedOrigin ? resolvedOrigin.replace(/\/+$/, '') : '';
  const validationEndpointUrl = cleanOrigin
    ? `${cleanOrigin}/validation-key.txt`
    : '/validation-key.txt';
  const appStudioValidationEndpointUrl = cleanOrigin
    ? `${cleanOrigin}/pi-app-validation.txt`
    : '/pi-app-validation.txt';

  const handleCopyValue = async (key: string, value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1800);
      }
    } catch {
      // Non-blocking clipboard fallback
    }
  };

  const handleRunPiReadinessTest = async () => {
    if (!getAuthTokens) {
      setActionError('Admin authentication context is unavailable.');
      return;
    }
    setActionError(null);
    setPiTestRunning(true);
    try {
      const tokens = await getAuthTokens();
      if (!tokens?.authToken) {
        throw new Error('Verified administrator sign-in is required to test Pi Portal readiness.');
      }
      const headers: Record<string, string> = {
        Authorization: `Bearer ${tokens.authToken}`,
      };
      if (tokens.piToken) {
        headers['X-Pi-Token'] = tokens.piToken;
      }
      const res = await fetch('/api/admin/pi-readiness/test', {
        method: 'POST',
        headers,
      });
      const payload = (await res.json().catch(() => null)) as
        | (AdminPiReadinessTestResult & { error?: string })
        | null;
      if (!res.ok || !payload?.checks) {
        throw new Error(payload?.error || 'Unable to run Pi Developer Portal readiness test.');
      }
      setPiTestResult(payload);
      if (payload.readiness && onPiReadinessUpdated) {
        onPiReadinessUpdated(payload.readiness);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to run Pi Developer Portal readiness test.'
      );
    } finally {
      setPiTestRunning(false);
    }
  };

  if (!isAdmin) {
    return (
      <section className="py-16">
        <div className="max-w-[1200px] mx-auto px-6">
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-4">
            <ShieldAlert className="w-8 h-8 text-[#B45309] mx-auto" />
            <h2 className="text-xl font-bold text-[#18221D]">Administrator Verification Required</h2>
            <p className="text-sm text-[#4A5A52] max-w-md mx-auto">
              Sign in with a verified administrator account to review business registrations, export licenses, and escalated escrow disputes.
            </p>
            {isSignedIn && currentUserEmail && (
              <p className="text-xs text-[#6B7280]">
                Currently signed in as <span className="font-medium text-[#18221D]">{currentUserEmail}</span> (standard member).
              </p>
            )}
            {adminSignInError && (
              <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 max-w-md mx-auto">
                {adminSignInError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {onAdminSignIn && (
                <button
                  type="button"
                  disabled={adminSigningIn}
                  onClick={async () => {
                    setAdminSignInError(null);
                    setAdminSigningIn(true);
                    try {
                      await onAdminSignIn();
                    } catch (err) {
                      setAdminSignInError(
                        err instanceof Error ? err.message : 'Administrator sign-in failed.'
                      );
                    } finally {
                      setAdminSigningIn(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{adminSigningIn ? 'Verifying Admin...' : 'Administrator Sign In'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBackToMarket}
                className="px-4 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332]"
              >
                Return to Marketplace
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="admin-queue" className="py-12">
      <div className="max-w-[1200px] mx-auto px-6 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1B4332] uppercase tracking-wide mb-1">
              Compliance &amp; Escrow Arbitration
            </p>
            <h2 className="text-2xl md:text-3xl font-bold text-[#18221D]">
              Partner KYC &amp; Dispute Verification Queue
            </h2>
            <p className="text-sm text-[#4A5A52] mt-1">
              Inspect submitted business registrations, tax/export licenses, and resolve escalated wholesale Pi escrow disputes.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Queue'}</span>
          </button>
        </div>

        {/* 4-Column Tabular KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-[#E2E5DF] bg-white border border-[#E2E5DF] rounded-2xl p-6">
          <div className="lg:pr-6">
            <div className="text-xs text-[#4A5A52] mb-1">Pending KYC Review</div>
            <div className="font-mono text-2xl font-semibold text-[#B45309] tabular-nums">
              {metrics.pending}
            </div>
            <div className="text-xs text-[#6B7280] mt-1">Awaiting license approval</div>
          </div>

          <div className="lg:px-6">
            <div className="text-xs text-[#4A5A52] mb-1">Verified Partners</div>
            <div className="font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
              {metrics.verified}
            </div>
            <div className="text-xs text-[#6B7280] mt-1">Approved directory accounts</div>
          </div>

          <div className="lg:px-6">
            <div className="text-xs text-[#4A5A52] mb-1">Rejected / Resubmitting</div>
            <div className="font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums">
              {metrics.rejected}
            </div>
            <div className="text-xs text-[#6B7280] mt-1">Flagged for updated documents</div>
          </div>

          <div className="lg:pl-6">
            <div className="text-xs text-[#4A5A52] mb-1">Disputed Escrow Contracts</div>
            <div className="font-mono text-2xl font-semibold text-[#18221D] tabular-nums">
              {metrics.totalDisputed}
            </div>
            <div className="text-xs text-[#6B7280] mt-1 tabular-nums">
              {metrics.escalated} escalated to arbitration
            </div>
          </div>
        </div>

        {/* Segmented Sub-Tabs & Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-[#E2E5DF] rounded-xl p-4">
          <div className="inline-flex flex-wrap items-center p-1 bg-[#F1F2EE] rounded-lg self-start gap-1">
            <button
              type="button"
              onClick={() => setSubTab('kyc')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'kyc'
                  ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1B4332]" />
              <span>Partner KYC ({partners.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('disputes')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'disputes'
                  ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <Scale className="w-3.5 h-3.5 text-[#B45309]" />
              <span>Disputes ({disputedOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reports')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'reports'
                  ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <Flag className="w-3.5 h-3.5 text-[#B91C1C]" />
              <span>Safety Reports ({metrics.openReports})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('support')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'support'
                  ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#1B4332]" />
              <span>Support Desk ({metrics.openSupportTickets})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pi_portal')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'pi_portal'
                  ? 'bg-white text-[#18221D] shadow-sm font-semibold'
                  : 'text-[#4A5A52] hover:text-[#18221D]'
              }`}
            >
              <KeyRound
                className={`w-3.5 h-3.5 ${
                  piPortalAllReady ? 'text-[#15803D]' : 'text-[#B45309]'
                }`}
              />
              <span>
                Pi Portal Setup ({piReadyCount}/3)
              </span>
            </button>
          </div>

          {subTab !== 'pi_portal' ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {subTab === 'kyc' ? (
                <div className="inline-flex items-center p-1 bg-[#F1F2EE] rounded-lg">
                  {(
                    [
                      ['pending', 'Pending'],
                      ['rejected', 'Rejected'],
                      ['verified', 'Verified'],
                      ['all', 'All'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setKycFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        kycFilter === key
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : subTab === 'disputes' ? (
                <div className="inline-flex items-center p-1 bg-[#F1F2EE] rounded-lg">
                  {(
                    [
                      ['all', 'All Disputed'],
                      ['escalated', 'Escalated Only'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDisputeFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        disputeFilter === key
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : subTab === 'reports' ? (
                <div className="inline-flex items-center p-1 bg-[#F1F2EE] rounded-lg">
                  {(
                    [
                      ['open', 'Open Reports'],
                      ['all', 'All Reports'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setReportFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        reportFilter === key
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="inline-flex items-center p-1 bg-[#F1F2EE] rounded-lg">
                  {(
                    [
                      ['open', 'Open Tickets'],
                      ['all', 'All Tickets'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSupportFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        supportFilter === key
                          ? 'bg-white text-[#18221D] shadow-sm'
                          : 'text-[#4A5A52] hover:text-[#18221D]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative min-w-[230px]">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    subTab === 'kyc'
                      ? 'Search business, reg ID, region...'
                      : subTab === 'disputes'
                      ? 'Search order #, crop, farm, buyer...'
                      : subTab === 'reports'
                      ? 'Search target, reporter, details...'
                      : 'Search ticket #, email, ref...'
                  }
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={piTestRunning}
              onClick={() => void handleRunPiReadinessTest()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${piTestRunning ? 'animate-spin' : ''}`} />
              <span>{piTestRunning ? 'Testing Portal Readiness...' : 'Run Live Portal & Domain Check'}</span>
            </button>
          )}
        </div>

        {actionError && (
          <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#B91C1C]">
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center text-sm text-[#4A5A52]">
            Loading verification queue...
          </div>
        ) : subTab === 'kyc' ? (
          filteredPartners.length === 0 ? (
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-2">
              <h3 className="text-base font-semibold text-[#18221D]">
                No partner submissions match this filter
              </h3>
              <p className="text-sm text-[#4A5A52]">
                Switch the KYC status filter above or wait for new partner registrations.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {filteredPartners.map((partner) => {
                const isBusy = busyId === partner.id;
                const currentNote =
                  partnerNotes[partner.id] !== undefined
                    ? partnerNotes[partner.id]
                    : partner.verificationNotes || '';
                const docs = (partner.kycDocs || []).filter((d) => isSafeUploadUrl(d.url));

                return (
                  <div
                    key={`${partner.ledgerSource}-${partner.id}`}
                    className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5A52]">
                          <span>{PARTNER_TYPE_LABEL[partner.partnerType]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{partner.region}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">
                            {partner.ledgerSource === 'cloud' ? 'Cloud DB' : 'Pi Network Ledger'}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-[#18221D]">{partner.businessName}</h3>
                        <p className="text-sm text-[#4A5A52]">{partner.specialty}</p>
                      </div>

                      <div className="text-left md:text-right space-y-1 shrink-0">
                        <div
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            partner.verificationStatus === 'verified'
                              ? 'text-[#15803D]'
                              : partner.verificationStatus === 'rejected'
                              ? 'text-[#B91C1C]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {partner.verificationStatus === 'verified' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : partner.verificationStatus === 'rejected' ? (
                            <XCircle className="w-4 h-4" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                          <span>
                            {partner.verificationStatus === 'verified'
                              ? 'Verified Partner'
                              : partner.verificationStatus === 'rejected'
                              ? 'KYC Rejected'
                              : 'Pending Review'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#6B7280]">
                          Owner UID: {partner.ownerId}
                        </div>
                      </div>
                    </div>

                    {/* Registration ID, Capacity, Locators & Uploaded Licenses */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl text-xs">
                      <div>
                        <span className="text-[#6B7280] block">Business Reg / Export License ID</span>
                        <span className="font-mono font-semibold text-[#18221D] mt-0.5 block">
                          {partner.businessRegNumber || 'Not provided'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7280] block">Capacity &amp; Logistics</span>
                        <span className="font-mono text-[#18221D] mt-0.5 block tabular-nums">
                          {partner.capacityTonsPerMonth} tons/mo · {partner.deliveryRadiusKm} km
                          {partner.coldChainAvailable ? ' · Cold chain' : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7280] block">Digital Locator</span>
                        <span className="font-mono text-[#18221D] mt-0.5 block">
                          {partner.ghanaPostGps || partner.plusCode || partner.landmark || '—'}
                        </span>
                      </div>
                    </div>

                    {docs.length > 0 ? (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#18221D]">
                          Submitted License &amp; Registration Files ({docs.length})
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {docs.map((docItem) => (
                            <ProtectedKycDocTile
                              key={docItem.id}
                              docItem={docItem}
                              getAuthTokens={getAuthTokens}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-[#6B7280] italic">
                        No license documents uploaded yet by this partner.
                      </div>
                    )}

                    {(partner.reviewedByName || partner.verificationNotes) && (
                      <div className="text-xs text-[#4A5A52] border-t border-[#E2E5DF] pt-3">
                        <span className="font-semibold text-[#18221D]">Last Review:</span>{' '}
                        {partner.reviewedByName || 'Compliance Desk'}
                        {partner.verificationNotes ? ` — ${partner.verificationNotes}` : ''}
                      </div>
                    )}

                    {/* Admin KYC Decision Controls */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-3 border-t border-[#E2E5DF]">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.VERIFICATION_NOTES_MAX}
                        value={currentNote}
                        onChange={(e) =>
                          setPartnerNotes((prev) => ({
                            ...prev,
                            [partner.id]: e.target.value,
                          }))
                        }
                        placeholder="Compliance review notes (required when rejecting)..."
                        className="flex-1 px-3 py-2 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {partner.verificationStatus !== 'verified' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePartnerAction(partner, 'verified')}
                            className="px-3.5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? 'Saving...' : 'Approve & Verify'}
                          </button>
                        )}
                        {partner.verificationStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePartnerAction(partner, 'rejected')}
                            className="px-3.5 py-2 text-xs font-semibold bg-white border border-[#FECACA] text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] disabled:opacity-50 whitespace-nowrap"
                          >
                            Reject KYC
                          </button>
                        )}
                        {partner.verificationStatus !== 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePartnerAction(partner, 'pending')}
                            className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-lg hover:border-[#18221D] disabled:opacity-50 whitespace-nowrap"
                          >
                            Return to Pending
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : subTab === 'disputes' ? (
          filteredDisputes.length === 0 ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-2">
            <h3 className="text-base font-semibold text-[#18221D]">
              No disputed escrow contracts in queue
            </h3>
            <p className="text-sm text-[#4A5A52]">
              Escalated buyer/producer escrow holds will appear here for neutral arbitration.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredDisputes.map((order) => {
              const isBusy = busyId === order.id;
              const isLiveOrder =
                order.paymentMode === 'mainnet' &&
                Boolean(order.piPaymentId) &&
                !order.piPaymentId.startsWith('PI-PREVIEW-');
              const evidence = (order.disputeEvidence || []).filter((e) => isSafeUploadUrl(e.url));
              const rulingNote = disputeNotes[order.id] || '';
              const breakdown = computeOrderEscrowBreakdown(order);
              const splitOpen = Boolean(splitPanelOpen[order.id]);
              const defaultSplit = order.partialSplitProposal
                ? {
                    refundBuyerPi: order.partialSplitProposal.refundBuyerPi.toFixed(2),
                    releaseProducerPi: order.partialSplitProposal.releaseProducerPi.toFixed(2),
                    releaseDistributorPi: order.partialSplitProposal.releaseDistributorPi.toFixed(2),
                  }
                : {
                    refundBuyerPi: roundPi(breakdown.remainingProducerCommodityPi * 0.5).toFixed(2),
                    releaseProducerPi: roundPi(breakdown.remainingProducerCommodityPi * 0.5).toFixed(2),
                    releaseDistributorPi: breakdown.remainingDistributorFeePi.toFixed(2),
                  };
              const currentSplit = splitDrafts[order.id] || defaultSplit;
              const parsedRefund = Math.max(0, roundPi(Number(currentSplit.refundBuyerPi) || 0));
              const parsedProducer = Math.max(0, roundPi(Number(currentSplit.releaseProducerPi) || 0));
              const parsedDistributor =
                order.logisticsMode === 'farm_pickup'
                  ? 0
                  : Math.max(0, roundPi(Number(currentSplit.releaseDistributorPi) || 0));
              const parsedSplitSum = roundPi(parsedRefund + parsedProducer + parsedDistributor);

              return (
                <div
                  key={`${order.ledgerSource}-${order.id}`}
                  className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5A52]">
                        <span className="font-mono font-semibold text-[#18221D]">
                          {order.orderNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {order.paymentMode === 'mainnet'
                            ? 'Pi Mainnet (Live A2U)'
                            : 'Preview Escrow'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">
                          {order.ledgerSource === 'cloud' ? 'Cloud DB' : 'Pi Network Ledger'}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-[#18221D]">
                        {order.cropName} — {order.quantityKg.toLocaleString()} kg
                      </h3>
                      <p className="text-xs text-[#4A5A52]">
                        Buyer: <strong className="text-[#18221D]">{order.buyerName}</strong> ·
                        Producer: <strong className="text-[#18221D]">{order.farmName}</strong>
                        {order.logisticsMode === 'local_distributor' && (
                          <> · Carrier: <strong className="text-[#18221D]">{order.distributorName}</strong></>
                        )}
                      </p>
                    </div>

                    <div className="text-left md:text-right shrink-0 space-y-1">
                      <div className="font-mono text-xl font-bold text-[#B45309] tabular-nums">
                        {breakdown.remainingEscrowPi.toFixed(2)} π held
                      </div>
                      <div className="font-mono text-[11px] text-[#4A5A52] tabular-nums">
                        Contract {order.totalPi.toFixed(2)} π
                        {breakdown.dispatchReleasedPi > 0
                          ? ` · Dispatch Paid ${breakdown.dispatchReleasedPi.toFixed(2)} π`
                          : ''}
                        {breakdown.deliveryFeePi > 0
                          ? ` · Freight ${breakdown.deliveryFeePi.toFixed(2)} π`
                          : ''}
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          order.disputeEscalated ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {order.disputeEscalated
                          ? 'Escalated for Admin Arbitration'
                          : 'Open Counterparty Dispute'}
                      </div>
                    </div>
                  </div>

                  {/* Dispute & Escalation Details */}
                  <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-2 text-xs text-[#92400E]">
                    <div>
                      <span className="font-semibold">Dispute Claim:</span>{' '}
                      {order.disputeReason || 'No reason provided.'}
                    </div>
                    {order.disputeEscalated && (
                      <div>
                        <span className="font-semibold">Escalation Note:</span>{' '}
                        {order.disputeEscalationNotes || 'Party requested neutral admin ruling.'}{' '}
                        {order.disputeEscalatedByUid && (
                          <span className="font-mono text-[11px]">
                            (By UID {order.disputeEscalatedByUid})
                          </span>
                        )}
                      </div>
                    )}
                    {order.partialSplitProposal && (
                      <div className="p-2.5 bg-white border border-[#FCD34D] rounded-lg space-y-1">
                        <div className="font-semibold text-[#18221D]">
                          Counterparty Partial Split Proposal (by {order.partialSplitProposal.proposedByRole}):
                        </div>
                        <div className="font-mono text-[11px] text-[#4A5A52]">
                          Buyer Refund {order.partialSplitProposal.refundBuyerPi.toFixed(2)} π · Producer Release {order.partialSplitProposal.releaseProducerPi.toFixed(2)} π · Distributor Fee {order.partialSplitProposal.releaseDistributorPi.toFixed(2)} π
                        </div>
                        <div className="text-[11px]">
                          Reason: {order.partialSplitProposal.reason}
                        </div>
                      </div>
                    )}
                    {isLiveOrder && (!piA2uWalletConfigured || !order.farmerPiUid) && (
                      <div className="pt-1 font-medium text-[#B91C1C]">
                        {!piA2uWalletConfigured
                          ? 'Notice: Server A2U wallet seed is not configured; live Pi payout cannot execute until configured.'
                          : 'Notice: Producer Pi UID is not linked on this contract; Admin can refund buyer via Pi A2U, or producer must link their Pi UID before release.'}
                      </div>
                    )}
                  </div>

                  {evidence.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#18221D]">
                        Submitted Cargo &amp; Inspection Evidence ({evidence.length})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {evidence.map((item) =>
                          item.mimeType === 'application/pdf' ? (
                            <a
                              key={item.id}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex flex-col items-center justify-center p-3 h-24 bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg text-center hover:border-[#1B4332]"
                            >
                              <FileText className="w-5 h-5 text-[#B45309] mb-1" />
                              <span className="text-[11px] font-medium text-[#18221D] truncate w-full">
                                {item.name}
                              </span>
                              <span className="text-[10px] text-[#4A5A52]">
                                PDF · {formatFileSize(item.sizeBytes)}
                              </span>
                            </a>
                          ) : (
                            <a
                              key={item.id}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block h-24 rounded-lg overflow-hidden border border-[#D4D8D0] bg-[#ECEEE8]"
                              title={item.name}
                            >
                              <img
                                src={item.url}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            </a>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Admin Escrow Arbitration Action Row */}
                  <div className="space-y-3 pt-3 border-t border-[#E2E5DF]">
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.DISPUTE_NOTES_MAX}
                        value={rulingNote}
                        onChange={(e) =>
                          setDisputeNotes((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        placeholder="Enter official arbitration ruling note (required)..."
                        className="flex-1 px-3 py-2 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDisputeArbitration(order, 'producer_release')}
                          className="px-3.5 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
                        >
                          {isBusy
                            ? 'Settling...'
                            : isLiveOrder
                            ? 'Release Remaining (A2U)'
                            : 'Release Remaining'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDisputeArbitration(order, 'buyer_refund')}
                          className="px-3.5 py-2 text-xs font-semibold bg-white border border-[#FECACA] text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] disabled:opacity-50 whitespace-nowrap"
                        >
                          {isLiveOrder ? 'Refund Buyer (A2U)' : 'Refund Buyer'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSplitPanelOpen((prev) => ({
                              ...prev,
                              [order.id]: !prev[order.id],
                            }))
                          }
                          className="px-3.5 py-2 text-xs font-semibold bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg hover:border-[#B45309] whitespace-nowrap"
                        >
                          {splitOpen ? 'Hide 3-Way Split' : '3-Way Partial Split'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectOrder(order)}
                          className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
                        >
                          Inspect Contract
                        </button>
                      </div>
                    </div>

                    {splitOpen && (
                      <div className="p-4 bg-[#F8F8F6] border border-[#D4D8D0] rounded-xl space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-[#18221D]">
                            3-Way Partial Settlement Split (Max Held: {breakdown.remainingEscrowPi.toFixed(2)} π)
                          </div>
                          {order.partialSplitProposal && (
                            <button
                              type="button"
                              onClick={() =>
                                setSplitDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    refundBuyerPi: order.partialSplitProposal!.refundBuyerPi.toFixed(2),
                                    releaseProducerPi: order.partialSplitProposal!.releaseProducerPi.toFixed(2),
                                    releaseDistributorPi: order.partialSplitProposal!.releaseDistributorPi.toFixed(2),
                                  },
                                }))
                              }
                              className="text-[11px] font-semibold text-[#1B4332] hover:underline"
                            >
                              Load Counterparty Proposal Amounts
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] text-[#4A5A52] mb-1">
                              Buyer Partial Refund (π &gt; 0)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={currentSplit.refundBuyerPi}
                              onChange={(e) =>
                                setSplitDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: { ...currentSplit, refundBuyerPi: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#4A5A52] mb-1">
                              Producer Crop Release (π &ge; 0)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={currentSplit.releaseProducerPi}
                              onChange={(e) =>
                                setSplitDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: { ...currentSplit, releaseProducerPi: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#4A5A52] mb-1">
                              Distributor Freight Fee (max {breakdown.remainingDistributorFeePi.toFixed(2)} π)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={order.logisticsMode === 'farm_pickup' || breakdown.remainingDistributorFeePi <= 0}
                              value={
                                order.logisticsMode === 'farm_pickup'
                                  ? '0.00'
                                  : currentSplit.releaseDistributorPi
                              }
                              onChange={(e) =>
                                setSplitDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: { ...currentSplit, releaseDistributorPi: e.target.value },
                                }))
                              }
                              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg disabled:bg-[#E5E7EB]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="font-mono text-[11px] text-[#4A5A52] tabular-nums">
                            Total Split: <strong className={parsedSplitSum > breakdown.remainingEscrowPi + 0.02 ? 'text-[#B91C1C]' : 'text-[#18221D]'}>{parsedSplitSum.toFixed(2)} π</strong> / {breakdown.remainingEscrowPi.toFixed(2)} π held
                          </div>
                          <button
                            type="button"
                            disabled={
                              isBusy ||
                              parsedRefund <= 0 ||
                              parsedSplitSum > breakdown.remainingEscrowPi + 0.02 ||
                              parsedDistributor > breakdown.remainingDistributorFeePi + 0.02
                            }
                            onClick={() =>
                              void handleDisputeArbitration(order, 'partial_split', {
                                refundBuyerPi: parsedRefund,
                                releaseProducerPi: parsedProducer,
                                releaseDistributorPi: parsedDistributor,
                              })
                            }
                            className="px-4 py-2 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] disabled:opacity-50"
                          >
                            {isBusy ? 'Executing 3-Way A2U...' : 'Execute 3-Way Partial Split (A2U)'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
        ) : subTab === 'reports' ? (
          filteredReports.length === 0 ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-2">
            <h3 className="text-base font-semibold text-[#18221D]">
              No safety or compliance reports match this filter
            </h3>
            <p className="text-sm text-[#4A5A52]">
              Member-submitted listing and partner safety reports appear here for moderation.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredReports.map((report) => {
              const isBusy = busyId === report.id;
              const reasonLabel =
                MODERATION_REPORT_REASONS.find((r) => r.id === report.reason)?.label ||
                report.reason;
              const currentNote =
                reportNotes[report.id] !== undefined
                  ? reportNotes[report.id]
                  : report.reviewNotes || '';

              return (
                <div
                  key={`${report.ledgerSource}-${report.id}`}
                  className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5A52]">
                        <span className="font-semibold text-[#18221D]">
                          {report.targetType === 'listing' ? 'Harvest Listing' : 'Directory Partner'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">{report.targetId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">
                          {report.ledgerSource === 'cloud' ? 'Cloud DB' : 'Pi Network Ledger'}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold text-[#18221D]">{report.targetLabel}</h3>
                      <p className="text-xs font-medium text-[#B91C1C]">{reasonLabel}</p>
                    </div>

                    <div className="text-left md:text-right shrink-0 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          report.status === 'resolved'
                            ? 'text-[#15803D]'
                            : report.status === 'dismissed'
                            ? 'text-[#6B7280]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {report.status === 'open'
                          ? 'Open Review'
                          : report.status === 'resolved'
                          ? 'Resolved'
                          : 'Dismissed'}
                      </span>
                      <div className="text-[11px] text-[#6B7280]">
                        Reported by {report.reporterName}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl text-xs text-[#3F4E46] space-y-1.5">
                    <div>
                      <span className="font-semibold text-[#18221D]">Report Details:</span>{' '}
                      {report.details}
                    </div>
                    {report.reviewNotes && (
                      <div>
                        <span className="font-semibold text-[#18221D]">Moderation Outcome:</span>{' '}
                        {report.reviewedByName ? `${report.reviewedByName} — ` : ''}
                        {report.reviewNotes}
                        {report.actionTaken && report.actionTaken !== 'none'
                          ? ` (${report.actionTaken.replace('_', ' ')})`
                          : ''}
                      </div>
                    )}
                  </div>

                  {onResolveReport && (
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-3 border-t border-[#E2E5DF]">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.REPORT_NOTES_MAX}
                        value={currentNote}
                        onChange={(e) =>
                          setReportNotes((prev) => ({
                            ...prev,
                            [report.id]: e.target.value,
                          }))
                        }
                        placeholder="Enter moderation ruling note (required to resolve/dismiss)..."
                        className="flex-1 px-3 py-2 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {report.targetType === 'listing' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReportDecision(report, 'resolved', 'pause_listing')
                            }
                            className="px-3.5 py-2 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? 'Saving...' : 'Pause Listing & Resolve'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleReportDecision(report, 'resolved', 'reject_partner')
                            }
                            className="px-3.5 py-2 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? 'Saving...' : 'Reject Partner KYC & Resolve'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReportDecision(report, 'resolved', 'none')}
                          className="px-3.5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                        >
                          Resolve (No Action)
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReportDecision(report, 'dismissed', 'none')}
                          className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-lg hover:border-[#18221D] disabled:opacity-50 whitespace-nowrap"
                        >
                          Dismiss Report
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
        ) : subTab === 'support' ? (
          filteredSupportTickets.length === 0 ? (
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-2">
              <h3 className="text-base font-semibold text-[#18221D]">
                No support or data-deletion requests match this filter
              </h3>
              <p className="text-sm text-[#4A5A52]">
                Inquiries submitted via /support or the Support tab appear here for operations review.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {filteredSupportTickets.map((ticket) => {
                const isBusy = busyId === ticket.id;
                const categoryLabel =
                  SUPPORT_TICKET_CATEGORIES.find((c) => c.id === ticket.category)?.label ||
                  ticket.category;
                const currentNote =
                  supportNotes[ticket.id] !== undefined
                    ? supportNotes[ticket.id]
                    : ticket.adminNotes || '';

                return (
                  <div
                    key={ticket.id}
                    className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5A52]">
                          <span className="font-mono font-semibold text-[#18221D]">
                            {ticket.ticketNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{categoryLabel}</span>
                          {ticket.referenceCode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px]">
                                Ref: {ticket.referenceCode}
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="text-lg font-bold text-[#18221D]">
                          {ticket.requesterName}{' '}
                          <span className="text-xs font-mono font-normal text-[#4A5A52]">
                            ({ticket.requesterEmail})
                          </span>
                        </h3>
                      </div>

                      <span
                        className={`text-xs font-semibold ${
                          ticket.status === 'resolved' ? 'text-[#15803D]' : 'text-[#B45309]'
                        }`}
                      >
                        {ticket.status === 'open' ? 'Open Ticket' : 'Resolved'}
                      </span>
                    </div>

                    <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl text-xs text-[#3F4E46] space-y-1.5">
                      <div>{ticket.message}</div>
                      {ticket.adminNotes && (
                        <div className="pt-1 border-t border-[#E2E5DF]">
                          <span className="font-semibold text-[#18221D]">Admin Resolution:</span>{' '}
                          {ticket.reviewedByName ? `${ticket.reviewedByName} — ` : ''}
                          {ticket.adminNotes}
                        </div>
                      )}
                    </div>

                    {onResolveSupportTicket && (
                      <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-3 border-t border-[#E2E5DF]">
                        <input
                          type="text"
                          maxLength={300}
                          value={currentNote}
                          onChange={(e) =>
                            setSupportNotes((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value,
                            }))
                          }
                          placeholder="Enter reply/resolution note (required to mark resolved)..."
                          className="flex-1 px-3 py-2 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={`mailto:${ticket.requesterEmail}?subject=${encodeURIComponent(
                              `Re: Agric on Pi Support Request ${ticket.ticketNumber}`
                            )}`}
                            className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap"
                          >
                            Email Requester
                          </a>
                          {ticket.status === 'open' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSupportTicketDecision(ticket, 'resolved')}
                              className="px-3.5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                            >
                              {isBusy ? 'Saving...' : 'Mark Resolved'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSupportTicketDecision(ticket, 'open')}
                              className="px-3.5 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-lg hover:border-[#18221D] disabled:opacity-50 whitespace-nowrap"
                            >
                              Reopen Ticket
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-6">
            <div className="bg-white border border-[#E2E5DF] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#1B4332]">
                    Pi Network Developer Portal &amp; Domain Verification
                  </div>
                  <h3 className="text-lg font-bold text-[#18221D]">
                    Server Secrets &amp; Domain Ownership Readiness
                  </h3>
                  <p className="text-xs text-[#4A5A52] max-w-2xl leading-relaxed">
                    All Pi Developer Portal credentials must be stored exclusively as server-side environment secrets (never entered into browser forms). Update them in your project Secrets panel, then run the live check above.
                  </p>
                </div>

                <div className="text-left md:text-right shrink-0">
                  <div
                    className={`text-xs font-semibold ${
                      piPortalAllReady ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {piPortalAllReady
                      ? 'All 3 Core Portal Credentials Configured'
                      : `${piReadyCount}/3 Core Credentials Configured`}
                  </div>
                  <div className="text-[11px] font-mono text-[#6B7280] mt-0.5">
                    Mode: {activePiReadiness?.network || 'Checking...'} · SDK v
                    {activePiReadiness?.sdkVersion || '2.0'}
                  </div>
                </div>
              </div>

              {/* 4-Card Readiness Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. PI_API_KEY */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <Server className="w-4 h-4 text-[#1B4332]" />
                      <span className="font-mono">PI_API_KEY</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        piTestResult?.checks.apiKeyCheck
                          ? piTestResult.checks.apiKeyCheck.ok
                            ? 'text-[#15803D]'
                            : 'text-[#B91C1C]'
                          : activePiReadiness?.serverKeyConfigured
                          ? 'text-[#15803D]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {(piTestResult?.checks.apiKeyCheck
                        ? piTestResult.checks.apiKeyCheck.ok
                        : activePiReadiness?.serverKeyConfigured) ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {piTestResult?.checks.apiKeyCheck
                          ? piTestResult.checks.apiKeyCheck.ok
                            ? 'Verified with Pi API'
                            : 'Needs Attention'
                          : activePiReadiness?.serverKeyConfigured
                          ? 'Configured'
                          : 'Unconfigured'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.apiKeyCheck?.message ||
                      'Required for /api/pi/approve and /api/pi/complete live User-to-App escrow deposits.'}
                  </p>
                </div>

                {/* 2. PI_WALLET_PRIVATE_SEED */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <Lock className="w-4 h-4 text-[#1B4332]" />
                      <span className="font-mono">PI_WALLET_PRIVATE_SEED</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        activePiReadiness?.a2uWalletConfigured
                          ? 'text-[#15803D]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {activePiReadiness?.a2uWalletConfigured ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {activePiReadiness?.a2uWalletConfigured
                          ? 'Checksum Verified'
                          : activePiReadiness?.a2uSeedPresent &&
                            !activePiReadiness?.a2uSeedChecksumValid
                          ? 'Invalid Seed Checksum'
                          : 'Unconfigured'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.walletSeedCheck?.message ||
                      '56-character Stellar secret seed (starts with S) used server-side for App-to-User farmer payouts & buyer refunds.'}
                  </p>
                </div>

                {/* 3. PI_VALIDATION_KEY */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <Globe className="w-4 h-4 text-[#1B4332]" />
                      <span className="font-mono">PI_VALIDATION_KEY</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        activePiReadiness?.validationKeyConfigured
                          ? 'text-[#15803D]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {activePiReadiness?.validationKeyConfigured ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {activePiReadiness?.validationKeyConfigured
                          ? `Active (${
                              activePiReadiness.validationKeySource === 'env'
                                ? 'Secret'
                                : 'Static File'
                            })`
                          : 'Unconfigured (404)'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.validationKeyCheck?.message ||
                      'Domain verification token from develop.pi served at /validation-key.txt and /.well-known/validation-key.txt.'}
                  </p>
                </div>

                {/* 4. Pi Network Mode & APP_URL */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <ShieldCheck className="w-4 h-4 text-[#1B4332]" />
                      <span>Pi Network Mode</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mainnet Locked</span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.sandboxCheck?.message ||
                      'Strictly locked to Pi Mainnet. Sandbox and Testnet payments are disabled.'}
                  </p>
                </div>

                {/* 5. App Studio Validation & Auth */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <Globe className="w-4 h-4 text-[#1B4332]" />
                      <span className="font-mono">pi-app-validation.txt</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        activePiReadiness?.appStudioValidationConfigured
                          ? 'text-[#15803D]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {activePiReadiness?.appStudioValidationConfigured ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {activePiReadiness?.appStudioValidationConfigured
                          ? `Verified (${activePiReadiness.appStudioValidationLength || 0}B)`
                          : 'Missing / Invalid'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.appStudioValidationCheck?.message ||
                      'Static plain-text App Studio verification token at /pi-app-validation.txt; Pi auth exchanges accessToken server-side via App Studio.'}
                  </p>
                </div>

                {/* 6. Storage Persistence (PI_DATA_DIR) */}
                <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                      <ShieldCheck className="w-4 h-4 text-[#1B4332]" />
                      <span className="font-mono">PI_DATA_DIR Storage</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        activePiReadiness?.dataDirExplicit
                          ? 'text-[#15803D]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {activePiReadiness?.dataDirExplicit ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {activePiReadiness?.dataDirExplicit ? 'Volume Set' : 'Local Disk'}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-[#4A5A52]">
                    {piTestResult?.checks.storageCheck?.message ||
                      'SQLite WAL runs with synchronous=FULL for crash safety. Set PI_DATA_DIR to a mounted volume or upgrade to cloud storage for multi-instance Mainnet durability.'}
                  </p>
                </div>
              </div>

              {/* Copyable Hosting & Domain Verification Endpoints */}
              <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl space-y-3">
                <div className="text-xs font-semibold text-[#18221D]">
                  Pi Developer Portal Endpoints (Copy into develop.pi inside Pi Browser)
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-[#D4D8D0] rounded-lg">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7280]">App Hosting URL</div>
                      <div className="font-mono text-[#18221D] truncate" title={cleanOrigin}>
                        {cleanOrigin || 'Detecting origin...'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyValue('origin', cleanOrigin)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-md hover:border-[#1B4332] shrink-0"
                    >
                      {copiedKey === 'origin' ? (
                        <>
                          <Check className="w-3 h-3 text-[#15803D]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-[#D4D8D0] rounded-lg">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7280]">Domain Verification File URL</div>
                      <div className="font-mono text-[#18221D] truncate" title={validationEndpointUrl}>
                        {validationEndpointUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyValue('validation', validationEndpointUrl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-md hover:border-[#1B4332]"
                      >
                        {copiedKey === 'validation' ? (
                          <>
                            <Check className="w-3 h-3 text-[#15803D]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <a
                        href="/validation-key.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332]"
                      >
                        <span>Inspect</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-[#D4D8D0] rounded-lg lg:col-span-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7280]">App Studio Validation File URL</div>
                      <div className="font-mono text-[#18221D] truncate" title={appStudioValidationEndpointUrl}>
                        {appStudioValidationEndpointUrl}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyValue('app_studio_validation', appStudioValidationEndpointUrl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-[#F8F8F6] border border-[#D4D8D0] rounded-md hover:border-[#1B4332]"
                      >
                        {copiedKey === 'app_studio_validation' ? (
                          <>
                            <Check className="w-3 h-3 text-[#15803D]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <a
                        href="/pi-app-validation.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332]"
                      >
                        <span>Inspect</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* Setup Checklist Instructions */}
              <div className="border-t border-[#E2E5DF] pt-4 space-y-2 text-xs text-[#4A5A52]">
                <div className="font-semibold text-[#18221D]">
                  Required Setup Steps (Pi Developer Portal → AI Studio Secrets)
                </div>
                <ol className="list-decimal pl-5 space-y-1.5 leading-relaxed">
                  <li>
                    In <strong>App Checklist → App Hosting</strong>, paste your App Hosting URL above. Use your public Mainnet URL (<span className="font-mono">ais-pre-...run.app</span> or custom domain) inside Pi Browser.
                  </li>
                  <li>
                    Copy your <strong>Mainnet Server API Key</strong> into AI Studio Secrets as{' '}
                    <span className="font-mono text-[#18221D]">PI_API_KEY</span>. This deployment is strictly locked to <strong>Pi Mainnet</strong>.
                  </li>
                  <li>
                    Generate or copy your <strong>App Wallet Private Seed</strong> (56-character key starting with <span className="font-mono">S</span>) into Secrets as{' '}
                    <span className="font-mono text-[#18221D]">PI_WALLET_PRIVATE_SEED</span> for A2U escrow releases and refunds.
                  </li>
                  <li>
                    Copy your <strong>Domain Verification Key</strong> from the Domain Verification step into Secrets as{' '}
                    <span className="font-mono text-[#18221D]">PI_VALIDATION_KEY</span> (or place it in{' '}
                    <span className="font-mono text-[#18221D]">public/validation-key.txt</span>), then click <strong>Verify Domain</strong> in <span className="font-mono">develop.pi</span>.
                  </li>
                  <li>
                    Keep <span className="font-mono text-[#18221D]">public/pi-app-validation.txt</span> served as an exact plain-text file with no trailing newline, and set{' '}
                    <span className="font-mono text-[#18221D]">PI_DATA_DIR</span> to a persistent mounted volume (or upgrade to cloud storage) before launching live Mainnet traffic.
                  </li>
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
