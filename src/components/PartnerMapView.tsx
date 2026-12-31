/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, QrCode, Star } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { buildMapDirectionsHref } from '../lib/locators';
import { getDistributorReviewsForPartner, summarizeDistributorRatings } from '../lib/reviews';
import { DistributorReview, PartnerType, Producer } from '../types';

export interface MappedPartnerItem {
  partner: Producer;
  distanceKm: number | null;
}

interface PartnerMapViewProps {
  apiKey: string;
  items: MappedPartnerItem[];
  selectedRegion: string;
  reviews?: DistributorReview[];
  onShowQr: (partner: Producer) => void;
  onShowReviews?: (partner: Producer) => void;
}

const WORLD_DEFAULT_CENTER = { lat: 20.0, lng: 10.0 };
const WORLD_DEFAULT_ZOOM = 2;

const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  farmer: 'Farmer / Producer',
  distributor: 'Local Distributor',
  buyer: 'Wholesale Buyer / Trader',
};

const PIN_STYLES: Record<
  PartnerType,
  { background: string; borderColor: string; glyphColor: string; glyphText: string }
> = {
  farmer: {
    background: '#1B4332',
    borderColor: '#143326',
    glyphColor: '#FFFFFF',
    glyphText: 'F',
  },
  distributor: {
    background: '#B45309',
    borderColor: '#92400E',
    glyphColor: '#FFFFFF',
    glyphText: 'D',
  },
  buyer: {
    background: '#1D4ED8',
    borderColor: '#1E40AF',
    glyphColor: '#FFFFFF',
    glyphText: 'B',
  },
};

function hasValidCoords(partner: Producer): partner is Producer & {
  latitude: number;
  longitude: number;
} {
  return (
    typeof partner.latitude === 'number' &&
    typeof partner.longitude === 'number' &&
    Number.isFinite(partner.latitude) &&
    Number.isFinite(partner.longitude) &&
    partner.latitude >= -90 &&
    partner.latitude <= 90 &&
    partner.longitude >= -180 &&
    partner.longitude <= 180
  );
}

const MapViewportFitter: React.FC<{
  partners: (Producer & { latitude: number; longitude: number })[];
  selectedRegion: string;
  focusedPartner: Producer | null;
}> = ({ partners, selectedRegion, focusedPartner }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    if (focusedPartner && hasValidCoords(focusedPartner)) {
      map.panTo({ lat: focusedPartner.latitude, lng: focusedPartner.longitude });
      const currentZoom = map.getZoom() ?? WORLD_DEFAULT_ZOOM;
      if (currentZoom < 12) {
        map.setZoom(12);
      }
      return;
    }

    if (partners.length === 0) {
      map.panTo(WORLD_DEFAULT_CENTER);
      map.setZoom(WORLD_DEFAULT_ZOOM);
      return;
    }

    if (partners.length === 1) {
      map.panTo({ lat: partners[0].latitude, lng: partners[0].longitude });
      map.setZoom(12);
      return;
    }

    if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      for (const p of partners) {
        bounds.extend({ lat: p.latitude, lng: p.longitude });
      }
      map.fitBounds(bounds, 64);
    }
  }, [map, partners, selectedRegion, focusedPartner]);

  return null;
};

interface PartnerAdvancedMarkerProps {
  partner: Producer & { latitude: number; longitude: number };
  zIndex: number;
  isSelected: boolean;
  onSelect: (
    partner: Producer,
    marker: google.maps.marker.AdvancedMarkerElement
  ) => void;
}

const PartnerAdvancedMarker: React.FC<PartnerAdvancedMarkerProps> = ({
  partner,
  zIndex,
  isSelected,
  onSelect,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pinStyle = PIN_STYLES[partner.partnerType] || PIN_STYLES.farmer;

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: partner.latitude, lng: partner.longitude }}
      title={`${partner.businessName} (${PARTNER_TYPE_LABELS[partner.partnerType]})`}
      zIndex={isSelected ? 1000 : zIndex}
      onClick={() => {
        if (marker) {
          onSelect(partner, marker);
        }
      }}
    >
      <Pin
        background={pinStyle.background}
        borderColor={isSelected ? '#18221D' : pinStyle.borderColor}
        glyphColor={pinStyle.glyphColor}
        glyphText={pinStyle.glyphText}
        scale={isSelected ? 1.2 : 1}
      />
    </AdvancedMarker>
  );
};

const MapsStatusAlert: React.FC = () => {
  const status = useApiLoadingStatus();
  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
        Unable to load Google Maps tiles. Verify your Maps API key permissions or retry shortly.
      </div>
    );
  }
  return null;
};

