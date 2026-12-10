import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { NAV_ITEMS, Sidebar } from './components/Layout/Sidebar';
import { TopBar } from './components/Layout/TopBar';
import { UpdateBanner } from './components/Layout/UpdateBanner';
import { AccountSyncModal } from './components/Account/AccountSyncModal';
import { HeroNetWorth } from './components/Overview/HeroNetWorth';
import { PortfolioChart } from './components/Overview/PortfolioChart';
import { AllocationChart } from './components/Overview/AllocationChart';
import { LiveTickerStrip } from './components/Overview/LiveTickerStrip';
import { HoldingsTable } from './components/Holdings/HoldingsTable';
import { AssetDetailDrawer } from './components/Holdings/AssetDetailDrawer';
import { AddAssetModal } from './components/Holdings/AddAssetModal';
import { TransactionsView } from './components/Transactions/TransactionsView';
import { AnalyticsView } from './components/Analytics/AnalyticsView';
import { ExpensesView } from './components/Expenses/ExpensesView';
import { SettingsView } from './components/Settings/SettingsView';
import { SPRING_SMOOTH } from './components/Motion/MotionPrimitives';
import { UndoToast, UndoToastItem } from './components/Motion/UndoToast';
import { PrivacyProvider } from './contexts/PrivacyContext';
import { useQuoteStream } from './hooks/useQuoteStream';
import { usePortfolio } from './hooks/usePortfolio';
import { lightsplitClient } from './sync/lightsplitClient';
import { EnrichedHolding, Holding, NavTab, RuntimeMode, VersionCheckResult } from './types';
import { applyWebUpdate, checkWebVersionUpdate } from './utils/version';

const TAB_ORDER: NavTab[] = NAV_ITEMS.map((item) => item.id);

const TAB_SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir >= 0 ? 32 : -32,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir >= 0 ? -32 : 32,
    opacity: 0,
  }),
};

