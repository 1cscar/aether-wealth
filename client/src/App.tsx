import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Layout/Sidebar';
import { TopBar } from './components/Layout/TopBar';
import { UpdateBanner } from './components/Layout/UpdateBanner';
import { InstallAppModal } from './components/Layout/InstallAppModal';
import { AccountSyncModal } from './components/Account/AccountSyncModal';
import { LocalAuthGate } from './components/Auth/LocalAuthGate';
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
import { useLocalAuth } from './hooks/useLocalAuth';
import { EnrichedHolding, Holding, NavTab, RuntimeMode, VersionCheckResult } from './types';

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
  const [versionInfo, setVersionInfo] = useState<VersionCheckResult | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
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

  const {
    authStatus: localAuth,
    authLoading,
    registerLocal,
    loginLocal,
    logoutLocal,
    updateProfile,
  } = useLocalAuth(runtimeMode);

  const checkVersion = useCallback(
    async (force = false) => {
      if (runtimeMode !== 'server') return;
      try {
        const res = await fetch(`/api/version/check${force ? '?force=1' : ''}`);
        if (res.ok) {
          const data = (await res.json()) as VersionCheckResult;
          setVersionInfo(data);
        }
      } catch {
        // ignore offline check
      }
    },
    [runtimeMode],
  );

  useEffect(() => {
    if (runtimeMode === 'server') {
      checkVersion(false);
    }
  }, [runtimeMode, checkVersion]);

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

  if (authLoading || runtimeMode === 'detecting') {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center text-[13px] text-ink-subtle">
        正在啟動 AetherWealth 並驗證本機帳戶...
      </div>
    );
  }

  if (!localAuth.loggedIn) {
    return (
      <LocalAuthGate
        authStatus={localAuth}
        onRegister={registerLocal}
        onLogin={loginLocal}
      />
    );
  }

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
            runtimeMode={runtimeMode}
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
          isStandalone={pwa.isStandalone}
          localAuth={localAuth}
          onUpdateSettings={updateSettings}
          onOpenAddModal={openAddModal}
          onOpenInstallModal={() => setInstallModalOpen(true)}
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
                  localAuth={localAuth}
                  accountStatus={accountStatus}
                  versionInfo={versionInfo}
                  runtimeMode={runtimeMode}
                  onUpdateSettings={updateSettings}
                  onCreateCategory={createCategory}
                  onUpdateLocalProfile={updateProfile}
                  onLogoutLocal={logoutLocal}
                  onCheckUpdate={() => checkVersion(true)}
                  onTriggerUpdate={async () => {
                    await fetch('/api/version/update', { method: 'POST' });
                    setTimeout(() => window.location.reload(), 2000);
                  }}
                  onResetDemo={resetDemoData}
                  onClearAll={clearAllData}
                  onOpenInstallModal={() => setInstallModalOpen(true)}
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

      <InstallAppModal
        open={installModalOpen}
        runtimeMode={runtimeMode}
        canNativeInstall={pwa.canNativeInstall}
        isIos={pwa.isIos}
        isStandalone={pwa.isStandalone}
        localAuth={localAuth}
        accountStatus={accountStatus}
        onPromptInstall={pwa.promptInstall}
        onOpenCloudSyncModal={() => setAccountModalOpen(true)}
        onClose={() => setInstallModalOpen(false)}
      />

      <AccountSyncModal
        open={accountModalOpen}
        runtimeMode={runtimeMode}
        accountStatus={accountStatus}
        localAuth={localAuth}
        onClose={() => setAccountModalOpen(false)}
        onLogin={loginAccount}
        onSyncNow={syncAccountNow}
        onLogout={logoutAccount}
      />
    </div>
  );
}

export default App;
