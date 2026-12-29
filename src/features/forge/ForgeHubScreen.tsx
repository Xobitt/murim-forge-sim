import React from 'react';
import { Anvil, Flame, Gem, Star } from 'lucide-react';
import { useGame } from '../../core/GameContext';
import type { ForgeSubTab } from '../../core/types';
import { ForgeCanvas } from './ForgeScreen';
import { EnhanceStation } from './EnhanceStation';
import { AscensionAltar } from './AscensionAltar';
import { SocketReforgeStation } from './SocketReforgeStation';

export const ForgeHubScreen: React.FC = () => {
  const g = useGame();

  const subTabs: { id: ForgeSubTab; label: string; icon: React.ReactNode; activeCls: string }[] = [
    {
      id: 'craft',
      label: 'Tempa Baru',
      icon: <Anvil className="h-3.5 w-3.5" />,
      activeCls: 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.25)]',
    },
    {
      id: 'enhance',
      label: 'Penguatan (+90)',
      icon: <Flame className="h-3.5 w-3.5" />,
      activeCls: 'border-orange-400 bg-orange-500/20 text-orange-200 shadow-[0_0_12px_rgba(249,115,22,0.25)]',
    },
    {
      id: 'ascension',
      label: 'Ascension (★0–★5)',
      icon: <Star className="h-3.5 w-3.5" />,
      activeCls: 'border-rose-400 bg-rose-500/20 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.25)]',
    },
    {
      id: 'socket',
      label: 'Socket & Reforge',
      icon: <Gem className="h-3.5 w-3.5" />,
      activeCls: 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.25)]',
    },
  ];

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden min-h-0">
      {/* 4 Sub-Tab Bar */}
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        {subTabs.map((t) => {
          const active = g.forgeSubTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => g.setForgeSubTab(t.id)}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border px-1.5 text-[10px] sm:text-xs font-bold transition-all ${
                active
                  ? t.activeCls
                  : 'btn-murim-obsidian text-zinc-400'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Station */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {g.forgeSubTab === 'craft' && (
          <ForgeCanvas
            state={g.state}
            onStartForge={g.handleStartForge}
            onCompleteForge={g.handleCompleteForge}
            onBatchForge={g.handleBatchForge}
            onPatchAutomation={g.handlePatchAutomation}
            onFindMaterials={(tab, matName) => {
              g.setActiveTab(tab);
              g.pushToast(
                tab === 'shop'
                  ? `Menuju Toko untuk membeli ${matName}`
                  : `Menuju Ekspedisi untuk mencari ${matName}`,
                'amber',
              );
            }}
            onToast={g.pushToast}
          />
        )}
        {g.forgeSubTab === 'enhance' && (
          <EnhanceStation
            state={g.state}
            selectedItemId={g.forgeSelectedItemId}
            onSelectItemId={(id) => g.setForgeSelectedItemId(id)}
            onEnhance={g.handleEnhance}
            onTransferEnhance={g.handleTransferEnhance}
            onGoAscension={(id) => g.openWorkshopForItem('ascension', id)}
            onToast={g.pushToast}
          />
        )}
        {g.forgeSubTab === 'ascension' && (
          <AscensionAltar
            state={g.state}
            initialItemId={g.forgeSelectedItemId}
            initialGemId={g.forgeSelectedGemId}
            onAscendItem={g.handleAscendItem}
            onAscendGem={g.handleAscendGem}
            onBatchAscendItems={g.handleBatchAscendItems}
            onBatchAscendGems={g.handleBatchAscendGems}
            onToast={g.pushToast}
          />
        )}
        {g.forgeSubTab === 'socket' && (
          <SocketReforgeStation
            state={g.state}
            selectedItemId={g.forgeSelectedItemId}
            onSelectItemId={(id) => g.setForgeSelectedItemId(id)}
            onSocketGem={g.handleSocketGem}
            onUnsocketGem={g.handleUnsocketGem}
            onFuseGems={g.handleFuseGems}
            onBatchFuseGems={g.handleBatchFuseGems}
            onAutoFuseAllGems={g.handleAutoFuseAllGems}
            onFuseAllGems={g.handleFuseAllGems}
            onToggleSubStatLock={g.handleToggleSubStatLock}
            onRollReforge={g.handleRollReforge}
            onApplyReforge={g.handleApplyReforge}
            onGoAscendGem={(gid) => g.openWorkshopForGem('ascension', gid)}
            onToast={g.pushToast}
          />
        )}
      </div>
    </div>
  );
};
