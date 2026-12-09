import React from 'react';
import { Cloud, Moon, Plus, Radio, RefreshCw, Smartphone, Sun, User } from 'lucide-react';
import { AccountStatus, AppSettings, ColorScheme, CurrencyCode, NavTab } from '../../types';
import { NAV_ITEMS } from './Sidebar';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  settings: AppSettings;
  fxRate: number;
  wsConnected: boolean;
  measuredIntervalMs: number;
  isStandalone: boolean;
  accountStatus: AccountStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenAddModal: () => void;
  onOpenInstallModal: () => void;
  onOpenAccountModal: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  overview: '資產總覽',
  holdings: '持倉明細',
  transactions: '交易紀錄',
  analytics: '損益分析',
  expenses: '消費收支',
  settings: '報價與設定',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  settings,
  fxRate,
  wsConnected,
  measuredIntervalMs,
  isStandalone,
  accountStatus,
  onUpdateSettings,
  onOpenAddModal,
  onOpenInstallModal,
  onOpenAccountModal,
}) => {
  const toggleCurrency = (c: CurrencyCode) => {
    if (settings.display_currency !== c) {
      onUpdateSettings({ display_currency: c });
    }
  };

  const toggleColorScheme = (scheme: ColorScheme) => {
    if (settings.color_scheme !== scheme) {
      onUpdateSettings({ color_scheme: scheme });
    }
  };

  const toggleTheme = () => {
    onUpdateSettings({ theme: settings.theme === 'black' ? 'light' : 'black' });
  };

  return (
    <>
      <header
        className="sticky top-0 z-30 h-14 md:h-16 px-3.5 md:px-7 border-b border-hairline backdrop-blur-md flex items-center justify-between gap-2 pt-[env(safe-area-inset-top)]"
        style={{ backgroundColor: 'var(--bg-header)' }}
      >
        {/* Left: Page Title & Live Badge */}
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[15px] md:text-[18px] font-semibold tracking-[-0.02em] text-ink truncate">
            {TAB_TITLES[activeTab]}
          </h1>
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-2 border border-hairline text-[11px] text-ink-subtle">
            <Radio
              className="w-3 h-3"
              style={{ color: wsConnected ? 'var(--market-up)' : 'var(--market-down)' }}
            />
            <span className="font-mono-num">
              {wsConnected ? `LIVE ${measuredIntervalMs}ms` : 'RECONNECTING'}
            </span>
          </div>
          <span
            className="lg:hidden w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: wsConnected ? 'var(--market-up)' : 'var(--market-down)' }}
          />
        </div>

        {/* Right: FX, Theme Toggle, Currency Switch, Color Scheme, Install App, Add CTA */}
        <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface-1 border border-hairline text-[12px] text-ink-subtle">
            <span>USD/TWD</span>
            <span className="font-mono-num text-ink-muted font-medium">{fxRate.toFixed(2)}</span>
          </div>

          {/* Pure Black / Light Theme Toggle */}
          <button
            onClick={toggleTheme}
            title={settings.theme === 'black' ? '切換為白底模式' : '切換為純黑模式'}
            className="p-2 md:px-2.5 md:py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-ink-muted hover:text-ink transition-colors flex items-center gap-1.5 text-[12px] cursor-pointer"
          >
            {settings.theme === 'black' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">白底</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-accent" />
                <span className="hidden lg:inline">純黑</span>
              </>
            )}
          </button>

          {/* Display Currency Pill Toggle */}
          <div className="flex items-center p-0.5 rounded-full bg-surface-1 border border-hairline">
            {(['TWD', 'USD'] as CurrencyCode[]).map((c) => (
              <button
                key={c}
                onClick={() => toggleCurrency(c)}
                className={`px-2 md:px-2.5 py-1 rounded-full text-[11px] md:text-[12px] font-mono-num transition-colors cursor-pointer ${
                  settings.display_currency === c
                    ? 'bg-accent text-white font-medium'
                    : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {/* Color Convention Pill Toggle */}
          <button
            onClick={() => toggleColorScheme(settings.color_scheme === 'us' ? 'tw' : 'us')}
            title="切換漲跌顏色慣例"
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-ink-subtle" />
            <span className="hidden md:inline">
              {settings.color_scheme === 'us' ? '綠漲紅跌' : '紅漲綠跌'}
            </span>
          </button>

          {/* Unified Account & Cloud Sync Button */}
          <button
            onClick={onOpenAccountModal}
            title="統一帳號登入與雲端同步"
            className={`p-1.5 md:px-3 md:py-1.5 rounded-full border text-[12px] flex items-center gap-1.5 cursor-pointer transition-colors ${
              accountStatus.loggedIn
                ? 'bg-surface-2 hover:bg-surface-3 border-hairline text-ink'
                : 'bg-surface-2 hover:bg-surface-3 border-hairline text-ink-muted hover:text-ink'
            }`}
          >
            {accountStatus.loggedIn && accountStatus.avatarUrl ? (
              <img
                src={accountStatus.avatarUrl}
                alt={accountStatus.username}
                className="w-4 h-4 rounded-full"
              />
            ) : accountStatus.loggedIn ? (
              <Cloud className="w-3.5 h-3.5 text-[var(--market-up)]" />
            ) : (
              <User className="w-3.5 h-3.5 text-accent" />
            )}
            <span className="hidden lg:inline max-w-[96px] truncate">
              {accountStatus.loggedIn ? accountStatus.username : '帳號同步'}
            </span>
          </button>

          {/* PWA Install Button */}
          {!isStandalone && (
            <button
              onClick={onOpenInstallModal}
              title="加入主畫面 / App 版連結"
              className="p-2 md:px-3 md:py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-accent" />
              <span className="hidden xl:inline">App 版</span>
            </button>
          )}

          {/* Primary Indigo Pill Action */}
          <button
            onClick={onOpenAddModal}
            className="flex items-center gap-1 px-3 py-1.5 md:px-3.5 md:py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] md:text-[13px] font-medium transition-colors cursor-pointer shadow-[0_0_20px_rgba(94,106,210,0.22)]"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">新增資產</span>
          </button>
        </div>
      </header>

      {/* Mobile Native-App Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-hairline backdrop-blur-lg grid grid-cols-6 pt-1.5 pb-[calc(0.35rem+env(safe-area-inset-bottom))]"
        style={{ backgroundColor: 'var(--bg-nav-mobile)' }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 cursor-pointer ${
                active ? 'text-accent font-medium' : 'text-ink-subtle'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="text-[10px] leading-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
