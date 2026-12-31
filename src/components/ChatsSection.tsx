import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  FileSpreadsheet,
  Flag,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  Repeat,
  Search,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  formatMilestonePlanLabel,
  normalizeMilestonePlan,
  roundPi,
} from '../lib/escrowSplits';
import {
  BLUEPRINT_LIMITS,
  ChatMessage,
  ChatThread,
  formatRoleLabel,
  HarvestListing,
  LogisticsMode,
  MilestonePlan,
  Producer,
  RfqQuote,
  RfqQuoteStatus,
  UserProfile,
  WholesaleOrder,
} from '../types';

export interface SendRfqQuoteInput {
  chatId: string;
  listing: HarvestListing;
  farmerId: string;
  buyerId: string;
  quantityKg: number;
  unitPricePi: number;
  deliveryFeePi?: number;
  milestonePlan?: MilestonePlan;
  logisticsMode: LogisticsMode;
  escrowInspectionHours: number;
  notes?: string;
  counterToMessageId?: string;
}

export interface ConvertRfqToEscrowInput {
  chatId: string;
  messageId: string;
  quote: RfqQuote;
  distributor?: Producer;
  deliveryFeePi?: number;
  milestonePlan?: MilestonePlan;
  deliveryRegion: string;
  deliveryGhanaPostGps?: string;
  deliveryPlusCode?: string;
  deliveryLandmark?: string;
  shipmentBatchId?: string;
}

interface ChatsSectionProps {
  isSignedIn: boolean;
  hasPiSession?: boolean;
  currentUid: string | null;
  threads: ChatThread[];
  activeChatId: string | null;
  messages: ChatMessage[];
  messagesLoading: boolean;
  partners: Producer[];
  listings: HarvestListing[];
  orders: WholesaleOrder[];
  userProfile: UserProfile | null;
  pendingQuotePrefill?: { listingId?: string; quantityKg?: number; nonce: number } | null;
  onSelectChat: (chatId: string) => void;
  onStartChatWithPartner: (partner: Producer) => Promise<void>;
  onSendMessage: (chatId: string, body: string) => Promise<void>;
  onSendRfqQuote: (input: SendRfqQuoteInput) => Promise<void>;
  onRespondRfqQuote: (chatId: string, messageId: string, action: 'accept' | 'decline') => Promise<void>;
  onConvertRfqToEscrow: (input: ConvertRfqToEscrowInput) => Promise<void>;
  onOpenEscrowOrder: (order: WholesaleOrder) => void;
  onReportPartner?: (counterparty: { id: string; name: string }) => void;
  onOpenAccount: () => void;
}

