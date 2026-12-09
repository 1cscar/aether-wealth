import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Layout/Sidebar';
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
import { useQuoteStream } from './hooks/useQuoteStream';
import { usePortfolio } from './hooks/usePortfolio';
import { EnrichedHolding, Holding, NavTab, RuntimeMode, VersionCheckResult } from './types';
import { applyWebUpdate, checkWebVersionUpdate } from './utils/version';

export function App() {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>('cloud');
  const [holdingsForStream, setHoldingsForStream] = useState<Holding[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [drawerHoldingId, setDrawerHoldingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<EnrichedHolding | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [versionInfo, setVersionInfo] = useState<VersionCheckResult | null>(null);
  const [lastVersionCheckAt, setLastVersionCheckAt] = useState<number | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 && window.innerWidth < 1280 : false,
  );
  const [lightsplitNotice, setLightsplitNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
    toDisplay,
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
        {!updateBannerDismissed && (
          <UpdateBanner
            versionInfo={versionInfo}
            onDismiss={() => setUpdateBannerDismissed(true)}
          />
        )}

        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          settings={settings}
          fxRate={fxRate}
          wsConnected={wsConnected}
          measuredIntervalMs={measuredIntervalMs}
          accountStatus={accountStatus}
          onUpdateSettings={updateSettings}
          onOpenAddModal={openAddModal}
          onOpenAccountModal={() => setAccountModalOpen(true)}
        />

        <main className="flex-1 p-3.5 md:p-6 lg:p-7 max-w-[1440px] w-full mx-auto space-y-5 md:space-y-6">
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
                        fxRate={fxRate}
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
                      toDisplay={(amt, from) => toDisplay(amt, from, settings.display_currency)}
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
                  toDisplay={(amt, from) => toDisplay(amt, from, settings.display_currency)}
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
        fxRate={fxRate}
        displayCurrency={settings.display_currency}
        onClose={() => setModalOpen(false)}
        onSaveNew={addHolding}
        onSaveEdit={updateHolding}
      />

      <AccountSyncModal
        open={accountModalOpen}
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
