import React, { useMemo, useState } from 'react';
import { Check, Copy, Crosshair, ExternalLink, Flag, LayoutGrid, Map as MapIcon, MapPin, MessageSquare, QrCode, Search, ShieldCheck, Star } from 'lucide-react';
import {
  buildMapDirectionsHref,
  captureDeviceGps,
  decodeGhanaPostRegion,
  GeoPoint,
  haversineDistanceKm,
  resolveReferencePoint,
} from '../lib/locators';
import { ParsedQrLocator } from '../lib/qrPayload';
import { getDistributorReviewsForPartner, summarizeDistributorRatings } from '../lib/reviews';
import { DistributorReview, PartnerType, Producer, UserProfile } from '../types';
import { DistributorReviewsModal } from './DistributorReviewsModal';
import { PartnerMapView } from './PartnerMapView';
import { PartnerQrModal } from './PartnerQrModal';
import { QrScannerModal } from './QrScannerModal';

interface LocatorDirectorySectionProps {
  partners: Producer[];
  userProfile: UserProfile | null;
  mapsApiKey: string;
  reviews?: DistributorReview[];
  onOpenRegister: () => void;
  onStartChat?: (partner: Producer) => void;
  onReportPartner?: (partner: Producer) => void;
}

const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  farmer: 'Farmer / Producer',
  distributor: 'Local Distributor',
  buyer: 'Wholesale Buyer / Trader',
};

