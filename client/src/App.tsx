import { useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Layout/Sidebar';
import { TopBar } from './components/Layout/TopBar';
import { InstallAppModal } from './components/Layout/InstallAppModal';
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
import { useQuoteStream } from './hooks/useQuoteStream';
import { usePortfolio } from './hooks/usePortfolio';
import { usePwaInstall } from './hooks/usePwaInstall';
import { EnrichedHolding, Holding, NavTab, RuntimeMode } from './types';

export function App() {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>('detecting');
  const [holdingsForStream, setHoldingsForStream] = useState<Holding[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [drawerHoldingId, setDrawerHoldingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<EnrichedHolding | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 && window.innerWidth < 1280 : false,
  );
  const [lightsplitNotice, setLightsplitNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const pwa = usePwaInstall();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as NavTab | null;
    const lsState = params.get('lightsplit');
    const lsErr = params.get('lightsplit_error');

    if (tabParam && ['overview', 'holdings', 'transactions', 'analytics', 'expenses', 'settings'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (lsState === 'connected') {
      setLightsplitNotice({ type: 'success', text: '已成功登入 Lightsplit，正在載入您的既有帳本！' });
      window.history.replaceState({}, '', './');
    } else if (lsErr) {
      setLightsplitNotice({ type: 'error', text: `Lightsplit 授權失敗：${lsErr}` });
      window.history.replaceState({}, '', './');
    }
  }, []);

  const {
    quotes,
    sparklines,
    fxRate,
    intervalMs,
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
    updateSettings,
    addHolding,
    updateHolding,
    deleteHolding,
    addTransaction,
    deleteTransaction,
    createCategory,
    resetDemoData,
    clearAllData,
    loginAccount,
    syncAccountNow,
    logoutAccount,
  } = usePortfolio(runtimeMode, setRuntimeMode, quotes, sparklines, fxRate);

  useEffect(() => {
    setHoldingsForStream(holdings);
  }, [holdings]);

  const drawerHolding = useMemo(
    () => enrichedHoldings.find((h) => h.id === drawerHoldingId) ?? null,
    [enrichedHoldings, drawerHoldingId],
  );

  const holdingSignature = useMemo(
    () => enrichedHoldings.map((h) => `${h.id}:${h.quantity}`).join(','),
    [enrichedHoldings],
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
    <div className="min-h-screen flex bg-canvas text-ink">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        wsConnected={wsConnected}
        measuredIntervalMs={measuredIntervalMs}
        providerHealth={providerHealth}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-0">
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          settings={settings}
          fxRate={fxRate}
          wsConnected={wsConnected}
          measuredIntervalMs={measuredIntervalMs}
          isStandalone={pwa.isStandalone}
          accountStatus={accountStatus}
          onUpdateSettings={updateSettings}
          onOpenAddModal={openAddModal}
          onOpenInstallModal={() => setInstallModalOpen(true)}
          onOpenAccountModal={() => setAccountModalOpen(true)}
        />

        <main className="flex-1 p-3.5 md:p-6 lg:p-7 max-w-[1440px] w-full mx-auto space-y-5 md:space-y-6">
          {runtimeMode === 'cloud' && !accountStatus.loggedIn && enrichedHoldings.length === 0 && !loading && (
            <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-3 border-accent/40">
              <div>
                <div className="text-[14px] font-semibold text-ink">
                  歡迎使用手機／雲端同步版 AetherWealth
                </div>
                <div className="text-[12.5px] text-ink-subtle mt-0.5">
                  登入與電腦版相同的 GitHub 帳號，立即同步您的持倉資產、交易紀錄與收支！
                </div>
              </div>
              <button
                onClick={() => setAccountModalOpen(true)}
                className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
              >
                登入統一帳號同步
              </button>
            </div>
          )}

          {loading ? (
            <div className="h-64 flex items-center justify-center text-[13px] text-ink-subtle">
              正在載入資產組合與即時報價引擎...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <>
                  <HeroNetWorth
                    summary={summary}
                    currency={settings.display_currency}
                    holdingCount={enrichedHoldings.length}
                    intervalMs={intervalMs}
                  />

                  <LiveTickerStrip
                    holdings={enrichedHoldings}
                    directions={directions}
                    onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6">
                    <div className="lg:col-span-8">
                      <PortfolioChart
                        currency={settings.display_currency}
                        theme={settings.theme}
                        runtimeMode={runtimeMode}
                        liveNetWorth={summary.totalNetWorth}
                        liveCost={summary.totalCost}
                        holdingSignature={holdingSignature}
                      />
                    </div>
                    <div className="lg:col-span-4">
                      <AllocationChart
                        summary={summary}
                        currency={settings.display_currency}
                        theme={settings.theme}
                        onSelectCategory={(catId) => {
                          setSelectedCategory(catId);
                          setActiveTab('holdings');
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-[15px] font-medium text-ink">主要持倉即時損益</h2>
                      <button
                        onClick={() => setActiveTab('holdings')}
                        className="text-[12.5px] text-accent hover:underline cursor-pointer"
                      >
                        檢視完整管理表 →
                      </button>
                    </div>
                    <HoldingsTable
                      holdings={enrichedHoldings}
                      categories={categories}
                      currency={settings.display_currency}
                      directions={directions}
                      selectedCategory={selectedCategory}
                      onSelectCategory={setSelectedCategory}
                      onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                      onEditHolding={openEditModal}
                      onDeleteHolding={deleteHolding}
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
                  directions={directions}
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                  onSelectHolding={(h) => setDrawerHoldingId(h.id)}
                  onEditHolding={openEditModal}
                  onDeleteHolding={deleteHolding}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  transactions={transactions}
                  holdings={enrichedHoldings}
                  onAddTransaction={addTransaction}
                  onDeleteTransaction={deleteTransaction}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  holdings={enrichedHoldings}
                  summary={summary}
                  currency={settings.display_currency}
                  colorScheme={settings.color_scheme}
                  theme={settings.theme}
                />
              )}

              {activeTab === 'expenses' && (
                <ExpensesView
                  transactions={transactions}
                  displayCurrency={settings.display_currency}
                  fxRate={fxRate}
                  lightsplitNotice={lightsplitNotice}
                  onAddTransaction={addTransaction}
                  onDeleteTransaction={deleteTransaction}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  categories={categories}
                  providerHealth={providerHealth}
                  wsConnected={wsConnected}
                  measuredIntervalMs={measuredIntervalMs}
                  onUpdateSettings={updateSettings}
                  onCreateCategory={createCategory}
                  onResetDemo={resetDemoData}
                  onClearAll={clearAllData}
                  onOpenInstallModal={() => setInstallModalOpen(true)}
                />
              )}
            </>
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
        categories={categories}
        onClose={() => setModalOpen(false)}
        onSaveNew={addHolding}
        onSaveEdit={updateHolding}
      />

      <InstallAppModal
        open={installModalOpen}
        canNativeInstall={pwa.canNativeInstall}
        isIos={pwa.isIos}
        isStandalone={pwa.isStandalone}
        onPromptInstall={pwa.promptInstall}
        onClose={() => setInstallModalOpen(false)}
      />

      <AccountSyncModal
        open={accountModalOpen}
        runtimeMode={runtimeMode}
        accountStatus={accountStatus}
        onClose={() => setAccountModalOpen(false)}
        onLogin={loginAccount}
        onSyncNow={syncAccountNow}
        onLogout={logoutAccount}
      />
    </div>
  );
}

export default App;
