import React, { useMemo, useState } from 'react';
import { Search, X, Sparkles } from 'lucide-react';
import { PetRecord, PetVariant } from '../types';
import { PetSprite, getRarityColor } from './PetSprite';

interface PetLibraryModalProps {
  pets: PetRecord[];
  onClose: () => void;
  onSelectPet?: (pet: PetRecord, variant: PetVariant) => void;
  targetUsername?: string | null;
}

const VARIANTS: PetVariant[] = ['Normal', 'Golden', 'Rainbow', 'Shiny'];

export const PetLibraryModal: React.FC<PetLibraryModalProps> = ({
  pets,
  onClose,
  onSelectPet,
  targetUsername,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'regular' | 'huge' | 'titanic'>('all');
  const [variant, setVariant] = useState<PetVariant>('Normal');
  const [pageSize, setPageSize] = useState(60);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pets.filter((p) => {
      if (filter === 'huge' && !p.huge) return false;
      if (filter === 'titanic' && !p.titanic) return false;
      if (filter === 'regular' && (p.huge || p.titanic)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.rarity.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [pets, query, filter]);

  const visible = filtered.slice(0, pageSize);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel pet-library-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              PS99 Pet Library
              {targetUsername && <span className="target-pill">Assigning to {targetUsername}</span>}
            </h2>
            <p className="modal-sub">
              {filtered.length.toLocaleString()} pets loaded from BIG Games PS99 Public API
            </p>
          </div>
          <button className="btn-icon" onClick={onClose} aria-label="Close library">
            <X size={20} />
          </button>
        </div>

        <div className="library-controls">
          <div className="search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search pets (e.g. Axolotl, Cat, Dragon, Corrupted)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPageSize(60);
              }}
              autoFocus
            />
          </div>

          <div className="pill-group">
            {(['all', 'regular', 'huge', 'titanic'] as const).map((f) => (
              <button
                key={f}
                className={`pill-btn ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          <div className="pill-group">
            <Sparkles size={14} className="variant-icon" />
            {VARIANTS.map((v) => (
              <button
                key={v}
                className={`pill-btn variant-pill-${v.toLowerCase()} ${variant === v ? 'active' : ''}`}
                onClick={() => setVariant(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className="library-grid">
          {visible.map((pet) => (
            <button
              key={pet.id}
              className="library-pet-card"
              onClick={() => {
                if (onSelectPet) {
                  onSelectPet(pet, variant);
                  onClose();
                }
              }}
              style={{ borderColor: getRarityColor(pet) }}
            >
              <PetSprite pet={pet} variant={variant} size={64} showBadge />
              <span className="library-pet-name">{pet.name}</span>
              <span className="library-pet-rarity" style={{ color: getRarityColor(pet) }}>
                {pet.titanic ? 'Titanic' : pet.huge ? 'Huge' : pet.rarity}
              </span>
            </button>
          ))}
        </div>

        {filtered.length > visible.length && (
          <div className="library-more">
            <button className="btn-chunky btn-blue" onClick={() => setPageSize((s) => s + 60)}>
              Load More ({filtered.length - visible.length} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