export function App() {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>('cloud');
  const [holdingsForStream, setHoldingsForStream] = useState<Holding[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [slideDir, setSlideDir] = useState<number>(1);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [drawerHoldingId, setDrawerHoldingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<EnrichedHolding | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionCheckResult | null>(null);
  const [lastVersionCheckAt, setLastVersionCheckAt] = useState<number | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [undoItem, setUndoItem] = useState<UndoToastItem | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 && window.innerWidth < 1280 : false,
  );
  const [lightsplitNotice, setLightsplitNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lightsplitRefreshKey, setLightsplitRefreshKey] = useState(0);
  const oauthHandledRef = useRef(false);

  const handleSelectTab = useCallback((nextTab: NavTab) => {
    setActiveTab((prevTab) => {
      if (prevTab === nextTab) return prevTab;
      const prevIdx = TAB_ORDER.indexOf(prevTab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      setSlideDir(nextIdx >= prevIdx ? 1 : -1);
      return nextTab;
    });
  }, []);

  // Handle URL tab params + browser-native Lightsplit OAuth 2.1 callback
  useEffect(() => {
    if (oauthHandledRef.current) return;
    oauthHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as NavTab | null;
    const code = params.get('code');
    const state = params.get('state');
    const oauthErr = params.get('error') || params.get('lightsplit_error');
    const lsState = params.get('lightsplit');

    if (tabParam && TAB_ORDER.includes(tabParam)) {
      setActiveTab(tabParam);
    }

    if (code && state && lightsplitClient.hasPendingOAuthState(state)) {
      window.history.replaceState({}, '', window.location.pathname);
      setActiveTab('expenses');
      setLightsplitNotice({ type: 'success', text: '正在完成 Lightsplit 安全授權與帳本連線...' });
      lightsplitClient
        .handleCallback(code, state)
        .then(() => {
          setLightsplitRefreshKey((k) => k + 1);
          setLightsplitNotice({
            type: 'success',
            text: '已成功登入 Lightsplit，正在讀取您帳號內的既有帳本！',
          });
        })
        .catch((err) => {
          setLightsplitNotice({
            type: 'error',
            text: err instanceof Error ? err.message : 'Lightsplit 授權失敗',
          });
        });
      return;
    }

    if (lsState === 'connected') {
      setActiveTab('expenses');
      setLightsplitNotice({ type: 'success', text: '已成功登入 Lightsplit，正在載入您的既有帳本！' });
      window.history.replaceState({}, '', window.location.pathname);
    } else if (oauthErr) {
      setActiveTab('expenses');
      setLightsplitNotice({ type: 'error', text: `Lightsplit 授權失敗：${oauthErr}` });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const {
    quotes,
    sparklines,
    fxRate,
    measuredIntervalMs,
    providerHealth,
    wsConnected,
    directions,
  } = useQuoteStream(runtimeMode, holdingsForStream);

  const {
    loading,
    holdings,
    enrichedHoldings,
    categories,
    transactions,
    settings,
    summary,
    accountStatus,
    toDisplay,
    updateSettings,
    addHolding,
    updateHolding,
    deleteHolding,
    restoreHolding,
    addTransaction,
    deleteTransaction,
    restoreTransaction,
    createCategory,
    resetDemoData,
    clearAllData,
    loginAccount,
    syncAccountNow,
    logoutAccount,
  } = usePortfolio(runtimeMode, setRuntimeMode, quotes, sparklines, fxRate);

  const checkVersion = useCallback(async () => {
    const info = await checkWebVersionUpdate();
    setVersionInfo(info);
    setLastVersionCheckAt(Date.now());
    if (info.hasUpdate) setUpdateBannerDismissed(false);
  }, []);

  useEffect(() => {
    checkVersion();
    const timer = window.setInterval(checkVersion, 600_000);
    return () => window.clearInterval(timer);
  }, [checkVersion]);

  useEffect(() => {
    setHoldingsForStream(holdings);
  }, [holdings]);

  const drawerHolding = useMemo(
    () => enrichedHoldings.find((h) => h.id === drawerHoldingId) ?? null,
    [enrichedHoldings, drawerHoldingId],
  );

  const handleDeleteHoldingWithUndo = useCallback(
    async (id: number) => {
      const removed = await deleteHolding(id);
      if (removed) {
        setUndoItem({
          id: `holding-${removed.syncId}-${Date.now()}`,
          label: `已刪除 ${removed.label}`,
          onUndo: () => restoreHolding(removed.syncId),
        });
      }
    },
    [deleteHolding, restoreHolding],
  );

  const handleDeleteTxWithUndo = useCallback(
    async (id: number) => {
      const removed = await deleteTransaction(id);
      if (removed) {
        setUndoItem({
          id: `tx-${removed.syncId}-${Date.now()}`,
          label: `已刪除紀錄：${removed.label}`,
          onUndo: () => restoreTransaction(removed.syncId),
        });
      }
    },
    [deleteTransaction, restoreTransaction],
  );

  const openAddModal = () => {
    setEditingHolding(null);
    setModalOpen(true);
  };

  const openEditModal = (h: EnrichedHolding) => {
    setEditingHolding(h);
    setModalOpen(true);
  };

  return (
    <PrivacyProvider>
      <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex bg-canvas text-ink">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          wsConnected={wsConnected}
          measuredIntervalMs={measuredIntervalMs}
          providerHealth={providerHealth}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />

        <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-0">
          {!updateBannerDismissed && (
            <UpdateBanner
              versionInfo={versionInfo}
              onDismiss={() => setUpdateBannerDismissed(true)}
            />
          )}

          <TopBar
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            settings={settings}
            fxRate={fxRate}
            wsConnected={wsConnected}
            measuredIntervalMs={measuredIntervalMs}
            accountStatus={accountStatus}
            onUpdateSettings={updateSettings}
            onOpenAddModal={openAddModal}
            onOpenAccountModal={() => setAccountModalOpen(true)}
          />

          <main className="flex-1 p-3.5 md:p-6 lg:p-7 max-w-[1440px] w-full mx-auto overflow-x-clip">
            {loading ? (
              <div className="h-64 flex items-center justify-center text-[13px] text-ink-subtle">
                正在載入資產組合與即時報價引擎...
              </div>
            ) : (
              <AnimatePresence mode="wait" custom={slideDir} initial={false}>
                <motion.div
                  key={activeTab}
                  custom={slideDir}
                  variants={TAB_SLIDE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={SPRING_SMOOTH}
                  className="space-y-5 md:space-y-6"
                >
                  {activeTab === 'overview' && (
                    <>
                      <HeroNetWorth
                        summary={summary}
                        currency={settings.display_currency}
                        holdingCount={enrichedHoldings.length}
                      />

                      <LiveTickerStrip
                        holdings={enrichedHoldings}
                        currency={settings.display_currency}
                        toDisplay={(amt, from) => toDisplay(amt, from, settings.display_currency)}
                        directions={directions}
                        onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                      />

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6">
                        <div className="lg:col-span-8">
                          <PortfolioChart
                            currency={settings.display_currency}
                            theme={settings.theme}
                            colorScheme={settings.color_scheme}
                            runtimeMode={runtimeMode}
                            holdings={enrichedHoldings}
                            transactions={transactions}
                            fxRate={fxRate}
                            liveNetWorth={summary.totalNetWorth}
                            liveCost={summary.totalCost}
                          />
                        </div>
                        <div className="lg:col-span-4">
                          <AllocationChart
                            summary={summary}
                            currency={settings.display_currency}
                            theme={settings.theme}
                            onSelectCategory={(catId) => {
                              setSelectedCategory(catId);
                              handleSelectTab('holdings');
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h2 className="text-[15px] font-medium text-ink">主要持倉即時損益</h2>
                          <button
                            onClick={() => handleSelectTab('holdings')}
                            className="text-[12.5px] text-accent hover:underline cursor-pointer btn-press"
                          >
                            檢視完整管理表 →
                          </button>
                        </div>
                        <HoldingsTable
                          holdings={enrichedHoldings}
                          categories={categories}
                          currency={settings.display_currency}
                          toDisplay={(amt, from) => toDisplay(amt, from, settings.display_currency)}
                          directions={directions}
                          selectedCategory={selectedCategory}
                          onSelectCategory={setSelectedCategory}
                          onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                          onEditHolding={openEditModal}
                          onDeleteHolding={handleDeleteHoldingWithUndo}
                          compact
                        />
                      </div>
                    </>
                  )}

                  {activeTab === 'holdings' && (
                    <HoldingsTable
                      holdings={enrichedHoldings}
                      categories={categories}
                      currency={settings.display_currency}
                      toDisplay={(amt, from) => toDisplay(amt, from, settings.display_currency)}
                      directions={directions}
                      selectedCategory={selectedCategory}
                      onSelectCategory={setSelectedCategory}
                      onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                      onEditHolding={openEditModal}
                      onDeleteHolding={handleDeleteHoldingWithUndo}
                    />
                  )}

                  {activeTab === 'transactions' && (
                    <TransactionsView
                      transactions={transactions}
                      holdings={enrichedHoldings}
                      displayCurrency={settings.display_currency}
                      fxRate={fxRate}
                      onAddTransaction={addTransaction}
                      onDeleteTransaction={handleDeleteTxWithUndo}
                    />
                  )}

                  {activeTab === 'analytics' && (
                    <AnalyticsView
                      holdings={enrichedHoldings}
                      transactions={transactions}
                      summary={summary}
                      currency={settings.display_currency}
                      colorScheme={settings.color_scheme}
                      theme={settings.theme}
                      fxRate={fxRate}
                    />
                  )}

                  {activeTab === 'expenses' && (
                    <ExpensesView
                      transactions={transactions}
                      displayCurrency={settings.display_currency}
                      fxRate={fxRate}
                      lightsplitNotice={lightsplitNotice}
                      lightsplitRefreshKey={lightsplitRefreshKey}
                      onAddTransaction={addTransaction}
                      onDeleteTransaction={handleDeleteTxWithUndo}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsView
                      settings={settings}
                      categories={categories}
                      providerHealth={providerHealth}
                      wsConnected={wsConnected}
                      measuredIntervalMs={measuredIntervalMs}
                      accountStatus={accountStatus}
                      versionInfo={versionInfo}
                      lastVersionCheckAt={lastVersionCheckAt}
                      onUpdateSettings={updateSettings}
                      onCreateCategory={createCategory}
                      onSyncNow={syncAccountNow}
                      onLogoutAccount={logoutAccount}
                      onCheckUpdate={checkVersion}
                      onTriggerUpdate={applyWebUpdate}
                      onResetDemo={resetDemoData}
                      onClearAll={clearAllData}
                      onOpenCloudSyncModal={() => setAccountModalOpen(true)}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        <AssetDetailDrawer
          holding={drawerHolding}
          currency={settings.display_currency}
          theme={settings.theme}
          runtimeMode={runtimeMode}
          transactions={transactions}
          onClose={() => setDrawerHoldingId(null)}
          onEdit={openEditModal}
          onAddTransaction={async (payload) => {
            await addTransaction(payload);
          }}
        />

        <AddAssetModal
          open={modalOpen}
          runtimeMode={runtimeMode}
          editingHolding={editingHolding}
          holdings={enrichedHoldings}
          transactions={transactions}
          categories={categories}
          fxRate={fxRate}
          displayCurrency={settings.display_currency}
          onClose={() => setModalOpen(false)}
          onSaveNew={addHolding}
          onSaveEdit={updateHolding}
          onTradeHolding={async (payload) => {
            await addTransaction(payload);
          }}
        />

        <AccountSyncModal
          open={accountModalOpen}
          accountStatus={accountStatus}
          onClose={() => setAccountModalOpen(false)}
          onLogin={loginAccount}
          onSyncNow={syncAccountNow}
          onLogout={logoutAccount}
        />

        <UndoToast item={undoItem} onDismiss={() => setUndoItem(null)} />
      </div>
    </MotionConfig>
    </PrivacyProvider>
  );
}

export default App;
