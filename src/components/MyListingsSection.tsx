import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { ResilientImage } from '../lib/catalogImages';
import { getMarketplaceSectionLabel, HarvestListing, ListingStatus } from '../types';

interface MyListingsSectionProps {
  listings: HarvestListing[];
  isSignedIn: boolean;
  onBackToMarketplace: () => void;
  onOpenPublish: () => void;
  onEditListing: (listing: HarvestListing) => void;
  onQuickUpdateListing: (
    listing: HarvestListing,
    patch: { pricePerKgPi?: number; availableKg?: number; status?: ListingStatus }
  ) => Promise<void>;
  onDeleteListing: (listing: HarvestListing) => Promise<void>;
  onOpenAccount: () => void;
}

type StatusFilter = 'all' | ListingStatus;

const STATUS_LABELS: Record<ListingStatus, string> = {
  active: 'Active on Exchange',
  paused: 'Paused (Hidden)',
  sold_out: 'Sold Out',
};

const STATUS_TEXT_COLORS: Record<ListingStatus, string> = {
  active: 'text-[#1B4332]',
  paused: 'text-[#B45309]',
  sold_out: 'text-[#B91C1C]',
};

export const MyListingsSection: React.FC<MyListingsSectionProps> = ({
  listings,
  isSignedIn,
  onBackToMarketplace,
  onOpenPublish,
  onEditListing,
  onQuickUpdateListing,
  onDeleteListing,
  onOpenAccount,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [drafts, setDrafts] = useState<
    Record<string, { price: string; available: string; basePrice: string; baseAvailable: string }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<
        string,
        { price: string; available: string; basePrice: string; baseAvailable: string }
      > = {};
      for (const lot of listings) {
        const existing = prev[lot.id];
        const savedPrice = String(lot.pricePerKgPi);
        const savedAvail = String(lot.availableKg);
        if (existing) {
          next[lot.id] = {
            price: existing.price === existing.basePrice ? savedPrice : existing.price,
            available:
              existing.available === existing.baseAvailable ? savedAvail : existing.available,
            basePrice: savedPrice,
            baseAvailable: savedAvail,
          };
        } else {
          next[lot.id] = {
            price: savedPrice,
            available: savedAvail,
            basePrice: savedPrice,
            baseAvailable: savedAvail,
          };
        }
      }
      return next;
    });
  }, [listings]);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let soldOut = 0;
    let totalAvailableKg = 0;
    for (const item of listings) {
      if (item.status === 'active') active += 1;
      else if (item.status === 'paused') paused += 1;
      else if (item.status === 'sold_out') soldOut += 1;
      totalAvailableKg += Math.max(0, item.availableKg);
    }
    return {
      all: listings.length,
      active,
      paused,
      sold_out: soldOut,
      totalAvailableKg,
    };
  }, [listings]);

  const filteredListings = useMemo(() => {
    if (statusFilter === 'all') return listings;
    return listings.filter((item) => item.status === statusFilter);
  }, [listings, statusFilter]);

  const handleQuickSave = async (lot: HarvestListing) => {
    setRowError(null);
    const draft = drafts[lot.id] || {
      price: String(lot.pricePerKgPi),
      available: String(lot.availableKg),
    };
    const nextPrice = Number(draft.price);
    const nextAvailable = Number(draft.available);

    if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 100000) {
      setRowError({ id: lot.id, message: 'Price per kg must be between 0.01 and 100,000 Pi.' });
      return;
    }
    if (!Number.isFinite(nextAvailable) || nextAvailable < 0 || nextAvailable > 10000000) {
      setRowError({ id: lot.id, message: 'Remaining stock must be between 0 and 10,000,000 kg.' });
      return;
    }

    const roundedAvailable = Math.round(nextAvailable);
    const roundedPrice = Number(nextPrice.toFixed(4));
    const nextStatus: ListingStatus =
      lot.status === 'paused'
        ? 'paused'
        : roundedAvailable <= 0
        ? 'sold_out'
        : 'active';

    setBusyId(lot.id);
    try {
      await onQuickUpdateListing(lot, {
        pricePerKgPi: roundedPrice,
        availableKg: roundedAvailable,
        status: nextStatus,
      });
      setDrafts((prev) => ({
        ...prev,
        [lot.id]: {
          price: String(roundedPrice),
          available: String(roundedAvailable),
          basePrice: String(roundedPrice),
          baseAvailable: String(roundedAvailable),
        },
      }));
    } catch (err) {
      setRowError({
        id: lot.id,
        message: err instanceof Error ? err.message : 'Unable to save inventory update.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePause = async (lot: HarvestListing) => {
    setRowError(null);
    const draft = drafts[lot.id];
    const draftAvailNum = draft ? Math.round(Number(draft.available)) : lot.availableKg;
    const effectiveAvail = Number.isFinite(draftAvailNum) ? Math.max(0, draftAvailNum) : lot.availableKg;

    if (lot.status !== 'paused') {
      setBusyId(lot.id);
      try {
        await onQuickUpdateListing(lot, { status: 'paused' });
      } catch (err) {
        setRowError({
          id: lot.id,
          message: err instanceof Error ? err.message : 'Unable to pause listing.',
        });
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (effectiveAvail <= 0) {
      setRowError({
        id: lot.id,
        message: 'Increase remaining stock above 0 kg before resuming this listing.',
      });
      return;
    }

    setBusyId(lot.id);
    try {
      await onQuickUpdateListing(lot, {
        availableKg: effectiveAvail,
        status: 'active',
      });
      setDrafts((prev) => ({
        ...prev,
        [lot.id]: {
          price: prev[lot.id]?.price ?? String(lot.pricePerKgPi),
          available: String(effectiveAvail),
          basePrice: prev[lot.id]?.basePrice ?? String(lot.pricePerKgPi),
          baseAvailable: String(effectiveAvail),
        },
      }));
    } catch (err) {
      setRowError({
        id: lot.id,
        message: err instanceof Error ? err.message : 'Unable to resume listing.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (lot: HarvestListing) => {
    setRowError(null);
    setBusyId(lot.id);
    try {
      await onDeleteListing(lot);
      setConfirmDeleteId(null);
    } catch (err) {
      setRowError({
        id: lot.id,
        message: err instanceof Error ? err.message : 'Unable to remove listing.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E2E5DF]">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToMarketplace}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4332] hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Wholesale Exchange</span>
          </button>
          <h3 className="text-xl md:text-2xl font-bold text-[#18221D]">
            My Listings &amp; Inventory Control
          </h3>
          <p className="text-xs text-[#4A5A52]">
            Adjust Pi pricing, restock remaining tonnage, pause stock, or remove listings from the exchange.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={isSignedIn ? onOpenPublish : onOpenAccount}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>Publish New Lot</span>
          </button>
        </div>
      </div>

      {!isSignedIn ? (
        <div className="bg-white border border-[#E2E5DF] rounded-xl p-10 text-center space-y-3">
          <h4 className="text-base font-semibold text-[#18221D]">
            Sign in to manage your producer listings
          </h4>
          <p className="text-xs text-[#4A5A52] max-w-md mx-auto">
            Connect your Pi or Google producer account to publish harvest lots, update prices, pause inventory, or restock sold-out batches.
          </p>
          <button
            type="button"
            onClick={onOpenAccount}
            className="mt-1 px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
          >
            Sign In / Register
          </button>
        </div>
      ) : (
        <>
          {/* Typographic Portfolio Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 px-5 bg-white border border-[#E2E5DF] rounded-xl">
            <div>
              <div className="text-xs text-[#4A5A52]">Total Lots</div>
              <div className="font-mono text-xl font-bold text-[#18221D] tabular-nums mt-0.5">
                {counts.all}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5A52]">Active / Paused</div>
              <div className="font-mono text-xl font-bold text-[#1B4332] tabular-nums mt-0.5">
                {counts.active}{' '}
                <span className="text-sm font-medium text-[#B45309]">/ {counts.paused} paused</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5A52]">Sold Out</div>
              <div className="font-mono text-xl font-bold text-[#B91C1C] tabular-nums mt-0.5">
                {counts.sold_out}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5A52]">Total Stock Available</div>
              <div className="font-mono text-xl font-bold text-[#18221D] tabular-nums mt-0.5">
                {counts.totalAvailableKg.toLocaleString()} kg
              </div>
            </div>
          </div>

          {/* Interactive Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-[#ECEEE8] rounded-lg overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'All Lots', count: counts.all },
                  { id: 'active', label: 'Active', count: counts.active },
                  { id: 'paused', label: 'Paused', count: counts.paused },
                  { id: 'sold_out', label: 'Sold Out', count: counts.sold_out },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#18221D] shadow-sm'
                        : 'text-[#4A5A52] hover:text-[#18221D]'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Producer Listings List */}
          {filteredListings.length === 0 ? (
            <div className="bg-white border border-[#E2E5DF] rounded-xl p-10 text-center space-y-2">
              <h4 className="text-base font-semibold text-[#18221D]">
                {counts.all === 0
                  ? 'You have not published any harvest lots yet'
                  : 'No listings match this status filter'}
              </h4>
              <p className="text-xs text-[#4A5A52]">
                {counts.all === 0
                  ? 'Publish a Food, Finished Product, or Farm Input lot to manage pricing and stock here.'
                  : 'Switch status tabs above to view your other active, paused, or sold-out lots.'}
              </p>
              {counts.all === 0 && (
                <button
                  type="button"
                  onClick={onOpenPublish}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publish First Listing</span>
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-[#E2E5DF] rounded-xl divide-y divide-[#E2E5DF]">
              {filteredListings.map((lot) => {
                const draft = drafts[lot.id] || {
                  price: String(lot.pricePerKgPi),
                  available: String(lot.availableKg),
                };
                const priceChanged = Number(draft.price) !== lot.pricePerKgPi;
                const availChanged = Math.round(Number(draft.available)) !== lot.availableKg;
                const hasQuickChanges = priceChanged || availChanged;
                const isBusy = busyId === lot.id;
                const isConfirmingDelete = confirmDeleteId === lot.id;
                const errForRow = rowError?.id === lot.id ? rowError.message : null;

                return (
                  <div key={lot.id} className="p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Identity & Quiet Metadata */}
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-20 h-16 rounded-lg overflow-hidden bg-[#ECEEE8] shrink-0">
                          <ResilientImage
                            imageKey={lot.imageKey}
                            photoUrl={lot.harvestPhotos?.[0]?.url}
                            alt={lot.cropName}
                            className={`w-full h-full object-cover ${
                              lot.status !== 'active' ? 'opacity-65 grayscale-[30%]' : ''
                            }`}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className={`font-semibold ${STATUS_TEXT_COLORS[lot.status]}`}>
                              {STATUS_LABELS[lot.status]}
                            </span>
                            <span className="text-[#9CA3AF]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#4A5A52]">
                              {getMarketplaceSectionLabel(lot.category)} · {lot.category}
                            </span>
                            <span className="text-[#9CA3AF]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#4A5A52]">{lot.qualityGrade}</span>
                          </div>
                          <h4 className="text-base font-semibold text-[#18221D] truncate">
                            {lot.cropName}
                          </h4>
                          <p className="text-xs text-[#4A5A52]">
                            {lot.farmName} · {lot.region} · MOQ{' '}
                            <span className="font-mono tabular-nums">
                              {lot.moqKg.toLocaleString()} kg
                            </span>
                            {((lot.harvestPhotos?.length || 0) > 0 || (lot.inspectionDocs?.length || 0) > 0) && (
                              <span className="text-[#1B4332] font-medium">
                                {' '}·{' '}
                                {[
                                  lot.harvestPhotos?.length
                                    ? `${lot.harvestPhotos.length} photo${lot.harvestPhotos.length > 1 ? 's' : ''}`
                                    : '',
                                  lot.inspectionDocs?.length
                                    ? `${lot.inspectionDocs.length} lab cert${lot.inspectionDocs.length > 1 ? 's' : ''}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      {/* Inline Quick Price & Tonnage Controls + Action Buttons */}
                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Price (π/kg)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            max="100000"
                            disabled={isBusy}
                            value={draft.price}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [lot.id]: {
                                  price: e.target.value,
                                  available: prev[lot.id]?.available ?? String(lot.availableKg),
                                  basePrice: prev[lot.id]?.basePrice ?? String(lot.pricePerKgPi),
                                  baseAvailable:
                                    prev[lot.id]?.baseAvailable ?? String(lot.availableKg),
                                },
                              }))
                            }
                            aria-label={`Price per kg for ${lot.cropName}`}
                            className="w-24 px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#4A5A52] mb-1">
                            Stock (kg)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="10000000"
                            disabled={isBusy}
                            value={draft.available}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [lot.id]: {
                                  price: prev[lot.id]?.price ?? String(lot.pricePerKgPi),
                                  available: e.target.value,
                                  basePrice: prev[lot.id]?.basePrice ?? String(lot.pricePerKgPi),
                                  baseAvailable:
                                    prev[lot.id]?.baseAvailable ?? String(lot.availableKg),
                                },
                              }))
                            }
                            aria-label={`Remaining stock kg for ${lot.cropName}`}
                            className="w-28 px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={!hasQuickChanges || isBusy}
                          onClick={() => void handleQuickSave(lot)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-40 disabled:cursor-not-allowed min-h-[38px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onEditListing(lot)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] hover:bg-white transition-colors min-h-[38px]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        {lot.status !== 'sold_out' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePause(lot)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors min-h-[38px] ${
                              lot.status === 'paused'
                                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#1B4332] hover:bg-[#DCFCE7]'
                                : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309] hover:bg-[#FEF3C7]'
                            }`}
                          >
                            {lot.status === 'paused' ? (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                <span>Resume</span>
                              </>
                            ) : (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                <span>Pause</span>
                              </>
                            )}
                          </button>
                        )}

                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmDelete(lot)}
                              className="px-3 py-2 text-xs font-medium bg-[#B91C1C] text-white rounded-lg hover:bg-[#991B1B] transition-colors min-h-[38px]"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-2 text-xs font-medium text-[#4A5A52] hover:text-[#18221D] min-h-[38px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(lot.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] bg-white border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2] transition-colors min-h-[38px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {errForRow && (
                      <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                        {errForRow}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
