import React from 'react';
import { motion } from 'framer-motion';
import { Cloud, Eye, EyeOff, Moon, Plus, Radio, RefreshCw, Sun } from 'lucide-react';
import { usePrivacy } from '../../contexts/PrivacyContext';
import { AccountStatus, AppSettings, ColorScheme, CurrencyCode, NavTab } from '../../types';
import {
  ExpandingButton,
  MagneticButton,
  MorphIcon,
  SPRING_SNAPPY,
} from '../Motion/MotionPrimitives';
import { NAV_ITEMS } from './Sidebar';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  settings: AppSettings;
  fxRate: number;
  wsConnected: boolean;
  measuredIntervalMs: number;
  accountStatus: AccountStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenAddModal: () => void;
  onOpenAccountModal: () => void;
}

const TAB_TITLES: Record<NavTab, string> = {
  overview: '資產總覽',
  holdings: '持倉明細',
  transactions: '交易紀錄',
  analytics: '損益分析',
  expenses: '消費收支',
  settings: '帳戶與設定',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  settings,
  fxRate,
  wsConnected,
  measuredIntervalMs,
  accountStatus,
  onUpdateSettings,
  onOpenAddModal,
  onOpenAccountModal,
}) => {
  const { hideAmounts, toggleHideAmounts } = usePrivacy();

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
        className="sticky top-0 z-30 border-b border-hairline backdrop-blur-md pt-[env(safe-area-inset-top)]"
        style={{ backgroundColor: 'var(--bg-header)' }}
      >
        <div className="h-14 md:h-16 px-3.5 md:px-7 flex items-center justify-between gap-2">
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

        <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface-1 border border-hairline text-[12px] text-ink-subtle">
            <span>USD/TWD</span>
            <span className="font-mono-num text-ink-muted font-medium">{fxRate.toFixed(2)}</span>
          </div>

          {/* Privacy Mode Toggle (Hide / Show Asset Amounts) */}
          <ExpandingButton
            onClick={toggleHideAmounts}
            title={hideAmounts ? '顯示資產金額' : '隱藏資產金額'}
            label={hideAmounts ? '顯示金額' : '隱藏金額'}
            className={`p-2 md:px-2.5 md:py-1.5 rounded-full border text-[12px] cursor-pointer transition-colors ${
              hideAmounts
                ? 'bg-accent-soft border-accent/35 text-accent'
                : 'bg-surface-2 hover:bg-surface-3 border-hairline text-ink-muted hover:text-ink'
            }`}
            icon={
              <MorphIcon iconKey={hideAmounts ? 'eye-off' : 'eye'}>
                {hideAmounts ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </MorphIcon>
            }
          />

          {/* Theme Toggle with Icon Morphing + Expanding Button */}
          <ExpandingButton
            onClick={toggleTheme}
            title={settings.theme === 'black' ? '切換為白底模式' : '切換為純黑模式'}
            label={settings.theme === 'black' ? '白底' : '純黑'}
            className="p-2 md:px-2.5 md:py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-ink-muted hover:text-ink text-[12px] cursor-pointer"
            icon={
              <MorphIcon iconKey={settings.theme}>
                {settings.theme === 'black' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-accent" />
                )}
              </MorphIcon>
            }
          />

          {/* Currency Switcher with Spring Tab Indicator */}
          <div className="flex items-center p-0.5 rounded-full bg-surface-1 border border-hairline">
            {(['TWD', 'USD'] as CurrencyCode[]).map((c) => {
              const active = settings.display_currency === c;
              return (
                <motion.button
                  key={c}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => toggleCurrency(c)}
                  className={`relative px-2 md:px-2.5 py-1 rounded-full text-[11px] md:text-[12px] font-mono-num transition-colors cursor-pointer ${
                    active ? 'text-white font-medium' : 'text-ink-subtle hover:text-ink-muted'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="currency-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-full bg-accent"
                    />
                  )}
                  <span className="relative z-10">{c}</span>
                </motion.button>
              );
            })}
          </div>

          {/* Color Scheme Toggle with Icon Morphing + Expanding Button */}
          <div className="hidden sm:inline-flex">
            <ExpandingButton
              onClick={() => toggleColorScheme(settings.color_scheme === 'us' ? 'tw' : 'us')}
              title="切換漲跌顏色慣例"
              label={settings.color_scheme === 'us' ? '綠漲紅跌' : '紅漲綠跌'}
              className="p-2 md:px-2.5 md:py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink cursor-pointer"
              icon={
                <motion.span
                  animate={{ rotate: settings.color_scheme === 'us' ? 0 : 180 }}
                  transition={SPRING_SNAPPY}
                  className="inline-flex"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-ink-subtle" />
                </motion.span>
              }
            />
          </div>

          {/* Optional GitHub Account / Sync Shortcut */}
          <motion.button
            whileTap={{ scale: 0.95 }}
            transition={SPRING_SNAPPY}
            onClick={onOpenAccountModal}
            title={
              accountStatus.loggedIn
                ? `GitHub 已登入 @${accountStatus.username}（點擊管理同步與手機連結）`
                : '使用 GitHub 登入跨裝置同步（可不登入直接使用）'
            }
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
                className="w-4 h-4 rounded-full object-cover"
              />
            ) : (
              <Cloud
                className="w-3.5 h-3.5"
                style={{ color: accountStatus.loggedIn ? 'var(--market-up)' : 'var(--accent)' }}
              />
            )}
            <span className="hidden lg:inline max-w-[96px] truncate">
              {accountStatus.loggedIn ? `@${accountStatus.username}` : 'GitHub 登入'}
            </span>
          </motion.button>

          {/* Primary CTA: Magnetic Button + Button Press */}
          <MagneticButton
            onClick={onOpenAddModal}
            className="flex items-center gap-1 px-3 py-1.5 md:px-3.5 md:py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] md:text-[13px] font-medium transition-colors cursor-pointer shadow-[0_0_20px_rgba(50,100,255,0.28)]"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">新增資產</span>
          </MagneticButton>
        </div>
        </div>
      </header>

      {/* Mobile Bottom Nav with Spring Tab Indicator */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-hairline backdrop-blur-lg grid grid-cols-6 pt-1.5 pb-[calc(0.35rem+env(safe-area-inset-bottom))]"
        style={{ backgroundColor: 'var(--bg-nav-mobile)' }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              whileTap={{ scale: 0.9 }}
              transition={SPRING_SNAPPY}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1 cursor-pointer ${
                active ? 'text-accent font-medium' : 'text-ink-subtle'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-nav-indicator"
                  transition={SPRING_SNAPPY}
                  className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-accent"
                />
              )}
              <Icon className="w-[18px] h-[18px]" />
              <span className="text-[10px] leading-tight">{item.shortLabel}</span>
            </motion.button>
          );
        })}
      </nav>
    </>
  );
};
