import { useGame } from './core/GameContext';
import { Header } from './components/Header';
import { MaterialBar } from './components/MaterialBar';
import { WorldFeedTicker } from './components/WorldFeedTicker';
import { BottomNav } from './components/BottomNav';
import { ToastStack } from './components/ToastStack';
import { AutoHubModal } from './components/AutoHubModal';
import { UpgradeModal } from './components/UpgradeModal';
import { OfflineRewardModal } from './components/OfflineRewardModal';
import { ActiveBuffBar } from './features/alchemy/ActiveBuffBar';
import { AlchemyModal } from './features/alchemy/AlchemyModal';
import { HomeScreen } from './features/home/HomeScreen';
import { LiveOpsDrawer } from './features/home/LiveOpsDrawer';
import { LeaderboardModal } from './features/home/LeaderboardModal';
import { RelicChestModal } from './features/home/RelicChestModal';
import { InboxModal } from './features/home/InboxModal';
import { SettingsModal } from './features/home/SettingsModal';
import { ForgeCanvas as ForgeScreen } from './features/forge/ForgeScreen';
import { ShopTab as ShopScreen } from './features/shop/ShopScreen';
import { InventoryTab as InventoryScreen } from './features/inventory/InventoryScreen';
import { ExpeditionTab as ExpeditionScreen } from './features/expedition/ExpeditionScreen';

export function App() {
  const g = useGame();

  return (
    <div className="app-safe-shell flex h-[100dvh] flex-col overflow-hidden bg-[#0b0b0f] text-[#f2ece1]">
      <Header />
      <MaterialBar />
      <WorldFeedTicker
        items={g.worldFeed}
        visible={g.state.uiPrefs.showTicker}
        onToggle={g.handleToggleTicker}
      />
      <ActiveBuffBar />

      <main className="compact-main flex-1 overflow-hidden p-2.5 min-h-0">
        {g.activeTab === 'home' && <HomeScreen />}
        {g.activeTab === 'forge' && (
          <ForgeScreen
            state={g.state}
            onStartForge={g.handleStartForge}
            onCompleteForge={g.handleCompleteForge}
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
        {g.activeTab === 'shop' && (
          <ShopScreen
            state={g.state}
            onSellItem={g.handleSellItem}
            onNegotiate={g.handleNegotiate}
            onBuyMaterial={g.handleBuyMaterial}
            onListAuction={g.handleListAuction}
            onClaimAuction={g.handleClaimAuction}
            onBuyBlackMarket={g.handleBuyBlackMarket}
            onPatchAutomation={g.handlePatchAutomation}
            onOpenAlchemy={() => g.setModal('alchemy', true)}
            onToast={g.pushToast}
          />
        )}
        {g.activeTab === 'inventory' && (
          <InventoryScreen
            state={g.state}
            onToggleLock={g.handleToggleLock}
            onEnhance={g.handleEnhance}
            onAscendItem={g.handleAscendItem}
            onRollReforge={g.handleRollReforge}
            onApplyReforge={g.handleApplyReforge}
            onSocketGem={g.handleSocketGem}
            onUnsocketGem={g.handleUnsocketGem}
            onFuseGems={g.handleFuseGems}
            onFuseAllGems={g.handleFuseAllGems}
            onAscendGem={g.handleAscendGem}
            onSalvageOne={g.handleSalvageOne}
            onAutoSalvage={g.handleAutoSalvage}
            onToast={g.pushToast}
          />
        )}
        {g.activeTab === 'expedition' && (
          <ExpeditionScreen
            state={g.state}
            onEquipItem={g.handleEquipItem}
            onAutoEquipHero={g.handleAutoEquipHero}
            onAwakenHero={g.handleAwakenHero}
            onStartExpedition={g.handleStartExpedition}
            onClaimExpedition={g.handleClaimExpedition}
            onChallengeAbyss={g.handleChallengeAbyss}
            onAttackBoss={g.handleAttackBoss}
            onClaimBossReward={g.handleClaimBossReward}
            onPatchAutomation={g.handlePatchAutomation}
            onOpenRelicChest={() => g.setModal('relic', true)}
            onToast={g.pushToast}
          />
        )}
      </main>

      <BottomNav />
      <ToastStack />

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
          onToggleAutoRestock={() =>
            g.handlePatchAutomation({ autoRestockPotions: !g.state.automation.autoRestockPotions })
          }
          onToggleAutoQi={() =>
            g.handlePatchAutomation({ autoPotionQi: !g.state.automation.autoPotionQi })
          }
          onClose={() => g.setModal('alchemy', false)}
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
      <OfflineRewardModal />
    </div>
  );
}

export default App;
