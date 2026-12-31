import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  CropCategory,
  FOOD_CATEGORIES,
  getMarketplaceSection,
  HarvestListing,
  ImageKey,
  ListingStatus,
  MARKETPLACE_SECTIONS,
  MarketplaceSection,
  MediaAttachment,
  Producer,
  QualityGrade,
  UserProfile,
} from '../types';
import { isValidPostalOrDigitalCode, normalizeGhanaPostGps } from '../lib/locators';
import { LocatorInputs } from './LocatorInputs';
import { MediaUploader } from './MediaUploader';

interface PublishLotModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  partners?: Producer[];
  myPartner?: Producer | null;
  piSandboxMode?: boolean;
  defaultSection?: MarketplaceSection;
  editingListing?: HarvestListing | null;
  getAuthTokens: () => Promise<{ authToken: string; piToken?: string } | null>;
  onPublish: (
    listing: Omit<HarvestListing, 'id' | 'farmerId' | 'status' | 'createdAt' | 'updatedAt'> & {
      status?: ListingStatus;
    }
  ) => Promise<void>;
  onSaveEdit?: (
    listingId: string,
    updates: Omit<HarvestListing, 'id' | 'farmerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

const IMAGE_OPTIONS: { value: ImageKey; label: string; section: MarketplaceSection }[] = [
  { value: 'maize', label: 'Grain Sack (Maize / Cereals)', section: 'foods' },
  { value: 'tomatoes', label: 'Fresh Crates (Produce)', section: 'foods' },
  { value: 'coffee', label: 'Green Beans / Cash Crops', section: 'foods' },
  { value: 'cassava', label: 'Timber Crate (Root & Tubers)', section: 'foods' },
  { value: 'finished_flour', label: 'Milled Flour & Grain Sacks', section: 'finished_products' },
  { value: 'finished_oils', label: 'Shea Butter & Cold-Pressed Oils', section: 'finished_products' },
  { value: 'farm_seeds', label: 'Certified Seeds & Fertilizer Bags', section: 'farm_inputs' },
  { value: 'farm_equipment', label: 'Drip Irrigation & Farm Sprayers', section: 'farm_inputs' },
];

export const PublishLotModal: React.FC<PublishLotModalProps> = ({
  open,
  onClose,
  userProfile,
  partners = [],
  myPartner = null,
  piSandboxMode = false,
  defaultSection = 'foods',
  editingListing = null,
  getAuthTokens,
  onPublish,
  onSaveEdit,
}) => {
  const isEditing = Boolean(editingListing);
  const [section, setSection] = useState<MarketplaceSection>(defaultSection);
  const [farmName, setFarmName] = useState(userProfile?.organization || '');
  const [cropName, setCropName] = useState('');
  const [category, setCategory] = useState<CropCategory>('Grains & Cereals');
  const [qualityGrade, setQualityGrade] = useState<QualityGrade>('Grade A Export');
  const [pricePerKgPi, setPricePerKgPi] = useState('0.55');
  const [moqKg, setMoqKg] = useState('500');
  const [availableKg, setAvailableKg] = useState('5000');
  const [harvestDate, setHarvestDate] = useState('Nov 2026');
  const [region, setRegion] = useState(userProfile?.region || '');
  const [ghanaPostGps, setGhanaPostGps] = useState(userProfile?.ghanaPostGps || '');
  const [plusCode, setPlusCode] = useState(userProfile?.plusCode || '');
  const [landmark, setLandmark] = useState(userProfile?.landmark || '');
  const [latitude, setLatitude] = useState(
    typeof userProfile?.latitude === 'number' ? String(userProfile.latitude) : ''
  );
  const [longitude, setLongitude] = useState(
    typeof userProfile?.longitude === 'number' ? String(userProfile.longitude) : ''
  );
  const [imageKey, setImageKey] = useState<ImageKey>('maize');
  const [harvestPhotos, setHarvestPhotos] = useState<MediaAttachment[]>([]);
  const [inspectionDocs, setInspectionDocs] = useState<MediaAttachment[]>([]);
  const [packagingNotes, setPackagingNotes] = useState('');
  const [listingStatus, setListingStatus] = useState<ListingStatus>('active');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applySection = (nextSection: MarketplaceSection) => {
    setSection(nextSection);
    if (nextSection === 'foods') {
      if (!FOOD_CATEGORIES.includes(category as typeof FOOD_CATEGORIES[number])) {
        setCategory('Grains & Cereals');
      }
      setImageKey('maize');
      setHarvestDate('Nov 2026');
    } else if (nextSection === 'finished_products') {
      setCategory('Finished Products');
      setImageKey('finished_flour');
      setHarvestDate('Batch Nov 2026');
    } else {
      setCategory('Farm Inputs');
      setImageKey('farm_seeds');
      setHarvestDate('In-Stock Depot');
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingListing) {
      setSection(getMarketplaceSection(editingListing.category));
      setFarmName(editingListing.farmName);
      setCropName(editingListing.cropName);
      setCategory(editingListing.category);
      setQualityGrade(editingListing.qualityGrade);
      setPricePerKgPi(String(editingListing.pricePerKgPi));
      setMoqKg(String(editingListing.moqKg));
      setAvailableKg(String(editingListing.availableKg));
      setHarvestDate(editingListing.harvestDate);
      setRegion(editingListing.region);
      setGhanaPostGps(editingListing.ghanaPostGps || '');
      setPlusCode(editingListing.plusCode || '');
      setLandmark(editingListing.landmark || '');
      setLatitude(typeof editingListing.latitude === 'number' ? String(editingListing.latitude) : '');
      setLongitude(typeof editingListing.longitude === 'number' ? String(editingListing.longitude) : '');
      setImageKey(editingListing.imageKey);
      setHarvestPhotos(editingListing.harvestPhotos || []);
      setInspectionDocs(editingListing.inspectionDocs || []);
      setPackagingNotes(editingListing.packagingNotes || '');
      setListingStatus(editingListing.status);
    } else {
      applySection(defaultSection);
      setCropName('');
      setQualityGrade('Grade A Export');
      setPricePerKgPi('0.55');
      setMoqKg('500');
      setAvailableKg('5000');
      setHarvestPhotos([]);
      setInspectionDocs([]);
      setPackagingNotes('');
      const kycBlockingMainnet =
        !myPartner || myPartner.verificationStatus !== 'verified';
      setListingStatus(kycBlockingMainnet ? 'paused' : 'active');
      if (userProfile) {
        setFarmName(userProfile.organization || '');
        setRegion(userProfile.region || '');
        setGhanaPostGps(userProfile.ghanaPostGps || '');
        setPlusCode(userProfile.plusCode || '');
        setLandmark(userProfile.landmark || '');
        setLatitude(typeof userProfile.latitude === 'number' ? String(userProfile.latitude) : '');
        setLongitude(typeof userProfile.longitude === 'number' ? String(userProfile.longitude) : '');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingListing, defaultSection, userProfile, myPartner?.verificationStatus]);

  if (!open) return null;

  const activeSectionMeta = MARKETPLACE_SECTIONS.find((s) => s.id === section) || MARKETPLACE_SECTIONS[0];
  const filteredImageOptions = IMAGE_OPTIONS.filter((opt) => opt.section === section);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const price = Number(pricePerKgPi);
    const moq = Number(moqKg);
    const stock = Number(availableKg);
    const normalizedGp = normalizeGhanaPostGps(ghanaPostGps).slice(0, BLUEPRINT_LIMITS.GHANA_POST_MAX);

    if (
      farmName.trim().length < 2 ||
      cropName.trim().length < 2 ||
      region.trim().length < 2 ||
      harvestDate.trim().length < 4
    ) {
      setErrorMsg('Please fill in supplier name, item title, availability date, and region.');
      return;
    }

    if (normalizedGp && !isValidPostalOrDigitalCode(normalizedGp)) {
      setErrorMsg('Enter a valid Postal, ZIP, or Digital Address (2–20 letters or digits).');
      return;
    }

    if (!Number.isFinite(price) || price <= 0 || price > 100000) {
      setErrorMsg('Price per kg must be between 0.01 and 100,000 Pi.');
      return;
    }
    if (!Number.isFinite(moq) || moq < 1 || moq > 1000000) {
      setErrorMsg('Minimum order quantity must be at least 1 kg.');
      return;
    }
    if (
      !Number.isFinite(stock) ||
      stock < 0 ||
      stock > 10000000 ||
      (!isEditing && stock < moq)
    ) {
      setErrorMsg(
        isEditing
          ? 'Available volume must be between 0 and 10,000,000 kg.'
          : 'Available volume must be greater than or equal to the minimum order quantity.'
      );
      return;
    }

    const parsedLat = latitude.trim() ? Number(latitude) : undefined;
    const parsedLng = longitude.trim() ? Number(longitude) : undefined;
    if (
      (parsedLat !== undefined && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== undefined && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      setErrorMsg('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return;
    }

    const roundedStock = Math.round(stock);
    const resolvedStatus: ListingStatus =
      listingStatus === 'paused'
        ? 'paused'
        : roundedStock <= 0
        ? 'sold_out'
        : 'active';

    const resolvedFarmerPiUid = isEditing
      ? editingListing?.farmerPiUid || userProfile?.piUid
      : userProfile?.piUid;
    const resolvedFarmerPiUsername = isEditing
      ? editingListing?.farmerPiUsername || userProfile?.piUsername
      : userProfile?.piUsername;

    const payloadBase = {
      farmName: farmName.trim().slice(0, BLUEPRINT_LIMITS.ORG_MAX),
      cropName: cropName.trim().slice(0, BLUEPRINT_LIMITS.CROP_NAME_MAX),
      category,
      qualityGrade,
      pricePerKgPi: Number(price.toFixed(4)),
      moqKg: Math.round(moq),
      availableKg: roundedStock,
      harvestDate: harvestDate.trim().slice(0, BLUEPRINT_LIMITS.HARVEST_DATE_MAX),
      region: region.trim().slice(0, BLUEPRINT_LIMITS.REGION_MAX),
      ghanaPostGps: normalizedGp || undefined,
      plusCode: plusCode.trim().toUpperCase().slice(0, BLUEPRINT_LIMITS.PLUS_CODE_MAX) || undefined,
      landmark: landmark.trim().slice(0, BLUEPRINT_LIMITS.LANDMARK_MAX) || undefined,
      latitude: parsedLat,
      longitude: parsedLng,
      imageKey,
      ...(isEditing || harvestPhotos.length > 0 ? { harvestPhotos } : {}),
      ...(isEditing || inspectionDocs.length > 0 ? { inspectionDocs } : {}),
      packagingNotes: packagingNotes.trim().slice(0, BLUEPRINT_LIMITS.PACKAGING_NOTES_MAX),
      ...(resolvedFarmerPiUid ? { farmerPiUid: resolvedFarmerPiUid } : {}),
      ...(resolvedFarmerPiUsername ? { farmerPiUsername: resolvedFarmerPiUsername } : {}),
    };

    setBusy(true);
    try {
      if (isEditing && editingListing && onSaveEdit) {
        await onSaveEdit(editingListing.id, {
          ...payloadBase,
          status: resolvedStatus,
        });
      } else {
        await onPublish({
          ...payloadBase,
          status: resolvedStatus,
        });
        setCropName('');
        setHarvestPhotos([]);
        setInspectionDocs([]);
        setPackagingNotes('');
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEditing
          ? 'Unable to save listing changes.'
          : 'Unable to publish marketplace listing.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18221D]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-lot-title"
    >
      <div className="bg-white border border-[#E2E5DF] rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E5DF]">
          <div>
            <h2 id="publish-lot-title" className="text-lg font-bold text-[#18221D]">
              {isEditing ? 'Edit Marketplace Listing' : 'Publish Marketplace Listing'}
            </h2>
            <p className="text-xs text-[#4A5A52] mt-0.5">
              {isEditing
                ? 'Update unit pricing, remaining tonnage, listing status, or pickup coordinates.'
                : 'Choose Foods, Finished Products, or Farm Inputs for direct Pi settlement.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Marketplace Section Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3F4E46]">
              Marketplace Section
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#ECEEE8] rounded-lg">
              {MARKETPLACE_SECTIONS.map((sec) => {
                const active = section === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => applySection(sec.id)}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#18221D] shadow-sm'
                        : 'text-[#4A5A52] hover:text-[#18221D]'
                    }`}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#4A5A52]">{activeSectionMeta.description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                {section === 'foods'
                  ? 'Crop / Food Commodity Name'
                  : section === 'finished_products'
                  ? 'Finished Product Name'
                  : 'Farm Input / Equipment Name'}
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.CROP_NAME_MAX}
                value={cropName}
                onChange={(e) => setCropName(e.target.value)}
                placeholder={
                  section === 'foods'
                    ? 'e.g. Organic White Sesame Seeds'
                    : section === 'finished_products'
                    ? 'e.g. Stone-Milled Yellow Maize Flour (25kg)'
                    : 'e.g. Certified Hybrid Maize Seed (25kg Bag)'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                {section === 'foods'
                  ? 'Farm / Cooperative Name'
                  : section === 'finished_products'
                  ? 'Processor / Mill Name'
                  : 'Agro-Input Supplier / Depot'}
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.ORG_MAX}
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder={
                  section === 'foods'
                    ? 'e.g. Heartland Grain Co-op'
                    : section === 'finished_products'
                    ? 'e.g. Punjab Stone-Mill Co-op'
                    : 'e.g. Polder Certified Seeds BV'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Category
              </label>
              {section === 'foods' ? (
                <select
                  value={category}
                  onChange={(e) => {
                    const cat = e.target.value as CropCategory;
                    setCategory(cat);
                    setSection(getMarketplaceSection(cat));
                    if (cat === 'Grains & Cereals') setImageKey('maize');
                    if (cat === 'Fresh Produce') setImageKey('tomatoes');
                    if (cat === 'Cash Crops') setImageKey('coffee');
                    if (cat === 'Root & Tubers') setImageKey('cassava');
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
                >
                  {FOOD_CATEGORIES.map((foodCat) => (
                    <option key={foodCat} value={foodCat}>
                      {foodCat}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  readOnly
                  value={category}
                  className="w-full px-3 py-2 text-sm bg-[#F8F8F6] border border-[#D4D8D0] rounded-lg text-[#4A5A52]"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Quality Grade
              </label>
              <select
                value={qualityGrade}
                onChange={(e) => setQualityGrade(e.target.value as QualityGrade)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
              >
                <option value="Grade A Export">Grade A Export</option>
                <option value="Organic Certified">Organic Certified</option>
                <option value="Standard Bulk">Standard Bulk</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Listing Photography
              </label>
              <select
                value={imageKey}
                onChange={(e) => setImageKey(e.target.value as ImageKey)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
              >
                {filteredImageOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Price (Pi / kg)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={pricePerKgPi}
                onChange={(e) => setPricePerKgPi(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Min Order (kg)
              </label>
              <input
                type="number"
                min="1"
                required
                value={moqKg}
                onChange={(e) => setMoqKg(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                Available Volume (kg)
              </label>
              <input
                type="number"
                min={isEditing ? '0' : '1'}
                required
                value={availableKg}
                onChange={(e) => {
                  const val = e.target.value;
                  setAvailableKg(val);
                  if (isEditing) {
                    const num = Number(val);
                    if (Number.isFinite(num) && num <= 0 && listingStatus === 'active') {
                      setListingStatus('sold_out');
                    } else if (Number.isFinite(num) && num > 0 && listingStatus === 'sold_out') {
                      setListingStatus('active');
                    }
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#D4D8D0] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
              Listing Visibility
            </label>
            <div className={`grid ${isEditing ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 bg-[#ECEEE8] rounded-lg`}>
              {(
                [
                  { id: 'active', label: 'Active (Live)' },
                  { id: 'paused', label: 'Paused (Draft / Hidden)' },
                  ...(isEditing ? [{ id: 'sold_out' as const, label: 'Sold Out' }] : []),
                ] as { id: ListingStatus; label: string }[]
              ).map((st) => {
                const stockNum = Number(availableKg) || 0;
                const mainnetKycLocked =
                  st.id === 'active' &&
                  (!myPartner || myPartner.verificationStatus !== 'verified');
                const disabledOpt =
                  mainnetKycLocked ||
                  (st.id === 'active' && stockNum <= 0) ||
                  (st.id === 'sold_out' && stockNum > 0);
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={disabledOpt}
                    onClick={() => setListingStatus(st.id)}
                    className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                      listingStatus === st.id
                        ? 'bg-white text-[#18221D] shadow-sm'
                        : 'text-[#4A5A52] hover:text-[#18221D]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
            {(!myPartner || myPartner.verificationStatus !== 'verified') && (
              <p className="mt-1.5 text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-1.5">
                {!myPartner
                  ? 'Register your Partner directory profile in Account before publishing active Mainnet lots. You can save this lot as a Paused draft now.'
                  : `Partner KYC is currently "${myPartner.verificationStatus}". Active Mainnet listings unlock once an admin approves your KYC; save as a Paused draft until verified.`}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                {section === 'foods'
                  ? 'Harvest Window'
                  : section === 'finished_products'
                  ? 'Production / Batch Window'
                  : 'Stock / Dispatch Availability'}
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.HARVEST_DATE_MAX}
                value={harvestDate}
                onChange={(e) => setHarvestDate(e.target.value)}
                placeholder={
                  section === 'foods'
                    ? 'e.g. Nov 2026'
                    : section === 'finished_products'
                    ? 'e.g. Batch Nov 2026'
                    : 'e.g. In-Stock Depot'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
                {section === 'farm_inputs' ? 'Supply Depot Region' : 'Origin / Processing Region'}
              </label>
              <input
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.REGION_MAX}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g. Nakuru, Kenya or Iowa, USA"
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg"
              />
            </div>
          </div>

          <LocatorInputs
            ghanaPostGps={ghanaPostGps}
            plusCode={plusCode}
            landmark={landmark}
            latitude={latitude}
            longitude={longitude}
            showWhat3Words={false}
            partners={partners}
            onChange={(next) => {
              if (next.ghanaPostGps !== undefined) setGhanaPostGps(next.ghanaPostGps);
              if (next.plusCode !== undefined) setPlusCode(next.plusCode);
              if (next.landmark !== undefined) setLandmark(next.landmark);
              if (next.latitude !== undefined) setLatitude(next.latitude);
              if (next.longitude !== undefined) setLongitude(next.longitude);
              if (next.detectedRegion && !region.trim()) {
                setRegion(next.detectedRegion);
              }
            }}
          />

          <div className="p-4 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg space-y-4">
            <MediaUploader
              label="Real Harvest / Product Photos"
              helperText="First photo becomes your main marketplace cover image (preset category photo is used as fallback)."
              purpose="harvest_photo"
              accept="image/jpeg,image/png,image/webp"
              maxFiles={BLUEPRINT_LIMITS.HARVEST_PHOTOS_MAX}
              items={harvestPhotos}
              disabled={busy}
              getAuthTokens={getAuthTokens}
              onChange={setHarvestPhotos}
            />

            <MediaUploader
              label="Moisture, Lab & Quality Inspection Certificates"
              helperText="Upload GSA / SGS moisture certs, aflatoxin tests, organic certificates, or batch labels (PDF or image)."
              purpose="inspection_cert"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              maxFiles={BLUEPRINT_LIMITS.INSPECTION_DOCS_MAX}
              items={inspectionDocs}
              disabled={busy}
              getAuthTokens={getAuthTokens}
              onChange={setInspectionDocs}
              compact
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3F4E46] mb-1.5">
              {section === 'foods'
                ? 'Packaging, Moisture & Pickup Notes'
                : section === 'finished_products'
                ? 'Packaging, Shelf-Life & Batch Notes'
                : 'Application Specs, Pack Size & Depot Notes'}
            </label>
            <textarea
              rows={3}
              maxLength={BLUEPRINT_LIMITS.PACKAGING_NOTES_MAX}
              value={packagingNotes}
              onChange={(e) => setPackagingNotes(e.target.value)}
              placeholder="Sack weight, palletization, cold storage availability, loading bay hours..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#D4D8D0] rounded-lg focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          <div className="px-3.5 py-2.5 bg-[#F8F8F6] border border-[#E2E5DF] rounded-lg text-xs text-[#4A5A52]">
            {(isEditing ? editingListing?.farmerPiUid || userProfile?.piUid : userProfile?.piUid) ? (
              <span>
                <span className="font-semibold text-[#15803D]">Pi Payout UID linked:</span>{' '}
                <span className="font-mono text-[#18221D]">
                  {isEditing ? editingListing?.farmerPiUid || userProfile?.piUid : userProfile?.piUid}
                </span>{' '}
                — live escrow releases pay directly via A2U.
              </span>
            ) : (
              <span>
                <span className="font-semibold text-[#B45309]">Pi Payout UID not linked yet:</span>{' '}
                Connect your Pi account in Account settings so buyers can release live escrow directly to your Pi wallet via A2U.
              </span>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#4A5A52] hover:text-[#18221D] rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#2D6A4F] transition-colors disabled:opacity-50"
            >
              {busy
                ? isEditing
                  ? 'Saving Changes...'
                  : 'Publishing...'
                : isEditing
                ? 'Save Listing Changes'
                : section === 'foods'
                ? 'Publish Food Lot'
                : section === 'finished_products'
                ? 'Publish Finished Product'
                : 'Publish Farm Input'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
