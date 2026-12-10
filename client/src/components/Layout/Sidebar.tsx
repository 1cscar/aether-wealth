import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  ChevronLeft,
  LayoutDashboard,
  Layers,
  Receipt,
  Settings,
  Wallet,
} from 'lucide-react';
import { NavTab, ProviderHealth } from '../../types';
import { MotionButton, SPRING_SNAPPY } from '../Motion/MotionPrimitives';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  wsConnected: boolean;
  measuredIntervalMs: number;
  providerHealth: ProviderHealth[];
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: '資產總覽', shortLabel: '總覽', icon: LayoutDashboard },
  { id: 'holdings', label: '持倉明細', shortLabel: '持倉', icon: Layers },
  { id: 'transactions', label: '交易紀錄', shortLabel: '交易', icon: Receipt },
  { id: 'analytics', label: '損益分析', shortLabel: '分析', icon: BarChart3 },
  { id: 'expenses', label: '消費收支', shortLabel: '收支', icon: Wallet },
  { id: 'settings', label: '報價與設定', shortLabel: '設定', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  wsConnected,
  measuredIntervalMs,
  providerHealth,
  collapsed,
  onToggleCollapse,
}) => {
  const activeProviders = providerHealth.filter(
    (p) => p.status === 'connected' || p.status === 'polling',
  ).length;

  return (
    <motion.aside
      layout
      transition={SPRING_SNAPPY}
      className={`hidden md:flex flex-col shrink-0 border-r border-hairline bg-surface-1 min-h-screen select-none ${
        collapsed ? 'w-[76px]' : 'w-60'
      }`}
    >
      {/* Brand */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-hairline">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-accent flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(94,106,210,0.3)]">
            <Activity className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[15px] font-semibold tracking-[-0.02em] text-ink truncate">
                AetherWealth
              </div>
              <div className="text-[10.5px] text-ink-subtle tracking-wide truncate">
                CLOUD PORTFOLIO
              </div>
            </div>
          )}
        </div>
        <MotionButton
          onClick={onToggleCollapse}
          title={collapsed ? '展開側邊欄' : '收合側邊欄'}
          className="p-1.5 rounded-lg hover:bg-surface-3 text-ink-subtle hover:text-ink cursor-pointer shrink-0"
        >
          <motion.span
            animate={{ rotate: collapsed ? 180 : 0 }}
            transition={SPRING_SNAPPY}
            className="inline-flex"
          >
            <ChevronLeft className="w-4 h-4" />
          </motion.span>
        </MotionButton>
      </div>

      {/* Navigation with animated sliding Tab Indicator */}
      <nav className="flex-1 p-2.5 space-y-1">
        {!collapsed && (
          <div className="px-2.5 pt-2 pb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-tertiary">
            工作區
          </div>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              onClick={() => onSelectTab(item.id)}
              title={collapsed ? item.label : undefined}
              className={`relative w-full flex items-center ${
                collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2'
              } rounded-xl text-[13.5px] transition-colors cursor-pointer ${
                active
                  ? 'text-ink font-medium'
                  : 'text-ink-subtle hover:text-ink-muted hover:bg-surface-2/60'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-xl bg-surface-3 border border-hairline-strong"
                />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 relative z-10 transition-colors ${
                  active ? 'text-accent' : 'text-ink-subtle'
                }`}
              />
              {!collapsed && <span className="relative z-10">{item.label}</span>}
              {!collapsed && item.id === 'expenses' && (
                <span className="ml-auto relative z-10 text-[10px] px-1.5 py-0.5 rounded-full bg-accent-soft text-accent border border-accent/25">
                  Lightsplit
                </span>
              )}
            </motion.button>
          );
        })}
      </nav>

      {/* Bottom Engine Status Card */}
      <div className="p-2.5 border-t border-hairline">
        {collapsed ? (
          <div
            title={wsConnected ? `LIVE ${measuredIntervalMs}ms` : '重連中'}
            className="py-2.5 rounded-xl bg-surface-2 border border-hairline flex flex-col items-center gap-1"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                wsConnected ? 'bg-[var(--market-up)] animate-pulse' : 'bg-[var(--market-down)]'
              }`}
            />
            <span className="text-[10px] font-mono-num text-ink-muted">{measuredIntervalMs}ms</span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-surface-2 border border-hairline space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-ink-subtle">即時串流引擎</span>
              <span
                className="flex items-center gap-1.5 text-[11px] font-mono-num"
                style={{ color: wsConnected ? 'var(--market-up)' : 'var(--market-down)' }}
              >
                <span
                  className="w-2 h-2 rounded-full animate-pulse"
                  style={{
                    backgroundColor: wsConnected ? 'var(--market-up)' : 'var(--market-down)',
                  }}
                />
                {wsConnected ? `${measuredIntervalMs}ms` : '重連中'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-tertiary">
              <span>已連線資料源</span>
              <span className="font-mono-num text-ink-muted">
                {activeProviders} / {providerHealth.length || 3}
              </span>
            </div>
          </div>
        )}
      </div>
    </motion.aside>
  );
};