export const PartnerMapView: React.FC<PartnerMapViewProps> = ({
  apiKey,
  items,
  selectedRegion,
  reviews = [],
  onShowQr,
  onShowReviews,
}) => {
  const { locale } = useI18n();
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  const mappedItems = useMemo(() => {
    return items
      .filter(
        (
          item
        ): item is {
          partner: Producer & { latitude: number; longitude: number };
          distanceKm: number | null;
        } => hasValidCoords(item.partner)
      )
      .sort((a, b) => b.partner.latitude - a.partner.latitude);
  }, [items]);

  const unmappedCount = items.length - mappedItems.length;

  const selectedItem = useMemo(
    () => mappedItems.find((item) => item.partner.id === selectedPartnerId) || null,
    [mappedItems, selectedPartnerId]
  );

  useEffect(() => {
    if (selectedPartnerId && !mappedItems.some((m) => m.partner.id === selectedPartnerId)) {
      setSelectedPartnerId(null);
      setSelectedMarker(null);
    }
  }, [mappedItems, selectedPartnerId]);

  const handleSelectFromMarker = useCallback(
    (partner: Producer, marker: google.maps.marker.AdvancedMarkerElement) => {
      setSelectedPartnerId(partner.id);
      setSelectedMarker(marker);
    },
    []
  );

  const handleCloseInfo = useCallback(() => {
    setSelectedPartnerId(null);
    setSelectedMarker(null);
  }, []);

  if (!apiKey) {
    return (
      <div className="bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl p-10 text-center space-y-2">
        <MapPin className="w-6 h-6 text-[#1B4332] mx-auto" />
        <h3 className="text-base font-semibold text-[#18221D]">
          Google Maps key is initializing
        </h3>
        <p className="text-sm text-[#4A5A52] max-w-md mx-auto">
          Ensure Google Maps Platform is enabled in your workspace settings, then refresh or toggle back to List View.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#4A5A52]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1B4332]" aria-hidden="true" />
            <span>Farmers</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" aria-hidden="true" />
            <span>Local Distributors</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8]" aria-hidden="true" />
            <span>Buyers &amp; Traders</span>
          </span>
        </div>

        <div className="font-mono tabular-nums">
          {mappedItems.length} mapped {selectedRegion !== 'All' ? `in ${selectedRegion}` : 'worldwide'}
          {unmappedCount > 0 ? ` · ${unmappedCount} pending GPS coordinates` : ''}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Interactive Map Container with explicit height (CF2) */}
        <div className="lg:col-span-8 bg-[#ECEEE8] border border-[#E2E5DF] rounded-xl overflow-hidden">
          <APIProvider apiKey={apiKey} libraries={['marker']} language={locale}>
            <MapsStatusAlert />
            <div className="w-full h-[460px]">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={WORLD_DEFAULT_CENTER}
                defaultZoom={WORLD_DEFAULT_ZOOM}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                <MapViewportFitter
                  partners={mappedItems.map((m) => m.partner)}
                  selectedRegion={selectedRegion}
                  focusedPartner={selectedItem?.partner || null}
                />

                {mappedItems.map(({ partner }, idx) => (
                  <PartnerAdvancedMarker
                    key={partner.id}
                    partner={partner}
                    zIndex={idx + 1}
                    isSelected={selectedPartnerId === partner.id}
                    onSelect={handleSelectFromMarker}
                  />
                ))}

                {selectedItem && selectedMarker && (
                  <InfoWindow
                    anchor={selectedMarker}
                    maxWidth={290}
                    onCloseClick={handleCloseInfo}
                  >
                    <div className="p-1 space-y-2 text-[#18221D]">
                      <div className="text-[11px] font-medium text-[#4A5A52]">
                        {PARTNER_TYPE_LABELS[selectedItem.partner.partnerType]} ·{' '}
                        {selectedItem.partner.region}
                      </div>
                      <div className="text-sm font-bold leading-snug">
                        {selectedItem.partner.businessName}
                      </div>
                      <div className="text-xs text-[#4A5A52]">
                        {selectedItem.partner.specialty}
                      </div>
                      {selectedItem.partner.partnerType === 'distributor' && (() => {
                        const ratingSummary = summarizeDistributorRatings(
                          getDistributorReviewsForPartner(selectedItem.partner, reviews)
                        );
                        return (
                          <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#18221D]">
                              <Star
                                className={`w-3 h-3 ${
                                  ratingSummary.averageRating !== null
                                    ? 'fill-[#B45309] text-[#B45309]'
                                    : 'text-[#9CA3AF]'
                                }`}
                              />
                              <span>
                                {ratingSummary.averageRating !== null
                                  ? `${ratingSummary.averageRating.toFixed(1)}/5 (${ratingSummary.reviewCount})`
                                  : 'No ratings yet'}
                              </span>
                            </span>
                            {onShowReviews && (
                              <button
                                type="button"
                                onClick={() => onShowReviews(selectedItem.partner)}
                                className="font-medium text-[#1B4332] hover:underline"
                              >
                                Reviews
                              </button>
                            )}
                          </div>
                        );
                      })()}
                      <div className="pt-1.5 border-t border-[#E2E5DF] space-y-1 text-[11px]">
                        {selectedItem.partner.ghanaPostGps && (
                          <div className="font-mono font-semibold tabular-nums">
                            Postal / Digital Code: {selectedItem.partner.ghanaPostGps}
                          </div>
                        )}
                        <div className="font-mono text-[#4A5A52] tabular-nums">
                          GPS: {selectedItem.partner.latitude.toFixed(5)},{' '}
                          {selectedItem.partner.longitude.toFixed(5)}
                        </div>
                        {selectedItem.partner.landmark && (
                          <div className="text-[#4A5A52]">
                            {selectedItem.partner.landmark}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onShowQr(selectedItem.partner)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#F8F8F6] border border-[#D4D8D0] text-[#18221D] rounded hover:border-[#1B4332]"
                        >
                          <QrCode className="w-3 h-3 text-[#1B4332]" />
                          <span>QR Pass</span>
                        </button>
                        <a
                          href={buildMapDirectionsHref({
                            latitude: selectedItem.partner.latitude,
                            longitude: selectedItem.partner.longitude,
                            plusCode: selectedItem.partner.plusCode,
                            ghanaPostGps: selectedItem.partner.ghanaPostGps,
                            landmark: selectedItem.partner.landmark,
                            region: selectedItem.partner.region,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#1B4332] text-white rounded hover:bg-[#2D6A4F]"
                        >
                          <span>Directions</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </div>
          </APIProvider>
        </div>

        {/* Synchronized Side List of Mapped Partners */}
        <div className="lg:col-span-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-xl p-4 flex flex-col max-h-[460px]">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E5DF]">
            <h3 className="text-xs font-semibold text-[#18221D]">
              Mapped Partners ({mappedItems.length})
            </h3>
            <span className="text-[11px] text-[#4A5A52]">
              {selectedRegion === 'All' ? 'All Regions' : selectedRegion}
            </span>
          </div>

          {mappedItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
              <MapPin className="w-5 h-5 text-[#6B7280]" />
              <p className="text-xs font-medium text-[#18221D]">
                No partners with stored GPS coordinates in this filter
              </p>
              <p className="text-[11px] text-[#4A5A52]">
                Choose another region or switch to List View to inspect partners pending coordinates.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-[#E2E5DF] mt-1">
              {mappedItems.map(({ partner, distanceKm }) => {
                const isSelected = selectedPartnerId === partner.id;
                return (
                  <div
                    key={partner.id}
                    className={`py-3 px-2 rounded-lg transition-colors ${
                      isSelected ? 'bg-white border border-[#1B4332]/40' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPartnerId(partner.id);
                        setSelectedMarker(null);
                      }}
                      className="w-full text-left space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#4A5A52]">
                        <span>{PARTNER_TYPE_LABELS[partner.partnerType]}</span>
                        {distanceKm !== null && (
                          <span className="font-mono font-semibold text-[#1B4332] tabular-nums">
                            {distanceKm < 1
                              ? `${Math.round(distanceKm * 1000)} m`
                              : `${distanceKm.toFixed(1)} km`}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-[#18221D]">
                        {partner.businessName}
                      </div>
                      <div className="text-[11px] text-[#4A5A52] flex flex-wrap items-center gap-x-2">
                        <span>{partner.region}</span>
                        {partner.ghanaPostGps && (
                          <span className="font-mono tabular-nums">· {partner.ghanaPostGps}</span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                        {partner.latitude.toFixed(4)}, {partner.longitude.toFixed(4)}
                      </div>
                    </button>

                    <div className="flex items-center gap-3 pt-2 text-[11px]">
                      {partner.partnerType === 'distributor' && onShowReviews && (() => {
                        const summary = summarizeDistributorRatings(
                          getDistributorReviewsForPartner(partner, reviews)
                        );
                        return (
                          <button
                            type="button"
                            onClick={() => onShowReviews(partner)}
                            className="inline-flex items-center gap-1 font-medium text-[#B45309] hover:underline"
                          >
                            <Star className="w-3 h-3 fill-[#B45309] text-[#B45309]" />
                            <span className="font-mono tabular-nums">
                              {summary.averageRating !== null
                                ? `${summary.averageRating.toFixed(1)} (${summary.reviewCount})`
                                : 'Reviews'}
                            </span>
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => onShowQr(partner)}
                        className="font-medium text-[#1B4332] hover:underline"
                      >
                        QR Pass
                      </button>
                      <a
                        href={buildMapDirectionsHref({
                          latitude: partner.latitude,
                          longitude: partner.longitude,
                          plusCode: partner.plusCode,
                          ghanaPostGps: partner.ghanaPostGps,
                          landmark: partner.landmark,
                          region: partner.region,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#18221D] hover:underline"
                      >
                        <span>Directions</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
