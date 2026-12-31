import React, { useEffect, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileCheck2,
  FileText,
  Flag,
  MapPin,
  MessageSquare,
  Minus,
  Pencil,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import { getMarketplaceSectionLabel, HarvestListing } from '../types';
import { ResilientImage } from '../lib/catalogImages';
import { buildMapDirectionsHref } from '../lib/locators';
import { formatFileSize, isSafeUploadUrl } from '../lib/mediaUpload';

interface LotDetailDrawerProps {
  listing: HarvestListing | null;
  canEdit?: boolean;
  onClose: () => void;
  onAddToManifest: (listing: HarvestListing, quantityKg: number) => void;
  onEditLot?: (listing: HarvestListing) => void;
  onMessageFarmer?: (listing: HarvestListing) => void;
  onRequestRfq?: (listing: HarvestListing, quantityKg: number) => void;
  onShareLot?: (listing: HarvestListing) => void;
  onReportLot?: (listing: HarvestListing) => void;
}

export const LotDetailDrawer: React.FC<LotDetailDrawerProps> = ({
  listing,
  canEdit = false,
  onClose,
  onAddToManifest,
  onEditLot,
  onMessageFarmer,
  onRequestRfq,
  onShareLot,
  onReportLot,
}) => {
  const [quantityKg, setQuantityKg] = useState(0);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);

  useEffect(() => {
    if (listing) {
      const soldOut = listing.status === 'sold_out' || listing.availableKg <= 0;
      setQuantityKg(soldOut ? 0 : Math.min(listing.availableKg, listing.moqKg));
      setSelectedPhotoIdx(0);
    }
  }, [listing]);

  if (!listing) return null;

  const uploadedPhotos = (listing.harvestPhotos || []).filter((p) => isSafeUploadUrl(p.url));
  const inspectionDocs = (listing.inspectionDocs || []).filter((d) => isSafeUploadUrl(d.url));
  const activePhotoUrl = uploadedPhotos[selectedPhotoIdx]?.url;

  const isSoldOut = listing.status === 'sold_out' || listing.availableKg <= 0;
  const effectiveMin = isSoldOut ? 0 : Math.min(listing.moqKg, listing.availableKg);
  const step = listing.moqKg < 25 ? 1 : Math.max(50, Math.round(listing.moqKg / 5));
  const clampedQty = isSoldOut
    ? 0
    : Math.max(effectiveMin, Math.min(listing.availableKg, quantityKg || effectiveMin));
  const lineTotalPi = clampedQty * listing.pricePerKgPi;
  const hasGps =
    typeof listing.latitude === 'number' && typeof listing.longitude === 'number';
  const directionsHref = buildMapDirectionsHref({
    latitude: listing.latitude,
    longitude: listing.longitude,
    plusCode: listing.plusCode,
    ghanaPostGps: listing.ghanaPostGps,
    landmark: listing.landmark,
    region: listing.region,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#18221D]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lot-drawer-title"
    >
      <div className="bg-white w-full max-w-lg h-full flex flex-col border-l border-[#E2E5DF] shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF]">
          <span className="text-xs font-medium text-[#4A5A52]">
            {getMarketplaceSectionLabel(listing.category)} · {listing.category} · {listing.qualityGrade}
          </span>
          <div className="flex items-center gap-1">
            {canEdit && onEditLot && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditLot(listing);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B4332] hover:bg-[#F0FDF4] rounded-lg"
                aria-label="Edit this listing"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
            {onShareLot && (
              <button
                type="button"
                onClick={() => onShareLot(listing)}
                className="p-2 text-[#4A5A52] hover:text-[#1B4332] rounded-lg"
                aria-label="Share harvest listing"
                title="Share listing"
              >
                <Share2 className="w-4 h-4" />
              </button>
            )}
            {onReportLot && !canEdit && (
              <button
                type="button"
                onClick={() => onReportLot(listing)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4A5A52] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors"
                aria-label="Report listing"
                title="Report listing"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report Listing</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
              aria-label="Close lot detail"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-2.5">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#ECEEE8]">
              <ResilientImage
                imageKey={listing.imageKey}
                photoUrl={activePhotoUrl}
                alt={`${listing.cropName} from ${listing.farmName}`}
                className="w-full h-full object-cover"
              />
              {uploadedPhotos.length > 0 && (
                <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-[#18221D]/75 text-white rounded-md">
                  <Camera className="w-3 h-3" />
                  <span>
                    Photo {selectedPhotoIdx + 1} of {uploadedPhotos.length}
                  </span>
                </span>
              )}
            </div>

            {uploadedPhotos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {uploadedPhotos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`w-16 h-12 rounded-md overflow-hidden border-2 shrink-0 transition-colors ${
                      selectedPhotoIdx === idx
                        ? 'border-[#1B4332]'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                    aria-label={`View harvest photo ${idx + 1}`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.name}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs text-[#4A5A52]">
              {listing.farmName} · {listing.region} · Harvest {listing.harvestDate}
            </p>
            <h2 id="lot-drawer-title" className="text-2xl font-bold text-[#18221D]">
              {listing.cropName}
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-4 py-4 border-y border-[#E2E5DF]">
            <div>
              <div className="text-xs text-[#4A5A52] mb-1">Unit Price</div>
              <div className="font-mono text-base font-semibold text-[#B45309] tabular-nums">
                {listing.pricePerKgPi.toFixed(2)} π/kg
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5A52] mb-1">Min Order</div>
              <div className="font-mono text-base font-semibold text-[#18221D] tabular-nums">
                {listing.moqKg.toLocaleString()} kg
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5A52] mb-1">Available</div>
              <div
                className={`font-mono text-base font-semibold tabular-nums ${
                  isSoldOut ? 'text-[#B91C1C]' : 'text-[#18221D]'
                }`}
              >
                {isSoldOut ? 'Sold Out (0 kg)' : `${listing.availableKg.toLocaleString()} kg`}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#18221D]">
              Grading &amp; Packaging Specifications
            </h3>
            <p className="text-sm text-[#4A5A52] leading-relaxed">
              {listing.packagingNotes ||
                'Standard wholesale palletization with moisture and weight inspection at farm dispatch.'}
            </p>
          </div>

          {inspectionDocs.length > 0 && (
            <div className="p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
                <FileCheck2 className="w-4 h-4" />
                <span>Moisture, Lab &amp; Quality Certificates ({inspectionDocs.length})</span>
              </div>
              <div className="space-y-1.5">
                {inspectionDocs.map((docItem) => (
                  <a
                    key={docItem.id}
                    href={docItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-[#D4D8D0] rounded-lg hover:border-[#1B4332] transition-colors text-xs"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0 text-[#18221D] font-medium">
                      <FileText className="w-3.5 h-3.5 text-[#1B4332] shrink-0" />
                      <span className="truncate">{docItem.name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#4A5A52] shrink-0 font-mono">
                      <span>{formatFileSize(docItem.sizeBytes)}</span>
                      <ExternalLink className="w-3 h-3 text-[#1B4332]" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18221D]">
                <MapPin className="w-3.5 h-3.5 text-[#1B4332]" />
                <span>
                  {listing.category === 'Farm Inputs'
                    ? 'Agro-Input Depot Locator'
                    : listing.category === 'Finished Products'
                    ? 'Processor Pickup Locator'
                    : 'Farm-Gate Pickup Locator'}
                </span>
              </div>
              <a
                href={directionsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4332] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Open Directions</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <div className="text-[#4A5A52]">Postal / Digital Address</div>
                <div className="font-mono font-semibold text-[#18221D] tabular-nums mt-0.5">
                  {listing.ghanaPostGps || 'Not listed'}
                </div>
              </div>
              <div>
                <div className="text-[#4A5A52]">Google Plus Code</div>
                <div className="font-mono font-medium text-[#18221D] tabular-nums mt-0.5">
                  {listing.plusCode || '—'}
                </div>
              </div>
              {listing.landmark && (
                <div className="col-span-2">
                  <div className="text-[#4A5A52]">Nearest Landmark / Loading Gate</div>
                  <div className="text-[#18221D] mt-0.5">{listing.landmark}</div>
                </div>
              )}
              {hasGps && (
                <div className="col-span-2">
                  <div className="text-[#4A5A52]">GPS Coordinates</div>
                  <div className="font-mono text-[#18221D] tabular-nums mt-0.5">
                    {listing.latitude!.toFixed(5)}, {listing.longitude!.toFixed(5)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-[#E2E5DF] bg-[#F8F8F6] space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A5A52] mb-1">
                Order Volume (kg)
              </label>
              <div className="inline-flex items-center border border-[#D4D8D0] rounded-lg bg-white">
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => setQuantityKg(Math.max(effectiveMin, clampedQty - step))}
                  className="p-2.5 text-[#4A5A52] hover:text-[#18221D] disabled:opacity-40"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  disabled={isSoldOut}
                  min={effectiveMin}
                  max={listing.availableKg}
                  value={clampedQty}
                  onChange={(e) => setQuantityKg(Number(e.target.value))}
                  className="w-24 text-center text-sm font-mono tabular-nums focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => setQuantityKg(Math.min(listing.availableKg, clampedQty + step))}
                  className="p-2.5 text-[#4A5A52] hover:text-[#18221D] disabled:opacity-40"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-[#4A5A52] mb-1">Lot Subtotal</div>
              <div className="font-mono text-xl font-bold text-[#18221D] tabular-nums">
                {lineTotalPi.toFixed(2)} π
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
            {onMessageFarmer && (
              <button
                type="button"
                onClick={() => {
                  onMessageFarmer(listing);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 py-3 px-4 bg-white border border-[#D4D8D0] text-[#18221D] text-sm font-medium rounded-lg hover:border-[#1B4332] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-4 h-4 text-[#1B4332]" />
                <span>Chat Producer</span>
              </button>
            )}
            {onRequestRfq && !canEdit && !isSoldOut && (
              <button
                type="button"
                onClick={() => {
                  onRequestRfq(listing, clampedQty);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 py-3 px-4 bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] text-sm font-semibold rounded-lg hover:border-[#B45309] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Make Offer / RFQ</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSoldOut || clampedQty <= 0}
              onClick={() => {
                onAddToManifest(listing, clampedQty);
                onClose();
              }}
              className="flex-1 py-3 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isSoldOut ? 'Lot Sold Out' : 'Add to Order Manifest'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
