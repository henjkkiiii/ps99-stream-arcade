import { GameSettings, PetRecord, PetVariant } from '../types';

export const FALLBACK_PET: PetRecord = {
  id: 'fallback-cat',
  name: 'Cat',
  category: 'Pet',
  rarity: 'Basic',
  rarityNumber: 1,
  thumbnailId: null,
  goldenThumbnailId: null,
  huge: false,
  titanic: false,
  fly: false,
  indexDesc: 'Classic PS99 starter companion.',
  power: 1,
};

export function pickRandomVariant(): PetVariant {
  const roll = Math.random();
  if (roll < 0.06) return 'Rainbow';
  if (roll < 0.14) return 'Shiny';
  if (roll < 0.30) return 'Golden';
  return 'Normal';
}

export function pickRandomPet(pets: PetRecord[], settings: GameSettings): {
  pet: PetRecord;
  variant: PetVariant;
} {
  if (!pets || pets.length === 0) {
    return { pet: FALLBACK_PET, variant: 'Normal' };
  }

  const pool = pets.filter((p) => {
    if (p.titanic && !settings.allowTitanicInRandom) return false;
    if (p.huge && !settings.allowHugeInRandom) return false;
    return true;
  });

  const activePool = pool.length > 0 ? pool : pets;
  const pet = activePool[Math.floor(Math.random() * activePool.length)];
  return { pet, variant: pickRandomVariant() };
}