function formatMessageTime(ms?: number, fallbackCreatedAt?: unknown): string {
  let timestampMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (!timestampMs && fallbackCreatedAt && typeof fallbackCreatedAt === 'object') {
    const maybeTs = fallbackCreatedAt as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      timestampMs = maybeTs.toMillis();
    } else if (typeof maybeTs.seconds === 'number') {
      timestampMs = maybeTs.seconds * 1000;
    }
  }
  if (!timestampMs) return 'Just now';
  try {
    return new Date(timestampMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getRfqStatusMeta(status: RfqQuoteStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'accepted':
      return { label: 'Accepted · Ready for Escrow', colorClass: 'text-[#1B4332]' };
    case 'declined':
      return { label: 'Declined / Withdrawn', colorClass: 'text-[#6B7280]' };
    case 'countered':
      return { label: 'Superseded by Counter-Offer', colorClass: 'text-[#4A5A52]' };
    case 'converted':
      return { label: 'Converted to Pi Escrow', colorClass: 'text-[#1B4332]' };
    default:
      return { label: 'Open Offer · Awaiting Response', colorClass: 'text-[#B45309]' };
  }
}

export const ChatsSection: React.FC<ChatsSectionProps> = ({
  isSignedIn,
  hasPiSession = false,
  currentUid,
  threads,
  activeChatId,
  messages,
  messagesLoading,
  partners,
  listings,
  orders,
  userProfile,
  pendingQuotePrefill,
  onSelectChat,
  onStartChatWithPartner,
  onSendMessage,
  onSendRfqQuote,
  onRespondRfqQuote,
  onConvertRfqToEscrow,
  onOpenEscrowOrder,
  onReportPartner,
  onOpenAccount,
}) => {
  const [directoryPickerOpen, setDirectoryPickerOpen] = useState(false);
  const [partnerQuery, setPartnerQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [startingPartnerId, setStartingPartnerId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);

  // Structured RFQ Quote Composer state
  const [rfqComposerOpen, setRfqComposerOpen] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState('');
  const [offerQtyKg, setOfferQtyKg] = useState(500);
  const [offerUnitPricePi, setOfferUnitPricePi] = useState('1.00');
  const [offerDeliveryFeePi, setOfferDeliveryFeePi] = useState('0.00');
  const [offerMilestonePlan, setOfferMilestonePlan] = useState<MilestonePlan>('full_on_delivery');
  const [offerLogisticsMode, setOfferLogisticsMode] =
    useState<LogisticsMode>('local_distributor');
  const [offerInspectionHours, setOfferInspectionHours] = useState(48);
  const [offerNotes, setOfferNotes] = useState('');
  const [counterTargetMessage, setCounterTargetMessage] = useState<ChatMessage | null>(null);
  const [submittingRfq, setSubmittingRfq] = useState(false);
  const [respondingMessageId, setRespondingMessageId] = useState<string | null>(null);

  // Convert RFQ Quote -> Escrow modal state
  const [convertTarget, setConvertTarget] = useState<{
    message: ChatMessage;
    quote: RfqQuote;
  } | null>(null);
  const [selectedDistributorId, setSelectedDistributorId] = useState('');
  const [convertDeliveryFeePi, setConvertDeliveryFeePi] = useState('0.00');
  const [convertMilestonePlan, setConvertMilestonePlan] =
    useState<MilestonePlan>('full_on_delivery');
  const [deliveryRegion, setDeliveryRegion] = useState('Accra Terminal Hub');
  const [deliveryGhanaPostGps, setDeliveryGhanaPostGps] = useState('');
  const [deliveryPlusCode, setDeliveryPlusCode] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [shipmentBatchId, setShipmentBatchId] = useState('');
  const [convertingEscrow, setConvertingEscrow] = useState(false);

  const lastAppliedNonceRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeChatId) || null,
    [threads, activeChatId]
  );

  // Active harvest listings belonging to either participant in this thread
  const threadListings = useMemo(() => {
    if (!activeThread) return [];
    return listings.filter(
      (l) =>
        l.status === 'active' &&
        l.availableKg > 0 &&
        (l.farmerId === activeThread.participantAId || l.farmerId === activeThread.participantBId)
    );
  }, [activeThread, listings]);

  const selectedListing = useMemo(
    () => threadListings.find((l) => l.id === selectedListingId) || threadListings[0] || null,
    [threadListings, selectedListingId]
  );

  const distributors = useMemo(() => {
    const all = partners.filter((p) => p.partnerType === 'distributor');
    const verified = all.filter((p) => p.verificationStatus === 'verified');
    return verified.length > 0 ? verified : all;
  }, [partners]);

  useEffect(() => {
    if (activeChatId) {
      setMobileShowThread(true);
    }
  }, [activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, activeChatId]);

  // Reset RFQ draft defaults when switching threads
  useEffect(() => {
    setCounterTargetMessage(null);
    setChatError(null);
    if (!activeThread) {
      setRfqComposerOpen(false);
      return;
    }
    const contextListing =
      activeThread.contextType === 'listing' && activeThread.contextId
        ? threadListings.find((l) => l.id === activeThread.contextId)
        : undefined;
    const defaultListing = contextListing || threadListings[0];
    if (defaultListing) {
      setSelectedListingId(defaultListing.id);
      setOfferQtyKg(Math.min(defaultListing.availableKg, defaultListing.moqKg));
      setOfferUnitPricePi(defaultListing.pricePerKgPi.toFixed(2));
    } else {
      setSelectedListingId('');
    }
  }, [activeThread?.id, activeThread?.contextId, threadListings]);

  // Triggered externally from LotDetailDrawer ("Make Offer / RFQ")
  useEffect(() => {
    if (!pendingQuotePrefill || pendingQuotePrefill.nonce === 0) return;
    if (pendingQuotePrefill.nonce === lastAppliedNonceRef.current) return;
    if (!activeThread) return;

    const target =
      (pendingQuotePrefill.listingId &&
        threadListings.find((l) => l.id === pendingQuotePrefill.listingId)) ||
      threadListings[0];

    if (target) {
      lastAppliedNonceRef.current = pendingQuotePrefill.nonce;
      setSelectedListingId(target.id);
      const requestedQty = pendingQuotePrefill.quantityKg || target.moqKg;
      setOfferQtyKg(Math.max(1, Math.min(target.availableKg, requestedQty)));
      setOfferUnitPricePi(target.pricePerKgPi.toFixed(2));
      setOfferDeliveryFeePi('0.00');
      setOfferMilestonePlan('full_on_delivery');
      setOfferLogisticsMode('local_distributor');
      setOfferInspectionHours(48);
      setOfferNotes('');
      setCounterTargetMessage(null);
      setRfqComposerOpen(true);
      setMobileShowThread(true);
    }
  }, [pendingQuotePrefill, activeThread, threadListings]);

  const filteredPartners = useMemo(() => {
    const q = partnerQuery.trim().toLowerCase();
    return partners.filter((p) => {
      if (!q) return true;
      return (
        p.businessName.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q) ||
        p.specialty.toLowerCase().includes(q) ||
        (p.ghanaPostGps || '').toLowerCase().includes(q)
      );
    });
  }, [partners, partnerQuery]);

  const getCounterparty = (thread: ChatThread) => {
    if (currentUid && thread.participantAId === currentUid) {
      return {
        id: thread.participantBId,
        name: thread.participantBName,
        role: formatRoleLabel(thread.participantBRole),
      };
    }
    return {
      id: thread.participantAId,
      name: thread.participantAName,
      role: formatRoleLabel(thread.participantARole),
    };
  };

  const handleSelectThread = (chatId: string) => {
    setChatError(null);
    setRfqComposerOpen(false);
    setCounterTargetMessage(null);
    onSelectChat(chatId);
    setMobileShowThread(true);
  };

  const handleStartWithPartner = async (partner: Producer) => {
    setChatError(null);
    setStartingPartnerId(partner.id);
    try {
      await onStartChatWithPartner(partner);
      setDirectoryPickerOpen(false);
      setPartnerQuery('');
      setMobileShowThread(true);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to start conversation.');
    } finally {
      setStartingPartnerId(null);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    const clean = draft.trim();
    if (!clean) return;
    setChatError(null);
    setSending(true);
    try {
      await onSendMessage(activeThread.id, clean);
      setDraft('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleOpenCounterComposer = (msg: ChatMessage, quote: RfqQuote) => {
    setChatError(null);
    const matchedListing = listings.find((l) => l.id === quote.listingId);
    if (!matchedListing || matchedListing.status !== 'active' || matchedListing.availableKg <= 0) {
      setChatError(
        `"${quote.cropName}" is no longer active or has 0 kg left, so a counter-offer cannot be issued.`
      );
      return;
    }
    setSelectedListingId(matchedListing.id);
    setOfferQtyKg(Math.max(1, Math.min(matchedListing.availableKg, quote.quantityKg)));
    setOfferUnitPricePi(quote.unitPricePi.toFixed(2));
    setOfferLogisticsMode(quote.logisticsMode);
    setOfferDeliveryFeePi(
      quote.logisticsMode === 'farm_pickup'
        ? '0.00'
        : roundPi(quote.deliveryFeePi || 0).toFixed(2)
    );
    setOfferMilestonePlan(normalizeMilestonePlan(quote.milestonePlan, quote.logisticsMode));
    setOfferInspectionHours(quote.escrowInspectionHours || 48);
    setOfferNotes(quote.notes || '');
    setCounterTargetMessage(msg);
    setRfqComposerOpen(true);
  };

  const handleSubmitRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !selectedListing) return;
    const parsedPrice = Math.round(Number(offerUnitPricePi) * 100) / 100;
    const parsedQty = Math.round(Number(offerQtyKg));
    const parsedDeliveryFee =
      offerLogisticsMode === 'farm_pickup'
        ? 0
        : Math.max(0, roundPi(Number(offerDeliveryFeePi) || 0));
    const effectiveMilestonePlan = normalizeMilestonePlan(offerMilestonePlan, offerLogisticsMode);

    if (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedQty > selectedListing.availableKg) {
      setChatError(
        `Offer volume must be between 1 and ${selectedListing.availableKg.toLocaleString()} kg.`
      );
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > 100000) {
      setChatError('Enter a valid Pi/kg offer price above 0.00 π.');
      return;
    }
    if (!Number.isFinite(parsedDeliveryFee) || parsedDeliveryFee < 0 || parsedDeliveryFee > 1000000) {
      setChatError('Enter a valid freight delivery fee of 0.00 π or more.');
      return;
    }

    const farmerId = selectedListing.farmerId;
    const buyerId =
      farmerId === activeThread.participantAId
        ? activeThread.participantBId
        : activeThread.participantAId;
    if (farmerId === buyerId) {
      setChatError('Producer and buyer must be different accounts.');
      return;
    }

    setChatError(null);
    setSubmittingRfq(true);
    try {
      await onSendRfqQuote({
        chatId: activeThread.id,
        listing: selectedListing,
        farmerId,
        buyerId,
        quantityKg: parsedQty,
        unitPricePi: parsedPrice,
        deliveryFeePi: parsedDeliveryFee,
        milestonePlan: effectiveMilestonePlan,
        logisticsMode: offerLogisticsMode,
        escrowInspectionHours: offerInspectionHours,
        notes: offerNotes.trim() || undefined,
        counterToMessageId: counterTargetMessage?.id,
      });
      setRfqComposerOpen(false);
      setCounterTargetMessage(null);
      setOfferNotes('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send RFQ quote.');
    } finally {
      setSubmittingRfq(false);
    }
  };

  const handleRespondQuote = async (
    chatId: string,
    messageId: string,
    action: 'accept' | 'decline'
  ) => {
    setChatError(null);
    setRespondingMessageId(messageId);
    try {
      await onRespondRfqQuote(chatId, messageId, action);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to update RFQ quote.');
    } finally {
      setRespondingMessageId(null);
    }
  };

  const openConvertEscrowDialog = (message: ChatMessage, quote: RfqQuote) => {
    setChatError(null);
    setConvertTarget({ message, quote });
    const defaultDist = distributors[0];
    setSelectedDistributorId(defaultDist?.id || '');
    const initialFee =
      quote.logisticsMode === 'farm_pickup'
        ? 0
        : typeof quote.deliveryFeePi === 'number'
        ? roundPi(quote.deliveryFeePi)
        : defaultDist && typeof defaultDist.deliveryFeePerKgPi === 'number' && defaultDist.deliveryFeePerKgPi > 0
        ? roundPi(defaultDist.deliveryFeePerKgPi * quote.quantityKg)
        : 0;
    setConvertDeliveryFeePi(initialFee.toFixed(2));
    setConvertMilestonePlan(normalizeMilestonePlan(quote.milestonePlan, quote.logisticsMode));
    setDeliveryRegion(userProfile?.region || 'Accra Terminal Hub');
    setDeliveryGhanaPostGps(userProfile?.ghanaPostGps || '');
    setDeliveryPlusCode(userProfile?.plusCode || '');
    setDeliveryLandmark(userProfile?.landmark || '');
    setShipmentBatchId('');
  };

  const handleConfirmConvertEscrow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !convertTarget) return;
    if (!hasPiSession) {
      setChatError(
        'Pi-only payment gate: connect your Pi Network account before converting an RFQ quote to Pi escrow.'
      );
      return;
    }
    const quote = convertTarget.quote;
    const resolvedFee =
      quote.logisticsMode === 'farm_pickup'
        ? 0
        : typeof quote.deliveryFeePi === 'number'
        ? roundPi(quote.deliveryFeePi)
        : Math.max(0, roundPi(Number(convertDeliveryFeePi) || 0));
    const resolvedPlan = quote.milestonePlan
      ? normalizeMilestonePlan(quote.milestonePlan, quote.logisticsMode)
      : normalizeMilestonePlan(convertMilestonePlan, quote.logisticsMode);

    setChatError(null);
    setConvertingEscrow(true);
    try {
      const chosenDistributor = distributors.find((d) => d.id === selectedDistributorId);
      await onConvertRfqToEscrow({
        chatId: activeThread.id,
        messageId: convertTarget.message.id,
        quote,
        distributor: chosenDistributor,
        deliveryFeePi: resolvedFee,
        milestonePlan: resolvedPlan,
        deliveryRegion: deliveryRegion.trim() || 'Accra Terminal Hub',
        deliveryGhanaPostGps: deliveryGhanaPostGps.trim() || undefined,
        deliveryPlusCode: deliveryPlusCode.trim() || undefined,
        deliveryLandmark: deliveryLandmark.trim() || undefined,
        shipmentBatchId: shipmentBatchId.trim() || undefined,
      });
      setConvertTarget(null);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to convert quote to escrow contract.'
      );
    } finally {
      setConvertingEscrow(false);
    }
  };

  const insertText = (snippet: string) => {
    setDraft((prev) => {
      const base = prev.trim();
      const next = base ? `${base} ${snippet}` : snippet;
      return next.slice(0, BLUEPRINT_LIMITS.CHAT_BODY_MAX);
    });
  };

  const parsedOfferPriceNum = Number(offerUnitPricePi);
  const parsedOfferCommodityPi =
    Number.isFinite(offerQtyKg) &&
    offerQtyKg > 0 &&
    Number.isFinite(parsedOfferPriceNum) &&
    parsedOfferPriceNum > 0
      ? roundPi(offerQtyKg * parsedOfferPriceNum)
      : 0;
  const parsedOfferDeliveryNum =
    offerLogisticsMode === 'farm_pickup'
      ? 0
      : Math.max(0, roundPi(Number(offerDeliveryFeePi) || 0));
  const liveTotalPi =
    parsedOfferCommodityPi > 0 ? roundPi(parsedOfferCommodityPi + parsedOfferDeliveryNum) : 0;
  const priceDeltaPct =
    selectedListing &&
    selectedListing.pricePerKgPi > 0 &&
    Number.isFinite(parsedOfferPriceNum) &&
    parsedOfferPriceNum > 0
      ? ((parsedOfferPriceNum - selectedListing.pricePerKgPi) / selectedListing.pricePerKgPi) * 100
      : 0;

  const convertCommodityPi = convertTarget
    ? roundPi(convertTarget.quote.quantityKg * convertTarget.quote.unitPricePi)
    : 0;
  const convertFeePi = convertTarget
    ? convertTarget.quote.logisticsMode === 'farm_pickup'
      ? 0
      : typeof convertTarget.quote.deliveryFeePi === 'number'
      ? roundPi(convertTarget.quote.deliveryFeePi)
      : Math.max(0, roundPi(Number(convertDeliveryFeePi) || 0))
    : 0;
  const convertTotalPi = roundPi(convertCommodityPi + convertFeePi);

  return (
    <section id="chats" className="py-8 md:py-10 bg-[#F8F8F6]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#4A5A52] mb-1">
              Direct Negotiation · Structured RFQ Quotes · Escrow Conversion
            </p>
            <h2 className="text-2xl font-bold text-[#18221D]">
              Trade &amp; Logistics Chats
            </h2>
          </div>

          {isSignedIn && (
            <button
              type="button"
              onClick={() => setDirectoryPickerOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>{directoryPickerOpen ? 'Close Picker' : 'New Chat'}</span>
            </button>
          )}
        </div>

        {!isSignedIn ? (
          <div className="bg-white border border-[#E2E5DF] rounded-xl p-10 text-center space-y-3">
            <MessageSquare className="w-8 h-8 text-[#1B4332] mx-auto" />
            <h3 className="text-base font-semibold text-[#18221D]">
              Sign in to negotiate wholesale RFQ prices and chat with partners
            </h3>
            <p className="text-sm text-[#4A5A52] max-w-lg mx-auto">
              Send structured Pi/kg quotes, counter-offers, Postal / Digital Address loading bays, and convert accepted deals directly into locked Pi escrow contracts.
            </p>
            <button
              type="button"
              onClick={onOpenAccount}
              className="px-5 py-2.5 text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
            >
              Sign in with Pi or Google
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#E2E5DF] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px]">
            {/* Left Column: Conversation List / New Partner Picker */}
            <div
              className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E2E5DF] flex flex-col ${
                mobileShowThread ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="p-4 border-b border-[#E2E5DF] bg-[#F8F8F6] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#18221D]">
                  <Users className="w-4 h-4 text-[#1B4332]" />
                  <span>
                    {directoryPickerOpen
                      ? 'Select Partner to Message'
                      : `Conversations (${threads.length})`}
                  </span>
                </div>
                {directoryPickerOpen && (
                  <button
                    type="button"
                    onClick={() => setDirectoryPickerOpen(false)}
                    className="text-xs font-medium text-[#1B4332] hover:underline"
                  >
                    Back to Threads
                  </button>
                )}
              </div>

              {directoryPickerOpen ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-3 border-b border-[#E2E5DF]">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={partnerQuery}
                        onChange={(e) => setPartnerQuery(e.target.value)}
                        placeholder="Filter partner, crop, postal code..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto divide-y divide-[#F1F2EE] max-h-[460px]">
                    {filteredPartners.length === 0 ? (
                      <div className="p-6 text-xs text-[#4A5A52] text-center">
                        No partners match your search.
                      </div>
                    ) : (
                      filteredPartners.map((partner) => (
                        <button
                          key={partner.id}
                          type="button"
                          disabled={startingPartnerId === partner.id}
                          onClick={() => void handleStartWithPartner(partner)}
                          className="w-full text-left p-4 hover:bg-[#F8F8F6] transition-colors space-y-1 disabled:opacity-50"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4A5A52]">
                            <span>{formatRoleLabel(partner.partnerType)}</span>
                            <span className="font-mono">{partner.ghanaPostGps || partner.region}</span>
                          </div>
                          <div className="text-sm font-semibold text-[#18221D]">
                            {partner.businessName}
                          </div>
                          <div className="text-xs text-[#6B7280] truncate">{partner.specialty}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto divide-y divide-[#F1F2EE] max-h-[500px]">
                  {threads.length === 0 ? (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-xs text-[#4A5A52] leading-relaxed">
                        No conversations started yet. Pick a farmer, trader, or distributor to negotiate RFQ quotes or coordinate loading bays.
                      </p>
                      <button
                        type="button"
                        onClick={() => setDirectoryPickerOpen(true)}
                        className="px-3.5 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                      >
                        Choose a Partner
                      </button>
                    </div>
                  ) : (
                    threads.map((thread) => {
                      const peer = getCounterparty(thread);
                      const isSelected = thread.id === activeChatId;
                      return (
                        <button
                          key={thread.id}
                          type="button"
                          onClick={() => handleSelectThread(thread.id)}
                          className={`w-full text-left p-4 transition-colors space-y-1 ${
                            isSelected
                              ? 'bg-[#F0FDF4] ring-1 ring-inset ring-[#1B4332]/25'
                              : 'bg-white hover:bg-[#F8F8F6]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4A5A52]">
                            <span>{peer.role}</span>
                            <span className="font-mono tabular-nums">
                              {formatMessageTime(thread.lastMessageAtMs, thread.updatedAt)}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#18221D] truncate">
                            {peer.name}
                          </div>
                          {thread.contextLabel && (
                            <div className="text-[11px] font-mono text-[#1B4332] truncate">
                              {thread.contextLabel}
                            </div>
                          )}
                          <div className="text-xs text-[#6B7280] truncate">
                            {thread.lastMessageText || 'Conversation opened — send first message or RFQ'}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Right Column: Active Chat Stream & RFQ Composer */}
            <div
              className={`lg:col-span-8 flex flex-col min-h-[500px] ${
                mobileShowThread ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {!activeThread ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <MessageSquare className="w-8 h-8 text-[#9CA3AF]" />
                  <h3 className="text-base font-semibold text-[#18221D]">
                    Select a conversation or start a new chat
                  </h3>
                  <p className="text-xs text-[#4A5A52] max-w-md">
                    Negotiate custom wholesale Pi/kg rates with structured RFQ quotes and convert accepted offers directly into escrow contracts.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectoryPickerOpen(true);
                      setMobileShowThread(false);
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                  >
                    Browse Partner Directory
                  </button>
                </div>
              ) : (
                <>
                  {/* Thread Header */}
                  <div className="px-5 py-3.5 border-b border-[#E2E5DF] bg-[#F8F8F6] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        className="lg:hidden p-1.5 text-[#4A5A52] hover:text-[#18221D] rounded-md border border-[#D4D8D0] bg-white shrink-0"
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-[#18221D] truncate">
                            {getCounterparty(activeThread).name}
                          </h3>
                          <span className="text-[11px] font-medium text-[#4A5A52] shrink-0">
                            · {getCounterparty(activeThread).role}
                          </span>
                        </div>
                        {activeThread.contextLabel && (
                          <div className="text-[11px] font-mono text-[#1B4332] truncate">
                            {activeThread.contextLabel}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {threadListings.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCounterTargetMessage(null);
                            setRfqComposerOpen((prev) => !prev);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg hover:border-[#B45309] transition-colors whitespace-nowrap shrink-0"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>{rfqComposerOpen ? 'Hide RFQ Form' : 'Send RFQ Quote'}</span>
                        </button>
                      )}
                      {onReportPartner && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = getCounterparty(activeThread);
                            onReportPartner({ id: target.id, name: target.name });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] hover:text-[#B91C1C] hover:border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap shrink-0"
                          title="Report partner or off-platform solicitation"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Report Partner</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[380px] bg-white">
                    {messagesLoading && messages.length === 0 ? (
                      <div className="text-xs text-[#4A5A52] text-center py-8">
                        Loading messages...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="text-xs text-[#4A5A52] text-center py-10">
                        No messages yet. Send a structured RFQ quote or message below to begin negotiating.
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = Boolean(currentUid && msg.senderId === currentUid);

                        if (msg.messageType === 'rfq_quote' && msg.quote) {
                          const quote = msg.quote;
                          const statusMeta = getRfqStatusMeta(quote.status);
                          const amBuyer = Boolean(currentUid && quote.buyerId === currentUid);
                          const amFarmer = Boolean(currentUid && quote.farmerId === currentUid);
                          const isBusy = respondingMessageId === msg.id;
                          const linkedOrder = quote.orderId
                            ? orders.find((o) => o.id === quote.orderId)
                            : undefined;
                          const diffVsListPct =
                            quote.listedUnitPricePi > 0
                              ? ((quote.unitPricePi - quote.listedUnitPricePi) /
                                  quote.listedUnitPricePi) *
                                100
                              : 0;

                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                            >
                              <div className="text-[11px] text-[#6B7280] mb-1 px-1">
                                {isMine ? 'You' : msg.senderName} ·{' '}
                                {formatRoleLabel(msg.senderRole)} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatMessageTime(msg.createdAtMs, msg.createdAt)}
                                </span>
                              </div>

                              <div
                                className={`w-full max-w-[92%] sm:max-w-[84%] rounded-xl border p-4 space-y-3 bg-[#F8F8F6] ${
                                  quote.status === 'accepted' || quote.status === 'converted'
                                    ? 'border-[#1B4332]/40 bg-[#F0FDF4]/60'
                                    : quote.status === 'open'
                                    ? 'border-[#F59E0B]/50'
                                    : 'border-[#E2E5DF]'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#4A5A52]">
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#1B4332]" />
                                    <span>RFQ Escrow Quote</span>
                                  </div>
                                  <span
                                    className={`text-[11px] font-semibold ${statusMeta.colorClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </div>

                                <div>
                                  <div className="text-sm font-bold text-[#18221D]">
                                    {quote.cropName}
                                  </div>
                                  <div className="text-xs text-[#4A5A52]">
                                    {quote.farmName} ·{' '}
                                    {quote.logisticsMode === 'farm_pickup'
                                      ? 'Buyer Farm-Gate Pickup'
                                      : 'Local Distributor Fleet'}{' '}
                                    · {quote.escrowInspectionHours}h inspection
                                    {quote.logisticsMode === 'local_distributor' && (
                                      <> · {formatMilestonePlanLabel(quote.milestonePlan, quote.logisticsMode)}</>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-3 gap-3 py-2.5 border-y border-[#E2E5DF]">
                                  <div>
                                    <div className="text-[11px] text-[#4A5A52]">Volume</div>
                                    <div className="font-mono text-sm font-semibold text-[#18221D] tabular-nums">
                                      {quote.quantityKg.toLocaleString()} kg
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[11px] text-[#4A5A52]">Quoted Rate</div>
                                    <div className="font-mono text-sm font-semibold text-[#B45309] tabular-nums">
                                      {quote.unitPricePi.toFixed(2)} π/kg
                                    </div>
                                    <div className="font-mono text-[10px] text-[#6B7280] tabular-nums">
                                      List {quote.listedUnitPricePi.toFixed(2)} π (
                                      {diffVsListPct >= 0 ? '+' : ''}
                                      {diffVsListPct.toFixed(1)}%)
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div className="text-[11px] text-[#4A5A52]">Escrow Total</div>
                                    <div className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                                      {quote.totalPi.toFixed(2)} π
                                    </div>
                                    {(quote.deliveryFeePi || 0) > 0 && (
                                      <div className="font-mono text-[10px] text-[#4A5A52] tabular-nums">
                                        incl. {(quote.deliveryFeePi || 0).toFixed(2)} π freight
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {quote.notes && (
                                  <p className="text-xs text-[#4A5A52] leading-relaxed">
                                    {quote.notes}
                                  </p>
                                )}

                                {/* Quote Lifecycle Actions */}
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  {quote.status === 'open' && !isMine && (
                                    <>
                                      {amBuyer ? (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => openConvertEscrowDialog(msg, quote)}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                                        >
                                          <Lock className="w-3.5 h-3.5" />
                                          <span>Accept &amp; Lock Escrow</span>
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleRespondQuote(activeThread.id, msg.id, 'accept')
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>{isBusy ? 'Saving...' : 'Accept Quote'}</span>
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleOpenCounterComposer(msg, quote)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] disabled:opacity-50 whitespace-nowrap"
                                      >
                                        <Repeat className="w-3.5 h-3.5 text-[#B45309]" />
                                        <span>Counter-Offer</span>
                                      </button>

                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() =>
                                          void handleRespondQuote(activeThread.id, msg.id, 'decline')
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] disabled:opacity-50 whitespace-nowrap"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        <span>Decline</span>
                                      </button>
                                    </>
                                  )}

                                  {quote.status === 'open' && isMine && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void handleRespondQuote(activeThread.id, msg.id, 'decline')
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-lg hover:border-[#B91C1C] hover:text-[#B91C1C] disabled:opacity-50 whitespace-nowrap"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      <span>{isBusy ? 'Withdrawing...' : 'Withdraw Offer'}</span>
                                    </button>
                                  )}

                                  {quote.status === 'accepted' && amBuyer && (
                                    <button
                                      type="button"
                                      onClick={() => openConvertEscrowDialog(msg, quote)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>
                                        Convert to Escrow ({quote.totalPi.toFixed(2)} π)
                                      </span>
                                    </button>
                                  )}

                                  {quote.status === 'accepted' && amFarmer && (
                                    <span className="text-[11px] font-medium text-[#1B4332]">
                                      Accepted — awaiting buyer to lock Pi escrow at{' '}
                                      {quote.unitPricePi.toFixed(2)} π/kg.
                                    </span>
                                  )}

                                  {quote.status === 'converted' && (
                                    <div className="flex flex-wrap items-center gap-3">
                                      <span className="text-[11px] font-mono font-semibold text-[#1B4332]">
                                        Contract {quote.orderNumber || quote.orderId}
                                      </span>
                                      {linkedOrder && (
                                        <button
                                          type="button"
                                          onClick={() => onOpenEscrowOrder(linkedOrder)}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-[#1B4332] text-[#1B4332] rounded-lg hover:bg-[#F0FDF4] whitespace-nowrap"
                                        >
                                          <ShieldCheck className="w-3.5 h-3.5" />
                                          <span>Open Escrow Contract</span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div className="text-[11px] text-[#6B7280] mb-1 px-1">
                              {isMine ? 'You' : msg.senderName} ·{' '}
                              {formatRoleLabel(msg.senderRole)} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatMessageTime(msg.createdAtMs, msg.createdAt)}
                              </span>
                            </div>
                            <div
                              className={`max-w-[82%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                isMine
                                  ? 'bg-[#1B4332] text-white'
                                  : 'bg-[#F8F8F6] border border-[#E2E5DF] text-[#18221D]'
                              }`}
                            >
                              {msg.body}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Collapsible Structured RFQ Quote / Counter-Offer Composer */}
                  {rfqComposerOpen && selectedListing && (
                    <form
                      onSubmit={handleSubmitRfq}
                      className="p-4 border-t border-[#E2E5DF] bg-[#FFFBEB]/60 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#18221D]">
                          {counterTargetMessage
                            ? `Counter-Offer to ${counterTargetMessage.senderName}`
                            : 'Structured RFQ Quote Proposal'}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRfqComposerOpen(false);
                            setCounterTargetMessage(null);
                          }}
                          className="p-1 text-[#4A5A52] hover:text-[#18221D]"
                          aria-label="Close RFQ quote form"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Harvest Lot
                          </label>
                          <select
                            value={selectedListing.id}
                            disabled={Boolean(counterTargetMessage)}
                            onChange={(e) => {
                              const next = threadListings.find((l) => l.id === e.target.value);
                              if (next) {
                                setSelectedListingId(next.id);
                                setOfferQtyKg(Math.min(next.availableKg, next.moqKg));
                                setOfferUnitPricePi(next.pricePerKgPi.toFixed(2));
                              }
                            }}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] disabled:bg-[#F3F4F6]"
                          >
                            {threadListings.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.cropName} — {l.availableKg.toLocaleString()} kg avail · List{' '}
                                {l.pricePerKgPi.toFixed(2)} π/kg
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Volume (kg · max {selectedListing.availableKg.toLocaleString()} kg)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={selectedListing.availableKg}
                            value={offerQtyKg}
                            onChange={(e) => setOfferQtyKg(Number(e.target.value))}
                            className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Proposed Rate (π/kg · List {selectedListing.pricePerKgPi.toFixed(2)} π)
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={offerUnitPricePi}
                              onChange={(e) => setOfferUnitPricePi(e.target.value)}
                              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                              required
                            />
                            <span
                              className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${
                                priceDeltaPct < 0 ? 'text-[#1B4332]' : 'text-[#B45309]'
                              }`}
                            >
                              {priceDeltaPct >= 0 ? '+' : ''}
                              {priceDeltaPct.toFixed(1)}%
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Logistics Handoff
                          </label>
                          <select
                            value={offerLogisticsMode}
                            onChange={(e) => {
                              const nextMode = e.target.value as LogisticsMode;
                              setOfferLogisticsMode(nextMode);
                              if (nextMode === 'farm_pickup') {
                                setOfferDeliveryFeePi('0.00');
                                setOfferMilestonePlan('full_on_delivery');
                              }
                            }}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          >
                            <option value="local_distributor">Local Distributor Fleet</option>
                            <option value="farm_pickup">Buyer Farm-Gate Pickup</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Escrow Inspection Window
                          </label>
                          <select
                            value={offerInspectionHours}
                            onChange={(e) => setOfferInspectionHours(Number(e.target.value))}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          >
                            <option value={24}>24 Hours</option>
                            <option value={48}>48 Hours (Standard)</option>
                            <option value={72}>72 Hours</option>
                            <option value={120}>120 Hours (Cross-Border)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Distributor Freight Fee (π)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={offerLogisticsMode === 'farm_pickup'}
                            value={offerLogisticsMode === 'farm_pickup' ? '0.00' : offerDeliveryFeePi}
                            onChange={(e) => setOfferDeliveryFeePi(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] disabled:bg-[#F3F4F6] disabled:text-[#6B7280]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Escrow Milestone Schedule
                          </label>
                          <select
                            disabled={offerLogisticsMode === 'farm_pickup'}
                            value={
                              offerLogisticsMode === 'farm_pickup'
                                ? 'full_on_delivery'
                                : offerMilestonePlan
                            }
                            onChange={(e) =>
                              setOfferMilestonePlan(e.target.value as MilestonePlan)
                            }
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] disabled:bg-[#F3F4F6] disabled:text-[#6B7280]"
                          >
                            <option value="full_on_delivery">100% on Delivery (Full Hold)</option>
                            <option value="split_30_70">30% Dispatch / 70% Delivery</option>
                            <option value="split_50_50">50% Dispatch / 50% Delivery</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.RFQ_NOTES_MAX}
                            value={offerNotes}
                            onChange={(e) => setOfferNotes(e.target.value)}
                            placeholder="Optional terms (e.g. moisture <13%, pallet wrap, loading bay window)..."
                            className="w-full px-3 py-1.5 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="text-xs text-[#4A5A52]">
                          Negotiated Contract Value:{' '}
                          <span className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                            {liveTotalPi.toFixed(2)} π
                          </span>
                          {parsedOfferDeliveryNum > 0 && (
                            <span className="ml-1.5 font-mono text-[11px] text-[#6B7280]">
                              ({parsedOfferCommodityPi.toFixed(2)} π crop +{' '}
                              {parsedOfferDeliveryNum.toFixed(2)} π freight)
                            </span>
                          )}
                        </div>
                        <button
                          type="submit"
                          disabled={submittingRfq || liveTotalPi <= 0}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50 whitespace-nowrap"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>
                            {submittingRfq
                              ? 'Sending Quote...'
                              : counterTargetMessage
                              ? 'Send Counter-Offer'
                              : 'Send RFQ Quote'}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Composer + Quick Locator / Trade Snippets */}
                  <div className="p-4 border-t border-[#E2E5DF] bg-[#F8F8F6] space-y-2.5">
                    {chatError && (
                      <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
                        {chatError}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {userProfile?.ghanaPostGps && (
                        <button
                          type="button"
                          onClick={() =>
                            insertText(`My Postal / Digital locator: ${userProfile.ghanaPostGps}`)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#D4D8D0] text-[#18221D] rounded-md hover:border-[#1B4332]"
                        >
                          <MapPin className="w-3 h-3 text-[#1B4332]" />
                          <span>Share Postal Locator</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          insertText('Please confirm current stock availability and pickup window.')
                        }
                        className="px-2.5 py-1 bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-md hover:border-[#1B4332] hover:text-[#18221D]"
                      >
                        Ask stock &amp; pickup
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          insertText('Truck dispatched — sharing waybill and drop-off locator details.')
                        }
                        className="px-2.5 py-1 bg-white border border-[#D4D8D0] text-[#4A5A52] rounded-md hover:border-[#1B4332] hover:text-[#18221D]"
                      >
                        Dispatch update
                      </button>
                    </div>

                    <form onSubmit={handleSend} className="flex items-end gap-2.5">
                      <textarea
                        rows={2}
                        maxLength={BLUEPRINT_LIMITS.CHAT_BODY_MAX}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (draft.trim() && !sending) {
                              void handleSend(e);
                            }
                          }
                        }}
                        placeholder="Write a message to this partner (Enter to send, Shift+Enter for new line)..."
                        className="flex-1 px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg resize-none focus:outline-none focus:border-[#1B4332]"
                      />
                      <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{sending ? 'Sending...' : 'Send'}</span>
                      </button>
                    </form>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Convert Accepted RFQ Quote -> Escrow Contract Dialog */}
      {convertTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rfq-escrow-modal-title"
        >
          <form
            onSubmit={handleConfirmConvertEscrow}
            className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1B4332]">
                  Convert RFQ to Pi Escrow
                </p>
                <h3 id="rfq-escrow-modal-title" className="text-lg font-bold text-[#18221D]">
                  {convertTarget.quote.cropName} · {convertTarget.quote.farmName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="p-1.5 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
                aria-label="Close RFQ escrow modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3.5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg">
              <div>
                <div className="text-[11px] text-[#4A5A52]">Volume</div>
                <div className="font-mono text-sm font-semibold text-[#18221D] tabular-nums">
                  {convertTarget.quote.quantityKg.toLocaleString()} kg
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#4A5A52]">Agreed Rate</div>
                <div className="font-mono text-sm font-semibold text-[#B45309] tabular-nums">
                  {convertTarget.quote.unitPricePi.toFixed(2)} π/kg
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#4A5A52]">Escrow Total</div>
                <div className="font-mono text-sm font-bold text-[#18221D] tabular-nums">
                  {convertTotalPi.toFixed(2)} π
                </div>
                {convertFeePi > 0 && (
                  <div className="font-mono text-[10px] text-[#4A5A52] tabular-nums">
                    {convertCommodityPi.toFixed(2)} π + {convertFeePi.toFixed(2)} π freight
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {convertTarget.quote.logisticsMode === 'local_distributor' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#18221D] mb-1">
                      Assigned Local Distributor
                    </label>
                    <select
                      value={selectedDistributorId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedDistributorId(nextId);
                        if (typeof convertTarget.quote.deliveryFeePi !== 'number') {
                          const dist = distributors.find((d) => d.id === nextId);
                          const suggested =
                            dist &&
                            typeof dist.deliveryFeePerKgPi === 'number' &&
                            dist.deliveryFeePerKgPi > 0
                              ? roundPi(dist.deliveryFeePerKgPi * convertTarget.quote.quantityKg)
                              : 0;
                          setConvertDeliveryFeePi(suggested.toFixed(2));
                        }
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                    >
                      {distributors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.businessName} · {d.region}
                          {typeof d.deliveryFeePerKgPi === 'number' && d.deliveryFeePerKgPi > 0
                            ? ` (${d.deliveryFeePerKgPi.toFixed(2)} π/kg)`
                            : ''}
                        </option>
                      ))}
                      <option value="">Standard Corridor Logistics</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Distributor Freight Fee (π)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={typeof convertTarget.quote.deliveryFeePi === 'number'}
                        value={
                          typeof convertTarget.quote.deliveryFeePi === 'number'
                            ? roundPi(convertTarget.quote.deliveryFeePi).toFixed(2)
                            : convertDeliveryFeePi
                        }
                        onChange={(e) => setConvertDeliveryFeePi(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] disabled:bg-[#F3F4F6]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#18221D] mb-1">
                        Milestone Schedule
                      </label>
                      <select
                        disabled={Boolean(convertTarget.quote.milestonePlan)}
                        value={convertMilestonePlan}
                        onChange={(e) =>
                          setConvertMilestonePlan(e.target.value as MilestonePlan)
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332] disabled:bg-[#F3F4F6]"
                      >
                        <option value="full_on_delivery">100% on Delivery</option>
                        <option value="split_30_70">30% Dispatch / 70% Delivery</option>
                        <option value="split_50_50">50% Dispatch / 50% Delivery</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#18221D] mb-1">
                  Delivery Region / Terminal Hub
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={deliveryRegion}
                  onChange={(e) => setDeliveryRegion(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18221D] mb-1">
                    Delivery Postal / Digital Address
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={deliveryGhanaPostGps}
                    onChange={(e) => setDeliveryGhanaPostGps(e.target.value)}
                    placeholder="e.g. GA-183-8164"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18221D] mb-1">
                    Google Plus Code (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={deliveryPlusCode}
                    onChange={(e) => setDeliveryPlusCode(e.target.value)}
                    placeholder="e.g. 6CQ4HPX7+2G"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18221D] mb-1">
                    Landmark / Receiving Gate
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={deliveryLandmark}
                    onChange={(e) => setDeliveryLandmark(e.target.value)}
                    placeholder="e.g. Gate 3 Cold Room"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18221D] mb-1">
                    Shipment Batch ID (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={shipmentBatchId}
                    onChange={(e) => setShipmentBatchId(e.target.value.toUpperCase())}
                    placeholder="e.g. BATCH-WEST-01"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>
            </div>

            {!hasPiSession && (
              <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-xs text-[#92400E]">
                <span className="font-semibold">Pi-Only Payment Gate:</span> Connect your Pi Network account before creating a wholesale Pi escrow contract.
              </div>
            )}

            {chatError && (
              <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
                {chatError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E5DF]">
              <button
                type="button"
                onClick={() => setConvertTarget(null)}
                className="px-4 py-2 text-xs font-medium text-[#4A5A52] hover:text-[#18221D]"
              >
                Cancel
              </button>
              {!hasPiSession ? (
                <button
                  type="button"
                  onClick={() => {
                    setConvertTarget(null);
                    onOpenAccount();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#B45309] text-white rounded-lg hover:bg-[#92400E]"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Connect Pi Account to Lock Escrow</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={convertingEscrow}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {convertingEscrow
                      ? 'Creating Escrow...'
                      : `Create Escrow & Open Pi Checkout (${convertTotalPi.toFixed(2)} π)`}
                  </span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