export const LocatorDirectorySection: React.FC<LocatorDirectorySectionProps> = ({
  partners,
  userProfile,
  mapsApiKey,
  reviews = [],
  onOpenRegister,
  onStartChat,
  onReportPartner,
}) => {
  const [partnerFilter, setPartnerFilter] = useState<'all' | PartnerType>('all');
  const [selectedRegion, setSelectedRegion] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [locatorQuery, setLocatorQuery] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [referenceCoords, setReferenceCoords] = useState<GeoPoint | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrPartner, setQrPartner] = useState<Producer | null>(null);
  const [reviewsPartner, setReviewsPartner] = useState<Producer | null>(null);
  const [distanceToolsOpen, setDistanceToolsOpen] = useState(false);

  const availableRegions = useMemo(() => {
    const regionSet = new Set<string>();
    for (const partner of partners) {
      if (partner.region?.trim()) {
        regionSet.add(partner.region.trim());
      }
    }
    return Array.from(regionSet).sort((a, b) => a.localeCompare(b));
  }, [partners]);

  const activeUserPoint: GeoPoint | null = useMemo(() => {
    if (referenceCoords) return referenceCoords;
    if (
      typeof userProfile?.latitude === 'number' &&
      typeof userProfile?.longitude === 'number'
    ) {
      return {
        latitude: userProfile.latitude,
        longitude: userProfile.longitude,
      };
    }
    if (userProfile?.ghanaPostGps) {
      return decodeGhanaPostRegion(userProfile.ghanaPostGps)?.center || null;
    }
    return null;
  }, [referenceCoords, userProfile]);

  const handleApplyReference = (e: React.FormEvent) => {
    e.preventDefault();
    setGpsNotice(null);
    const resolved = resolveReferencePoint(referenceInput);
    if (!resolved) {
      setGpsNotice(
        'Enter coordinates (e.g. 51.9244, 4.4777) or a supported digital address code (e.g. GA-183-8164).'
      );
      return;
    }
    setReferenceCoords(resolved);
    const regionDecoded = decodeGhanaPostRegion(referenceInput);
    setGpsNotice(
      regionDecoded
        ? `Sorting distances from ${referenceInput.toUpperCase()} (${regionDecoded.region}).`
        : `Sorting distances from ${resolved.latitude}, ${resolved.longitude}.`
    );
  };

  const handleUseMyGps = async () => {
    setGpsNotice(null);
    setGpsBusy(true);
    try {
      const point = await captureDeviceGps();
      setReferenceCoords(point);
      setReferenceInput(`${point.latitude}, ${point.longitude}`);
      setGpsNotice(`Distance active from your GPS (${point.latitude}, ${point.longitude}).`);
    } catch (err) {
      setGpsNotice(err instanceof Error ? err.message : 'Unable to access GPS.');
    } finally {
      setGpsBusy(false);
    }
  };

  const enrichedPartners = useMemo(() => {
    const q = locatorQuery.trim().toLowerCase();

    return partners
      .filter((partner) => {
        if (partnerFilter !== 'all' && partner.partnerType !== partnerFilter) {
          return false;
        }
        if (selectedRegion !== 'All' && partner.region.trim() !== selectedRegion) {
          return false;
        }
        if (!q) return true;
        return (
          partner.id.toLowerCase().includes(q) ||
          partner.businessName.toLowerCase().includes(q) ||
          partner.region.toLowerCase().includes(q) ||
          partner.specialty.toLowerCase().includes(q) ||
          (partner.ghanaPostGps || '').toLowerCase().includes(q) ||
          (partner.plusCode || '').toLowerCase().includes(q) ||
          (partner.what3words || '').toLowerCase().includes(q) ||
          (partner.landmark || '').toLowerCase().includes(q)
        );
      })
      .map((partner) => {
        let partnerPoint: GeoPoint | null = null;
        if (
          typeof partner.latitude === 'number' &&
          typeof partner.longitude === 'number'
        ) {
          partnerPoint = {
            latitude: partner.latitude,
            longitude: partner.longitude,
          };
        } else if (partner.ghanaPostGps) {
          partnerPoint = decodeGhanaPostRegion(partner.ghanaPostGps)?.center || null;
        }

        const distanceKm =
          activeUserPoint && partnerPoint
            ? haversineDistanceKm(activeUserPoint, partnerPoint)
            : null;

        return { partner, partnerPoint, distanceKm };
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return a.partner.businessName.localeCompare(b.partner.businessName);
      });
  }, [partners, partnerFilter, selectedRegion, locatorQuery, activeUserPoint]);

  const handleCopyLocator = async (partner: Producer) => {
    const lines = [
      partner.businessName,
      partner.ghanaPostGps ? `Postal / Digital Code: ${partner.ghanaPostGps}` : '',
      partner.plusCode ? `Plus Code: ${partner.plusCode}` : '',
      partner.what3words ? `what3words: ${partner.what3words}` : '',
      partner.landmark ? `Landmark: ${partner.landmark}` : '',
      typeof partner.latitude === 'number' && typeof partner.longitude === 'number'
        ? `GPS: ${partner.latitude}, ${partner.longitude}`
        : '',
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join(' | '));
      setCopiedId(partner.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === partner.id ? null : prev));
      }, 2000);
    } catch {
      // Fallback silent if clipboard unavailable
    }
  };

  return (
    <section id="network" className="py-8 md:py-10 bg-white">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#4A5A52] mb-1">
              Verified Global Directory · Postal Codes · GPS
            </p>
            <h2 className="text-2xl font-bold text-[#18221D]">
              Locate Farmers, Buyers &amp; Distributors
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F2EE] rounded-lg">
              {(
                [
                  ['all', 'All'],
                  ['farmer', 'Farmers'],
                  ['buyer', 'Buyers'],
                  ['distributor', 'Distributors'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPartnerFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    partnerFilter === key
                      ? 'bg-white text-[#18221D] shadow-sm'
                      : 'text-[#4A5A52] hover:text-[#18221D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setViewMode((prev) => (prev === 'list' ? 'map' : 'list'))}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'map'
                  ? 'bg-[#1B4332] border-[#1B4332] text-white hover:bg-[#2D6A4F]'
                  : 'bg-white border-[#D4D8D0] text-[#18221D] hover:border-[#1B4332]'
              }`}
            >
              {viewMode === 'map' ? (
                <>
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>List View</span>
                </>
              ) : (
                <>
                  <MapIcon className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span>Map View</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Streamlined Search + Region + Collapsible Distance/QR Row */}
        <div className="bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={locatorQuery}
                onChange={(e) => setLocatorQuery(e.target.value)}
                placeholder="Search farm, distributor, country, or postal code..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              aria-label="Filter partners by region"
              className="sm:w-48 px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg text-[#18221D] focus:outline-none focus:border-[#1B4332]"
            >
              <option value="All">All Regions</option>
              {availableRegions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setDistanceToolsOpen((prev) => !prev)}
              aria-expanded={distanceToolsOpen}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                distanceToolsOpen || Boolean(referenceCoords)
                  ? 'bg-[#F0FDF4] border-[#1B4332]/40 text-[#1B4332]'
                  : 'bg-white border-[#D4D8D0] text-[#18221D] hover:border-[#1B4332]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{referenceCoords ? 'Distance Active' : 'Distance & QR'}</span>
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 text-[#1B4332]" />
              <span>Scan QR</span>
            </button>
          </div>

          {(distanceToolsOpen || gpsNotice) && (
            <form
              onSubmit={handleApplyReference}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2.5 border-t border-[#E2E5DF]"
            >
              <div className="flex-1 relative">
                <MapPin className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={referenceInput}
                  onChange={(e) => setReferenceInput(e.target.value)}
                  placeholder="Reference Postal/Digital code or lat, lng (e.g. GA-183-8164)"
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              <button
                type="submit"
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium bg-white border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] whitespace-nowrap shrink-0"
              >
                Sort by Distance
              </button>

              <button
                type="button"
                disabled={gpsBusy}
                onClick={handleUseMyGps}
                className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{gpsBusy ? 'Locating...' : 'Use My GPS'}</span>
              </button>
            </form>
          )}

          {gpsNotice && (
            <div className="text-xs text-[#1B4332]">{gpsNotice}</div>
          )}
        </div>

        {/* Partner Directory View (Map or Cards) */}
        {viewMode === 'map' ? (
          <PartnerMapView
            apiKey={mapsApiKey}
            items={enrichedPartners.map(({ partner, distanceKm }) => ({
              partner,
              distanceKm,
            }))}
            selectedRegion={selectedRegion}
            reviews={reviews}
            onShowQr={setQrPartner}
            onShowReviews={setReviewsPartner}
          />
        ) : enrichedPartners.length === 0 ? (
          <div className="bg-white border border-[#E2E5DF] rounded-2xl p-10 text-center space-y-3">
            <h3 className="text-base font-semibold text-[#18221D]">
              No matching farmers, buyers, or distributors found
            </h3>
            <p className="text-sm text-[#4A5A52]">
              Try searching another country, postal/digital code, Plus Code, or landmark, or publish your own business locator.
            </p>
            <button
              type="button"
              onClick={onOpenRegister}
              className="min-h-[40px] px-4 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors"
            >
              Publish My Business Locator
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {enrichedPartners.map(({ partner, distanceKm }) => {
              const mapsHref = buildMapDirectionsHref({
                latitude: partner.latitude,
                longitude: partner.longitude,
                plusCode: partner.plusCode,
                ghanaPostGps: partner.ghanaPostGps,
                landmark: partner.landmark,
                region: partner.region,
              });

              return (
                <div
                  key={partner.id}
                  className="p-6 bg-white border border-[#E2E5DF] rounded-2xl flex flex-col justify-between space-y-4 hover:border-[#1B4332]/40 hover:shadow-[0_14px_34px_-16px_rgba(24,34,29,0.14)] transition-all duration-200"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 text-xs text-[#4A5A52]">
                      <span>
                        {PARTNER_TYPE_LABELS[partner.partnerType]} · {partner.region}
                      </span>
                      {distanceKm !== null && (
                        <span className="font-mono font-semibold text-[#1B4332] tabular-nums whitespace-nowrap">
                          {distanceKm < 1
                            ? `${Math.round(distanceKm * 1000)} m away`
                            : `${distanceKm.toFixed(1)} km away`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-lg font-semibold text-[#18221D]">
                        {partner.businessName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                          partner.verificationStatus === 'verified'
                            ? 'text-[#15803D]'
                            : partner.verificationStatus === 'rejected'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {partner.verificationStatus === 'verified' && (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {partner.verificationStatus === 'verified'
                            ? 'Verified Partner'
                            : partner.verificationStatus === 'rejected'
                            ? 'KYC Rejected'
                            : 'KYC Pending'}
                        </span>
                      </span>
                    </div>
                    <p className="text-sm text-[#4A5A52]">{partner.specialty}</p>
                    {partner.partnerType === 'distributor' &&
                      typeof partner.deliveryFeePerKgPi === 'number' &&
                      partner.deliveryFeePerKgPi > 0 && (
                        <div className="text-xs font-mono font-semibold text-[#1B4332] tabular-nums">
                          Freight Tariff: {partner.deliveryFeePerKgPi.toFixed(2)} π/kg (Pi A2U)
                        </div>
                      )}
                    {partner.partnerType === 'distributor' && (() => {
                      const summary = summarizeDistributorRatings(
                        getDistributorReviewsForPartner(partner, reviews)
                      );
                      return (
                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="inline-flex items-center gap-1.5">
                            <Star
                              className={`w-3.5 h-3.5 ${
                                summary.averageRating !== null
                                  ? 'fill-[#B45309] text-[#B45309]'
                                  : 'text-[#9CA3AF]'
                              }`}
                            />
                            {summary.averageRating !== null ? (
                              <span className="font-mono font-semibold text-[#18221D] tabular-nums">
                                {summary.averageRating.toFixed(1)} / 5
                              </span>
                            ) : (
                              <span className="text-[#6B7280]">No delivery ratings yet</span>
                            )}
                            {summary.reviewCount > 0 && (
                              <span className="text-[#4A5A52] tabular-nums">
                                · {summary.reviewCount}{' '}
                                {summary.reviewCount === 1 ? 'farmer review' : 'farmer reviews'}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setReviewsPartner(partner)}
                            className="font-medium text-[#1B4332] hover:underline whitespace-nowrap"
                          >
                            {summary.reviewCount > 0 ? 'Read Reviews' : 'View Rating Profile'}
                          </button>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Digital Address & Locator Block */}
                  <div className="bg-[#F8F8F6] rounded-xl p-3.5 space-y-2 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-[#6B7280] block">Postal / Digital Address</span>
                        <span className="font-mono font-semibold text-[#18221D]">
                          {partner.ghanaPostGps || 'Pending digital code'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7280] block">Plus Code / what3words</span>
                        <span className="font-mono text-[#18221D]">
                          {partner.plusCode || partner.what3words || '—'}
                        </span>
                      </div>
                    </div>

                    {(partner.landmark ||
                      (typeof partner.latitude === 'number' &&
                        typeof partner.longitude === 'number')) && (
                      <div className="pt-2 border-t border-[#E2E5DF]/70 flex flex-wrap items-center justify-between gap-2 text-[#4A5A52]">
                        <span>{partner.landmark || partner.region}</span>
                        {typeof partner.latitude === 'number' &&
                          typeof partner.longitude === 'number' && (
                            <span className="font-mono tabular-nums text-[11px]">
                              {partner.latitude.toFixed(4)}, {partner.longitude.toFixed(4)}
                            </span>
                          )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E5DF] text-xs">
                    <div className="flex items-center gap-4 text-[#4A5A52]">
                      <span className="font-mono tabular-nums">
                        {partner.capacityTonsPerMonth} tons/mo
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {partner.deliveryRadiusKm} km radius
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onStartChat && (
                        <button
                          type="button"
                          onClick={() => onStartChat(partner)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] hover:bg-white transition-colors whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#1B4332]" />
                          <span>Chat</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setQrPartner(partner)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] hover:bg-white transition-colors whitespace-nowrap"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>QR Pass</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyLocator(partner)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded-lg hover:border-[#1B4332] hover:bg-white transition-colors whitespace-nowrap"
                      >
                        {copiedId === partner.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1B4332]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Locator</span>
                          </>
                        )}
                      </button>

                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors whitespace-nowrap"
                      >
                        <span>Directions</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      {onReportPartner && partner.ownerId !== userProfile?.uid && (
                        <button
                          type="button"
                          onClick={() => onReportPartner(partner)}
                          aria-label={`Report ${partner.businessName}`}
                          title="Report partner"
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#4A5A52] hover:text-[#B91C1C] bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg hover:border-[#FECACA] hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Report Partner</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Locate Partner or Address by QR"
        subtitle="Scan any Agric on Pi Partner Pass or digital address QR code to filter the directory or calculate distance."
        partners={partners}
        onDetected={(result: ParsedQrLocator) => {
          if (result.matchedPartner) {
            setPartnerFilter('all');
            setSelectedRegion('All');
            setLocatorQuery(result.matchedPartner.businessName);
            setGpsNotice(`Located partner from QR: ${result.matchedPartner.businessName} (${result.matchedPartner.id}).`);
          } else if (result.ghanaPostGps) {
            setLocatorQuery(result.ghanaPostGps);
            const pt = resolveReferencePoint(result.ghanaPostGps);
            if (pt) {
              setReferenceCoords(pt);
              setReferenceInput(result.ghanaPostGps);
            }
            setGpsNotice(`Filtered & sorted by scanned postal/digital address: ${result.ghanaPostGps}.`);
          } else if (typeof result.latitude === 'number' && typeof result.longitude === 'number') {
            setReferenceCoords({ latitude: result.latitude, longitude: result.longitude });
            setReferenceInput(`${result.latitude}, ${result.longitude}`);
            setGpsNotice(`Sorted partners by distance from scanned GPS (${result.latitude}, ${result.longitude}).`);
          } else {
            setLocatorQuery(result.plusCode || result.what3words || result.partnerId || '');
            setGpsNotice(`Applied scanned locator: ${result.summary}.`);
          }
        }}
      />

      <PartnerQrModal
        partner={qrPartner}
        onClose={() => setQrPartner(null)}
      />

      <DistributorReviewsModal
        partner={reviewsPartner}
        reviews={
          reviewsPartner ? getDistributorReviewsForPartner(reviewsPartner, reviews) : []
        }
        onClose={() => setReviewsPartner(null)}
      />
    </section>
  );
};
