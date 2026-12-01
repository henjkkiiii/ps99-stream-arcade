import React, { useState } from 'react';
import { PetRecord, PetVariant } from '../types';

interface PetSpriteProps {
  pet: PetRecord;
  variant?: PetVariant;
  size?: number;
  className?: string;
  showBadge?: boolean;
  animateBounce?: boolean;
}

export function getPetImageUrl(pet: PetRecord, variant: PetVariant = 'Normal'): string | null {
  const id =
    variant === 'Golden' && pet.goldenThumbnailId
      ? pet.goldenThumbnailId
      : pet.thumbnailId || pet.goldenThumbnailId;
  if (!id) return null;
  const token =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token')
      : null;
  return token ? `/api/image/${id}?token=${encodeURIComponent(token)}` : `/api/image/${id}`;
}

export function getRarityColor(pet: PetRecord): string {
  if (pet.titanic) return '#ef4444';
  if (pet.huge) return '#a855f7';
  const r = pet.rarity.toLowerCase();
  if (r.includes('exclusive')) return '#ec4899';
  if (r.includes('mythical')) return '#f97316';
  if (r.includes('legendary')) return '#eab308';
  if (r.includes('epic')) return '#8b5cf6';
  if (r.includes('rare')) return '#3b82f6';
  return '#22c55e';
}

export const PetSprite: React.FC<PetSpriteProps> = ({
  pet,
  variant = 'Normal',
  size = 56,
  className = '',
  showBadge = false,
  animateBounce = false,
}) => {
  const [failed, setFailed] = useState(false);
  const url = getPetImageUrl(pet, variant);
  const useGoldenFilter = variant === 'Golden' && !pet.goldenThumbnailId;

  const initials = pet.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const rarityColor = getRarityColor(pet);

  return (
    <div
      className={`pet-sprite variant-${variant.toLowerCase()} ${
        pet.titanic ? 'is-titanic' : pet.huge ? 'is-huge' : ''
      } ${animateBounce ? 'pet-bounce' : ''} ${className}`}
      style={{ width: size, height: size }}
      title={`${variant !== 'Normal' ? `${variant} ` : ''}${pet.name} (${pet.rarity})`}
    >
      {url && !failed ? (
        <img
          src={url}
          alt={pet.name}
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
          className={useGoldenFilter ? 'pet-img-golden-filter' : 'pet-img'}
        />
      ) : (
        <div
          className="pet-fallback"
          style={{
            backgroundColor: rarityColor,
            fontSize: Math.max(12, Math.floor(size * 0.32)),
          }}
        >
          {initials || 'PS'}
        </div>
      )}

      {variant === 'Shiny' && <span className="pet-shiny-glint" aria-hidden="true" />}

      {showBadge && (pet.titanic || pet.huge || variant !== 'Normal') && (
        <span className={`pet-tag ${pet.titanic ? 'tag-titanic' : pet.huge ? 'tag-huge' : `tag-${variant.toLowerCase()}`}`}>
          {pet.titanic ? 'TITANIC' : pet.huge ? 'HUGE' : variant.toUpperCase()}
        </span>
      )}
    </div>
  );
};
