import React from 'react';
import { FlaskConical } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import { POTION_MAP } from '../../core/engine';
import type { BuffPotionId } from '../../core/types';

export const ActiveBuffBar: React.FC = () => {
  const { state, nowTs, setModal } = useGame();
  const activeBuffList = (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[])
    .map((id) => ({ id, expiresAt: state.activeBuffs[id] ?? 0, def: POTION_MAP[id] }))
    .filter((b) => b.expiresAt > nowTs);

  if (activeBuffList.length === 0) return null;

  return (
    <div className="flex items-center gap-2 border-b border-amber-500/20 bg-black/60 px-2.5 py-0.5 text-[10px] shrink-0 overflow-x-auto">
      {activeBuffList.map((b) => {
        const rem = Math.max(0, Math.ceil((b.expiresAt - nowTs) / 1000));
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => setModal('alchemy', true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-bold"
            style={{ borderColor: `${b.def.color}66`, color: b.def.color, backgroundColor: `${b.def.color}18` }}
          >
            <FlaskConical className="h-2.5 w-2.5" />
            {b.def.shortName} · {Math.floor(rem / 60)}:{String(rem % 60).padStart(2, '0')}
          </button>
        );
      })}
    </div>
  );
};
