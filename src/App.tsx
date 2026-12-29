import React, { Suspense, lazy } from 'react';
import { useGame } from './core/GameContext';
import { useAndroidLifecycle } from './core/platformHooks';
import { Header } from './components/Header';
import { WorldFeedTicker } from './components/WorldFeedTicker';
import { BottomNav } from './components/BottomNav';
import { ToastStack } from './components/ToastStack';
import { OfflineRewardModal } from './components/OfflineRewardModal';
import { HomeScreen } from './features/home/HomeScreen';

const ForgeHubScreen = lazy(() =>
  import('./features/forge/ForgeHubScreen').then((m) => ({ default: m.ForgeHubScreen })),
);
const HeroScreen = lazy(() =>
  import('./features/heroes/HeroScreen').then((m) => ({ default: m.HeroScreen })),
);
const TopUpModal = lazy(() =>
  import('./features/billing/TopUpModal').then((m) => ({ default: m.TopUpModal })),
);
const CodexModal = lazy(() =>
  import('./features/home/CodexModal').then((m) => ({ default: m.CodexModal })),
);
const ShopScreen = lazy(() =>
  import('./features/shop/ShopScreen').then((m) => ({ default: m.ShopTab })),
);
const InventoryScreen = lazy(() =>
  import('./features/inventory/InventoryScreen').then((m) => ({ default: m.InventoryTab })),
);
const ExpeditionScreen = lazy(() =>
  import('./features/expedition/ExpeditionScreen').then((m) => ({ default: m.ExpeditionTab })),
);
const AutoHubModal = lazy(() =>
  import('./components/AutoHubModal').then((m) => ({ default: m.AutoHubModal })),
);
const UpgradeModal = lazy(() =>
  import('./components/UpgradeModal').then((m) => ({ default: m.UpgradeModal })),
);
const AlchemyModal = lazy(() =>
  import('./features/alchemy/AlchemyModal').then((m) => ({ default: m.AlchemyModal })),
);
const LiveOpsDrawer = lazy(() =>
  import('./features/home/LiveOpsDrawer').then((m) => ({ default: m.LiveOpsDrawer })),
);
const LeaderboardModal = lazy(() =>
  import('./features/home/LeaderboardModal').then((m) => ({ default: m.LeaderboardModal })),
);
const RelicChestModal = lazy(() =>
  import('./features/home/RelicChestModal').then((m) => ({ default: m.RelicChestModal })),
);
const InboxModal = lazy(() =>
  import('./features/home/InboxModal').then((m) => ({ default: m.InboxModal })),
);
const SettingsModal = lazy(() =>
  import('./features/home/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);

const MurimFallback: React.FC = () => (
  <div className="flex h-full w-full items-center justify-center">
    <div className="obsidian-glass flex items-center gap-2.5 rounded-2xl border border-amber-500/35 px-4 py-3 text-xs font-display font-bold text-amber-200">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
      <span>Membuka Aula Murim...</span>
    </div>
  </div>
);

export function App() {
  const g = useGame();
  const hasOpenModal = Object.values(g.modals).some(Boolean);

  useAndroidLifecycle({
    onPersist: g.persistNow,
    hasOpenModal,
    closeTopModal: g.closeTopModal,
    activeTab: g.activeTab,
    onReturnHome: () => g.setActiveTab('home'),
  });

  return (
    <div className="app-safe-shell flex h-[100dvh] flex-col overflow-hidden bg-[#0a090d] text-[#f2ece1]">
      <Header />
      <WorldFeedTicker visible={g.state.uiPrefs.showTicker} onToggle={g.handleToggleTicker} />

      <main className="compact-main flex-1 overflow-hidden p-2 min-h-0">
        <Suspense fallback={<MurimFallback />}>
          {g.activeTab === 'home' && <HomeScreen />}
          {g.activeTab === 'forge' && <ForgeHubScreen />}
          {g.activeTab === 'heroes' && <HeroScreen />}
          {g.activeTab === 'shop' && (
            <ShopScreen
              state={g.state}
              onSellItem={g.handleSellItem}
              onNegotiate={g.handleNegotiate}
              onBuyMaterial={g.handleBuyMaterial}
              onBuyPotion={g.handleBuyPotion}
              onFulfillSectOrder={g.handleFulfillSectOrder}
              onRefreshSectOrders={g.handleRefreshSectOrders}
              onBulkSellFreeItems={g.handleBulkSellFreeItems}
              onBuyDailyKiosk={g.handleBuyDailyKiosk}
              onBuyExchangeShop={g.handleBuyExchangeShop}
              onCreatePlayerAuction={g.handleCreatePlayerAuction}
              onClaimAuction={g.handleClaimAuction}
              onBidMarketAuction={g.handleBidMarketAuction}
              onBuyoutMarketAuction={g.handleBuyoutMarketAuction}
              onClaimWonMarketAuction={g.handleClaimWonMarketAuction}
              onRefreshMarketAuctions={g.handleRefreshMarketAuctions}
              onBuyBlackMarket={g.handleBuyBlackMarket}
              onPatchAutomation={g.handlePatchAutomation}
              onOpenAlchemy={() => g.setModal('alchemy', true)}
              onToast={g.pushToast}
            />
          )}
          {g.activeTab === 'inventory' && <InventoryScreen />}
          {g.activeTab === 'expedition' && (
            <ExpeditionScreen
              state={g.state}
              onStartExpedition={g.handleStartExpedition}
              onClaimExpedition={g.handleClaimExpedition}
              onChallengeAbyss={g.handleChallengeAbyss}
              onAttackBoss={g.handleAttackBoss}
              onClaimBossReward={g.handleClaimBossReward}
              onPatchAutomation={g.handlePatchAutomation}
              onPatchSquad={g.handlePatchSquad}
              onUnlockSquad={g.handleUnlockSquad}
              onOpenRelicChest={() => g.setModal('relic', true)}
              onOpenHeroes={() => g.setActiveTab('heroes')}
              onToast={g.pushToast}
            />
          )}
        </Suspense>
      </main>

      <BottomNav />
      <ToastStack />

      <Suspense fallback={null}>
        {g.modals.autoHub && (
          <AutoHubModal
            state={g.state}
            onPatchAutomation={g.handlePatchAutomation}
            onToggleElixirAuto={g.handleToggleElixirAuto}
            onClose={() => g.setModal('autoHub', false)}
          />
        )}
        {g.modals.alchemy && (
          <AlchemyModal
            state={g.state}
            onUsePotion={g.handleUsePotion}
            onCraftPotion={g.handleCraftPotion}
            onBuyPotion={g.handleBuyPotion}
            onCraftPermanentPill={g.handleCraftPermanentPill}
            onToggleAutoRestock={() =>
              g.handlePatchAutomation({ autoRestockPotions: !g.state.automation.autoRestockPotions })
            }
            onToggleAutoQi={() =>
              g.handlePatchAutomation({ autoPotionQi: !g.state.automation.autoPotionQi })
            }
            onClose={() => g.setModal('alchemy', false)}
          />
        )}
        {g.modals.codex && (
          <CodexModal
            state={g.state}
            onClaimEntry={g.handleClaimCodexEntry}
            onClaimAll={g.handleClaimAllCodex}
            onClose={() => g.setModal('codex', false)}
          />
        )}
        {g.modals.relic && (
          <RelicChestModal
            state={g.state}
            onPull={g.handleRelicPull}
            onClose={() => g.setModal('relic', false)}
          />
        )}
        {g.modals.inbox && (
          <InboxModal
            state={g.state}
            onClaimMail={g.handleClaimMail}
            onClaimAllMail={g.handleClaimAllRewards}
            onRedeemCode={g.handleRedeemCode}
            onClose={() => g.setModal('inbox', false)}
          />
        )}
        {g.modals.liveOps && (
          <LiveOpsDrawer
            state={g.state}
            onClose={() => g.setModal('liveOps', false)}
            onClaimMission={g.handleClaimMission}
            onClaimLogin={g.handleClaimLogin}
            onClaimPassLevel={g.handleClaimPassLevel}
            onClaimAchievement={g.handleClaimAchievement}
            onClaimAllRewards={g.handleClaimAllRewards}
            onToggleAutoClaim={() =>
              g.handlePatchAutomation({ autoClaim: !g.state.automation.autoClaim })
            }
            onSelectTitle={g.handleSelectTitle}
          />
        )}
        {g.modals.leaderboard && (
          <LeaderboardModal
            state={g.state}
            playerTeamCp={g.totalRosterCp}
            onRenameWorkshop={g.handleRenameWorkshop}
            onClose={() => g.setModal('leaderboard', false)}
          />
        )}
        {g.modals.settings && (
          <SettingsModal
            state={g.state}
            lastSavedAt={g.lastSavedAt}
            onManualSave={() => {
              g.persistNow();
              g.pushToast('Progres berhasil disimpan!', 'jade');
            }}
            onImportState={g.handleImportState}
            onResetState={g.handleResetState}
            onAudioChange={g.handleAudioChange}
            onToast={g.pushToast}
            onClose={() => g.setModal('settings', false)}
          />
        )}
        {g.modals.upgrades && <UpgradeModal />}
        {g.modals.topUp && <TopUpModal />}
      </Suspense>
      <OfflineRewardModal />
    </div>
  );
}

export default App;
