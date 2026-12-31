import React, { useEffect, useState } from 'react';
import { Sprout } from 'lucide-react';
import { ImageKey } from '../types';

export const CATALOG_IMAGE_PATHS: Record<ImageKey, string> = {
  hero: '/src/assets/images/hero_agri_wholesale_1795494549825.jpg',
  maize: '/src/assets/images/crop_heirloom_maize_1795494548984.jpg',
  tomatoes: '/src/assets/images/crop_roma_tomatoes_1795494549822.jpg',
  coffee: '/src/assets/images/crop_arabica_coffee_1795494549888.jpg',
  cassava: '/src/assets/images/crop_yam_cassava_1795494551454.jpg',
  finished_flour: '/src/assets/images/product_milled_flour_1795746009884.jpg',
  finished_oils: '/src/assets/images/product_shea_oil_1795746010924.jpg',
  farm_seeds: '/src/assets/images/product_hybrid_seeds_1795746011131.jpg',
  farm_equipment: '/src/assets/images/product_irrigation_kit_1795746011140.jpg',
};

const SAFE_UPLOAD_IMAGE_REGEX = /^\/api\/uploads\/upl_[a-f0-9]{16,32}\.(jpg|png|webp)$/;

interface ResilientImageProps {
  imageKey: ImageKey;
  photoUrl?: string;
  alt: string;
  className?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  imageKey,
  photoUrl,
  alt,
  className = 'w-full h-full object-cover',
}) => {
  const safeCustomUrl =
    typeof photoUrl === 'string' && SAFE_UPLOAD_IMAGE_REGEX.test(photoUrl.trim())
      ? photoUrl.trim()
      : '';
  const [customFailed, setCustomFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setCustomFailed(false);
    setFallbackFailed(false);
  }, [safeCustomUrl, imageKey]);

  const usingCustom = Boolean(safeCustomUrl) && !customFailed;
  const src = usingCustom
    ? safeCustomUrl
    : CATALOG_IMAGE_PATHS[imageKey] || CATALOG_IMAGE_PATHS.hero;

  if (fallbackFailed) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center bg-[#ECEEE8] text-[#2D6A4F] p-6 text-center"
        role="img"
        aria-label={alt}
      >
        <Sprout className="w-8 h-8 mb-2 opacity-70" />
        <span className="text-xs font-medium text-[#3F4E46] line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (usingCustom) {
          setCustomFailed(true);
        } else {
          setFallbackFailed(true);
        }
      }}
      className={className}
    />
  );
};
