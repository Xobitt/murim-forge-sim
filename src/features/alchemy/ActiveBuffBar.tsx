import React from 'react';
import { useGame } from '../../core/GameContext';
import { useTick } from '../../core/TickContext';
import { POTION_MAP, formatDurationCompact } from '../../core/engine';
import type { BuffPotionId } from '../../core/types';

export const ActiveBuffBar: React.FC = () => {
  const { state, setModal } = useGame();
  const { nowTs } = useTick();
  const activeBuffList = (['dragon_elixir', 'luck_elixir', 'merchant_elixir'] as BuffPotionId[])
    .map((id) => ({ id, expiresAt: state.activeBuffs[id] ?? 0, def: POTION_MAP[id] }))
    .filter((b) => b.expiresAt > nowTs);

  if (activeBuffList.length === 0) return null;

  return (
    <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-amber-500/20 bg-black/65 px-2.5 py-0.5 text-[10px]">
      {activeBuffList.map((b) => {
        const rem = Math.max(0, Math.ceil((b.expiresAt - nowTs) / 1000));
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => setModal('alchemy', true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-bold hover:brightness-110 transition-all"
            style={{ borderColor: `${b.def.color}70`, color: b.def.color, backgroundColor: `${b.def.color}1a` }}
          >
            <img src={b.def.icon} alt={b.def.shortName} className="h-3.5 w-3.5 object-contain" />
            <span>{b.def.shortName}</span>
            <span className="opacity-85">· {formatDurationCompact(rem)}</span>
          </button>
        );
      })}
    </div>
  );
};
