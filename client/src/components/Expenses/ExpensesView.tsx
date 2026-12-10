import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
} from 'lucide-react';
import { MASK_AMOUNT, usePrivacy } from '../../contexts/PrivacyContext';
import { lightsplitClient, LightsplitDebugInfo } from '../../sync/lightsplitClient';
import {
  CurrencyCode,
  LightsplitExpense,
  LightsplitLedger,
  LightsplitStatus,
  Transaction,
  TxType,
} from '../../types';
import { formatMoney } from '../../utils/format';
import { AnimatedNumber } from '../Motion/AnimatedNumber';
import {
  MagneticButton,
  MotionButton,
  SPRING_SNAPPY,
  SpotlightCard,
} from '../Motion/MotionPrimitives';

interface ExpensesViewProps {
  transactions: Transaction[];
  displayCurrency: CurrencyCode;
  fxRate: number;
  lightsplitNotice?: { type: 'success' | 'error'; text: string } | null;
  lightsplitRefreshKey?: number;
  onAddTransaction: (payload: {
    tx_type: TxType;
    total_amount: number;
    currency: CurrencyCode;
    expense_category: string;
    note: string;
    tx_date: string;
  }) => Promise<void>;
  onDeleteTransaction: (id: number) => Promise<void>;
}

const EXPENSE_CATS = ['餐飲飲食', '居住房租', '交通通勤', '數位訂閱', '購物消費', '醫療保健', '旅遊娛樂', '其他支出'];
const INCOME_CATS = ['薪資收入', '獎金分紅', '接案副業', '利息回饋', '其他收入'];

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  transactions,
  displayCurrency,
  fxRate,
  lightsplitNotice,
  lightsplitRefreshKey = 0,
  onAddTransaction,
  onDeleteTransaction,
}) => {
  const { hideAmounts } = usePrivacy();
  const [sourceMode, setSourceMode] = useState<'lightsplit' | 'local'>('lightsplit');

  // Lightsplit Read-Only State
  const [lsStatus, setLsStatus] = useState<LightsplitStatus>({
    connected: false,
    userLabel: '',
    expiresAt: 0,
    selectedLedger: { id: '', name: '' },
    toolsCount: 0,
  });
  const [ledgers, setLedgers] = useState<LightsplitLedger[]>([]);
  const [lsExpenses, setLsExpenses] = useState<LightsplitExpense[]>([]);
  const [lsRawSummary, setLsRawSummary] = useState('');
  const [lsDebug, setLsDebug] = useState<LightsplitDebugInfo | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [lsLoading, setLsLoading] = useState(false);
  const [lsError, setLsError] = useState<string | null>(null);
  const [showManualToken, setShowManualToken] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [lsFilter, setLsFilter] = useState<'all' | 'expense' | 'income' | 'settlement'>('all');

  // Local Cashflow Form
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TWD');
  const [category, setCategory] = useState(EXPENSE_CATS[0]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const loadLedgerExpenses = useCallback(async (ledgerId: string, ledgerCurrency = 'TWD') => {
    if (!ledgerId) return;
    setLsLoading(true);
    setLsError(null);
    try {
      const data = await lightsplitClient.getLedgerExpenses(ledgerId, ledgerCurrency);
      setLsExpenses(data.expenses || []);
      setLsRawSummary(data.rawSummary || '');
      setLsDebug(lightsplitClient.getDebugInfo());
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '讀取帳本明細失敗');
      setLsDebug(lightsplitClient.getDebugInfo());
    } finally {
      setLsLoading(false);
    }
  }, []);

  const loadLightsplitData = useCallback(async () => {
    setLsLoading(true);
    setLsError(null);
    try {
      const statusData = lightsplitClient.getStatus();
      setLsStatus(statusData);

      if (!statusData.connected) {
        setLedgers([]);
        setLsExpenses([]);
        setLsRawSummary('');
        return;
      }

      const ledgersData = await lightsplitClient.listLedgers();
      const list = ledgersData.ledgers || [];
      setLedgers(list);
      setLsDebug(lightsplitClient.getDebugInfo());

      const matched = statusData.selectedLedger?.id
        ? list.find((l) => l.id === statusData.selectedLedger.id)
        : undefined;
      const targetLedger = matched || list[0];

      if (targetLedger) {
        if (!matched) {
          lightsplitClient.selectLedger(targetLedger.id, targetLedger.name);
          setLsStatus((prev) => ({
            ...prev,
            selectedLedger: { id: targetLedger.id, name: targetLedger.name },
          }));
        }
        await loadLedgerExpenses(targetLedger.id, targetLedger.currency);
      } else {
        setLsExpenses([]);
        if (ledgersData.rawText) setLsRawSummary(ledgersData.rawText);
      }
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '讀取 Lightsplit 帳本失敗');
      setLsDebug(lightsplitClient.getDebugInfo());
    } finally {
      setLsLoading(false);
    }
  }, [loadLedgerExpenses]);

  useEffect(() => {
    loadLightsplitData();
  }, [loadLightsplitData, lightsplitRefreshKey]);

  const handleStartOAuth = async () => {
    setLsError(null);
    setLsLoading(true);
    try {
      const data = await lightsplitClient.startOAuth();
      window.location.href = data.authorizeUrl;
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '啟動登入失敗');
      setLsLoading(false);
    }
  };

  const handleManualTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLsError(null);
    setLsLoading(true);
    try {
      await lightsplitClient.setManualToken(manualToken);
      setManualToken('');
      setShowManualToken(false);
      await loadLightsplitData();
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '登入失敗');
      setLsLoading(false);
    }
  };

  const handleLogout = async () => {
    await lightsplitClient.logout();
    setLsStatus({
      connected: false,
      userLabel: '',
      expiresAt: 0,
      selectedLedger: { id: '', name: '' },
      toolsCount: 0,
    });
    setLedgers([]);
    setLsExpenses([]);
    setLsRawSummary('');
    setLsDebug(null);
  };

  const handleSelectLedger = async (ledger: LightsplitLedger) => {
    lightsplitClient.selectLedger(ledger.id, ledger.name);
    setLsStatus((prev) => ({
      ...prev,
      selectedLedger: { id: ledger.id, name: ledger.name },
    }));
    await loadLedgerExpenses(ledger.id, ledger.currency);
  };

  // Lightsplit Read-Only Aggregations
  const activeLedger = useMemo(
    () => ledgers.find((l) => l.id === lsStatus.selectedLedger?.id) || ledgers[0],
    [ledgers, lsStatus.selectedLedger],
  );
  const ledgerCurrency = activeLedger?.currency || lsExpenses[0]?.currency || 'TWD';

  const lsStats = useMemo(() => {
    let expense = 0;
    let income = 0;
    let settlementCount = 0;
    const catMap = new Map<string, number>();

    for (const ex of lsExpenses) {
      if (ex.type === 'income') {
        income += ex.amount;
      } else if (ex.type === 'settlement') {
        settlementCount += 1;
      } else {
        expense += ex.amount;
        const cat = ex.category || '一般消費';
        catMap.set(cat, (catMap.get(cat) || 0) + ex.amount);
      }
    }

    const categories = Array.from(catMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return {
      expense,
      income,
      net: income - expense,
      settlementCount,
      categories,
    };
  }, [lsExpenses]);

  const filteredLsExpenses = useMemo(
    () =>
      lsFilter === 'all' ? lsExpenses : lsExpenses.filter((ex) => ex.type === lsFilter),
    [lsExpenses, lsFilter],
  );

  const fmtLedgerAmt = useCallback(
    (v: number) =>
      hideAmounts
        ? MASK_AMOUNT
        : `${ledgerCurrency} ${new Intl.NumberFormat('en-US', {
            maximumFractionDigits: 2,
          }).format(Math.abs(v))}`,
    [ledgerCurrency, hideAmounts],
  );
  const fmtLedgerSigned = useCallback(
    (v: number) => {
      if (hideAmounts) return MASK_AMOUNT;
      const sign = v > 0 ? '+' : v < 0 ? '-' : '';
      return `${sign}${ledgerCurrency} ${new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
      }).format(Math.abs(v))}`;
    },
    [ledgerCurrency, hideAmounts],
  );

  // Local Cashflow calculations
  const cashflows = useMemo(
    () => transactions.filter((t) => t.tx_type === 'expense' || t.tx_type === 'income'),
    [transactions],
  );

  const toDisplay = (amt: number, cur: CurrencyCode) => {
    if (cur === displayCurrency) return amt;
    return displayCurrency === 'TWD' ? amt * fxRate : amt / fxRate;
  };

  const totalIncome = cashflows
    .filter((t) => t.tx_type === 'income')
    .reduce((s, t) => s + toDisplay(t.total_amount, t.currency), 0);
  const totalExpense = cashflows
    .filter((t) => t.tx_type === 'expense')
    .reduce((s, t) => s + toDisplay(t.total_amount, t.currency), 0);
  const netCashflow = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? ((totalIncome - totalExpense) / totalIncome) * 100 : 0;

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of cashflows) {
      if (t.tx_type !== 'expense') continue;
      const cat = t.expense_category || '未分類';
      map.set(cat, (map.get(cat) || 0) + toDisplay(t.total_amount, t.currency));
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [cashflows, displayCurrency, fxRate]);

  const handleSubmitLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(amount);
    if (!(val > 0)) return;
    setSaving(true);
    try {
      await onAddTransaction({
        tx_type: txType,
        total_amount: val,
        currency,
        expense_category: category,
        note,
        tx_date: date,
      });
      setAmount('');
      setNote('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Source Mode Switcher */}
      <SpotlightCard className="p-3.5 md:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
            <button
              onClick={() => setSourceMode('lightsplit')}
              className={`relative px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                sourceMode === 'lightsplit' ? 'text-white' : 'text-ink-subtle hover:text-ink'
              }`}
            >
              {sourceMode === 'lightsplit' && (
                <motion.span
                  layoutId="expenses-mode-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-full bg-accent"
                />
              )}
              <BookOpen className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Lightsplit 帳本（唯讀）</span>
              {lsStatus.connected && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--market-up)] relative z-10" />
              )}
            </button>
            <button
              onClick={() => setSourceMode('local')}
              className={`relative px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                sourceMode === 'local' ? 'text-white' : 'text-ink-subtle hover:text-ink'
              }`}
            >
              {sourceMode === 'local' && (
                <motion.span
                  layoutId="expenses-mode-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-full bg-accent"
                />
              )}
              <span className="relative z-10">本地記帳</span>
            </button>
          </div>
        </div>

        <div className="text-[12px] text-ink-subtle">
          {sourceMode === 'lightsplit'
            ? lsStatus.connected
              ? `唯讀同步 Lightsplit · ${activeLedger?.name || '請選擇帳本'}`
              : '登入後選擇帳號內既有帳本進行唯讀檢視'
            : '儲存在本機瀏覽器（登入 GitHub 可跨裝置同步）'}
        </div>
      </SpotlightCard>

      {lightsplitNotice && (
        <div
          className={`px-4 py-3 rounded-xl border text-[13px] ${
            lightsplitNotice.type === 'success'
              ? 'bg-[var(--market-up-bg)] border-[var(--market-up)]/30 text-[var(--market-up)]'
              : 'bg-[var(--market-down-bg)] border-[var(--market-down)]/30 text-[var(--market-down)]'
          }`}
        >
          {lightsplitNotice.text}
        </div>
      )}

      {sourceMode === 'lightsplit' ? (
        !lsStatus.connected ? (
          /* Lightsplit Unauthenticated Card */
          <SpotlightCard className="p-6 md:p-8 max-w-2xl mx-auto space-y-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-ink">
                  連結您的 Lightsplit 帳號（唯讀檢視帳本收支）
                </h2>
                <p className="text-[13px] text-ink-subtle mt-1 leading-relaxed">
                  透過 Lightsplit 官方 OAuth 2.1 + PKCE 安全授權登入後，可選擇帳號內已有的個人或多人分帳帳本，
                  <strong className="text-ink">僅進行唯讀讀取與檢視</strong>收支統計與消費明細，絕不會修改或刪除您原有的帳本資料。
                </p>
              </div>
            </div>

            {lsError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--market-down-bg)] border border-[var(--market-down)]/30 text-[12.5px] text-[var(--market-down)]">
                {lsError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <MagneticButton
                onClick={handleStartOAuth}
                disabled={lsLoading}
                className="px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-[0_0_22px_rgba(94,106,210,0.28)]"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{lsLoading ? '連線授權中...' : '登入 Lightsplit 帳號'}</span>
              </MagneticButton>

              <MotionButton
                type="button"
                onClick={() => setShowManualToken(!showManualToken)}
                className="px-4 py-2.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" /> 進階：貼上 Access Token
              </MotionButton>
            </div>

            {showManualToken && (
              <form
                onSubmit={handleManualTokenSubmit}
                className="pt-4 border-t border-hairline space-y-3"
              >
                <label className="block text-[12px] text-ink-subtle">
                  Lightsplit Bearer Access Token（選填備援登入）
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    required
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="貼上 Bearer Token..."
                    className="flex-1 px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                  />
                  <MotionButton
                    type="submit"
                    disabled={lsLoading}
                    className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
                  >
                    驗證連線
                  </MotionButton>
                </div>
              </form>
            )}
          </SpotlightCard>
        ) : (
          /* Lightsplit Authenticated Read-Only Ledger Workspace */
          <div className="space-y-5">
            {/* Ledger Picker Header */}
            <SpotlightCard className="p-4 md:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <CheckCircle2 className="w-4 h-4 text-[var(--market-up)] shrink-0" />
                  <span className="text-[14px] font-medium text-ink">
                    選擇帳號內現有帳本
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-surface-2 border border-hairline text-ink-subtle">
                    <Eye className="w-3 h-3 text-accent" /> 唯讀讀取模式
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <MotionButton
                    onClick={() => loadLightsplitData()}
                    disabled={lsLoading}
                    className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${lsLoading ? 'animate-spin' : ''}`} />
                    重新讀取
                  </MotionButton>
                  <MotionButton
                    onClick={handleLogout}
                    className="px-3 py-1.5 rounded-full bg-[var(--market-down-bg)] text-[var(--market-down)] text-[12px] flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> 登出
                  </MotionButton>
                </div>
              </div>

              {ledgers.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {ledgers.map((l) => {
                    const active = activeLedger?.id === l.id;
                    return (
                      <motion.button
                        key={l.id}
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => handleSelectLedger(l)}
                        className={`relative px-3.5 py-2 rounded-xl text-[12.5px] border transition-colors cursor-pointer flex items-center gap-2 ${
                          active
                            ? 'text-white border-accent font-medium'
                            : 'bg-surface-2 text-ink-muted border-hairline hover:border-hairline-strong hover:text-ink'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="ls-ledger-pill"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-xl bg-accent"
                          />
                        )}
                        <span className="relative z-10">{l.name}</span>
                        <span className="relative z-10 text-[11px] font-mono-num opacity-80">
                          {l.currency}
                          {l.memberCount ? ` · ${l.memberCount}人` : ''}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[12.5px] text-ink-subtle">
                  {lsLoading
                    ? '正在讀取 Lightsplit 帳本清單...'
                    : '尚未解析到既有帳本清單（可點下方「檢視 MCP 讀取診斷」確認回傳內容）'}
                </div>
              )}

              {lsError && (
                <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] text-[12.5px] text-[var(--market-down)]">
                  {lsError}
                </div>
              )}

              {lsDebug && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowDebug(!showDebug)}
                    className="inline-flex items-center gap-1 text-[11.5px] text-ink-tertiary hover:text-ink-muted cursor-pointer"
                  >
                    {showDebug ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    <span>檢視 MCP 讀取診斷（共 {lsDebug.tools.length} 個工具）</span>
                  </button>
                  {showDebug && (
                    <div className="mt-2 p-3 rounded-xl bg-canvas border border-hairline text-[11px] font-mono-num text-ink-subtle space-y-1.5 overflow-x-auto">
                      <div>可用工具：{lsDebug.tools.join(', ') || '—'}</div>
                      <div>帳本查詢工具：{lsDebug.ledgersTool || '—'}</div>
                      <div>明細查詢工具：{lsDebug.expensesTool || '—'}</div>
                      {lsDebug.rawLedgersText && (
                        <details>
                          <summary className="cursor-pointer text-ink-muted">原始帳本回傳內容</summary>
                          <pre className="mt-1 whitespace-pre-wrap text-[10.5px]">{lsDebug.rawLedgersText}</pre>
                        </details>
                      )}
                      {lsDebug.rawExpensesText && (
                        <details>
                          <summary className="cursor-pointer text-ink-muted">原始明細回傳內容</summary>
                          <pre className="mt-1 whitespace-pre-wrap text-[10.5px]">{lsDebug.rawExpensesText}</pre>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              )}
            </SpotlightCard>

            {/* Read-Only KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <SpotlightCard className="p-5">
                <div className="text-[12px] text-ink-subtle">帳本累計支出 ({ledgerCurrency})</div>
                <div
                  className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                  style={{ color: 'var(--market-down)' }}
                >
                  <AnimatedNumber value={lsStats.expense} format={fmtLedgerAmt} />
                </div>
              </SpotlightCard>
              <SpotlightCard className="p-5">
                <div className="text-[12px] text-ink-subtle">帳本累計收入 ({ledgerCurrency})</div>
                <div
                  className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                  style={{ color: 'var(--market-up)' }}
                >
                  <AnimatedNumber value={lsStats.income} format={fmtLedgerAmt} />
                </div>
              </SpotlightCard>
              <SpotlightCard className="p-5">
                <div className="text-[12px] text-ink-subtle">
                  收支淨額 ／ 讀取筆數
                </div>
                <div className="text-[20px] md:text-[22px] font-mono-num font-semibold text-ink mt-2 flex items-baseline gap-2 flex-wrap">
                  <span
                    style={{
                      color: lsStats.net >= 0 ? 'var(--market-up)' : 'var(--market-down)',
                    }}
                  >
                    <AnimatedNumber value={lsStats.net} format={fmtLedgerSigned} />
                  </span>
                  <span className="text-[12px] text-ink-subtle font-normal">
                    ({lsExpenses.length} 筆{lsStats.settlementCount > 0 ? ` · 含 ${lsStats.settlementCount} 結算` : ''})
                  </span>
                </div>
              </SpotlightCard>
            </div>

            {/* Category Breakdown + Full-Width Read-Only Expenses List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6">
              <SpotlightCard className="lg:col-span-4 p-5 space-y-3 h-fit">
                <h4 className="text-[14px] font-medium text-ink">支出分類統計（唯讀）</h4>
                {lsStats.categories.length === 0 ? (
                  <p className="text-[12px] text-ink-tertiary">此帳本尚無可統計之分類支出</p>
                ) : (
                  lsStats.categories.map((item) => {
                    const pct = lsStats.expense > 0 ? (item.value / lsStats.expense) * 100 : 0;
                    return (
                      <div key={item.name}>
                        <div className="flex justify-between text-[12px] mb-1">
                          <span className="text-ink-muted truncate">{item.name}</span>
                          <span className="font-mono-num text-ink-subtle shrink-0">
                            {hideAmounts
                              ? MASK_AMOUNT
                              : `${ledgerCurrency} ${item.value.toLocaleString()}`}{' '}
                            ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={SPRING_SNAPPY}
                            className="h-full bg-accent rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </SpotlightCard>

              <SpotlightCard className="lg:col-span-8 overflow-hidden">
                <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[14px] font-medium text-ink">
                      帳本收支明細（{activeLedger?.name || '未選擇'}）
                    </h3>
                    <span className="text-[11.5px] text-ink-subtle">
                      唯讀同步檢視 · 共 {filteredLsExpenses.length} 筆
                    </span>
                  </div>

                  <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
                    {(
                      [
                        { id: 'all', label: '全部' },
                        { id: 'expense', label: '支出' },
                        { id: 'income', label: '收入' },
                        { id: 'settlement', label: '結算' },
                      ] as const
                    ).map((f) => {
                      const active = lsFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          onClick={() => setLsFilter(f.id)}
                          className={`relative px-2.5 py-1 rounded-full text-[11.5px] cursor-pointer ${
                            active ? 'text-white font-medium' : 'text-ink-subtle hover:text-ink'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="ls-type-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-full bg-accent"
                            />
                          )}
                          <span className="relative z-10">{f.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredLsExpenses.length > 0 ? (
                  <div className="divide-y divide-hairline/70">
                    {filteredLsExpenses.map((ex) => {
                      const isIncome = ex.type === 'income';
                      const isSettlement = ex.type === 'settlement';
                      return (
                        <div
                          key={ex.id}
                          className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-2 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: isIncome
                                  ? 'var(--market-up-bg)'
                                  : isSettlement
                                    ? 'var(--bg-surface-3)'
                                    : 'var(--market-down-bg)',
                                color: isIncome
                                  ? 'var(--market-up)'
                                  : isSettlement
                                    ? 'var(--text-subtle)'
                                    : 'var(--market-down)',
                              }}
                            >
                              {isIncome ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : isSettlement ? (
                                <Repeat className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-medium text-ink truncate">{ex.title}</div>
                              <div className="text-[11.5px] text-ink-subtle mt-0.5 truncate">
                                {ex.date} · {ex.category}
                                {ex.payer ? ` · 付款人 ${ex.payer}` : ''}
                                {ex.note ? ` · ${ex.note}` : ''}
                              </div>
                            </div>
                          </div>

                          <div
                            className="font-mono-num text-[13.5px] font-medium shrink-0"
                            style={{
                              color: isIncome
                                ? 'var(--market-up)'
                                : isSettlement
                                  ? 'var(--text-muted)'
                                  : 'var(--market-down)',
                            }}
                          >
                            {hideAmounts
                              ? MASK_AMOUNT
                              : `${isIncome ? '+' : isSettlement ? '' : '-'}${ex.currency} ${ex.amount.toLocaleString()}`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : lsRawSummary ? (
                  <pre className="p-5 text-[12px] font-mono-num text-ink-muted whitespace-pre-wrap overflow-x-auto">
                    {lsRawSummary}
                  </pre>
                ) : (
                  <div className="py-12 text-center text-[13px] text-ink-subtle">
                    {lsLoading ? '正在讀取 Lightsplit 帳本收支明細...' : '此帳本目前尚無收支明細'}
                  </div>
                )}
              </SpotlightCard>
            </div>
          </div>
        )
      ) : (
        /* Local Cashflow Mode */
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SpotlightCard className="p-5">
              <div className="text-[12px] text-ink-subtle">累計記錄收入 ({displayCurrency})</div>
              <div
                className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                style={{ color: 'var(--market-up)' }}
              >
                {hideAmounts ? MASK_AMOUNT : formatMoney(totalIncome, displayCurrency)}
              </div>
            </SpotlightCard>
            <SpotlightCard className="p-5">
              <div className="text-[12px] text-ink-subtle">累計消費支出 ({displayCurrency})</div>
              <div
                className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                style={{ color: 'var(--market-down)' }}
              >
                {hideAmounts ? MASK_AMOUNT : formatMoney(totalExpense, displayCurrency)}
              </div>
            </SpotlightCard>
            <SpotlightCard className="p-5">
              <div className="text-[12px] text-ink-subtle">淨現金流 / 儲蓄率</div>
              <div className="text-[22px] md:text-[24px] font-mono-num font-semibold text-ink mt-2">
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(netCashflow, displayCurrency, { showSign: true })}
                <span className="ml-2 text-[13px] text-accent">
                  ({savingsRate.toFixed(1)}%)
                </span>
              </div>
            </SpotlightCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6">
            <div className="lg:col-span-5 space-y-5">
              <form onSubmit={handleSubmitLocal} className="surface-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[14.5px] font-medium text-ink">本地快速記帳</h3>
                  <div className="flex p-0.5 rounded-full bg-canvas border border-hairline">
                    {(['expense', 'income'] as const).map((t) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => {
                          setTxType(t);
                          setCategory(t === 'expense' ? EXPENSE_CATS[0] : INCOME_CATS[0]);
                        }}
                        className={`px-3 py-1 rounded-full text-[12px] cursor-pointer ${
                          txType === t ? 'bg-accent text-white' : 'text-ink-subtle'
                        }`}
                      >
                        {t === 'expense' ? '支出' : '收入'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">分類</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] text-ink"
                    >
                      {(txType === 'expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">幣別</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] font-mono-num text-ink"
                    >
                      <option value="TWD">TWD</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">金額</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="例如 350"
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] font-mono-num text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">日期</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] font-mono-num text-ink"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="消費項目或備註..."
                  className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] text-ink"
                />

                <MotionButton
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{saving ? '儲存中...' : `新增${txType === 'expense' ? '消費支出' : '收入'}`}</span>
                </MotionButton>
              </form>

              <SpotlightCard className="p-5 space-y-3">
                <h4 className="text-[13.5px] font-medium text-ink">支出分類佔比</h4>
                {expenseBreakdown.length === 0 ? (
                  <p className="text-[12px] text-ink-tertiary">尚無支出紀錄</p>
                ) : (
                  expenseBreakdown.map((item) => {
                    const pct = totalExpense > 0 ? (item.value / totalExpense) * 100 : 0;
                    return (
                      <div key={item.name}>
                        <div className="flex justify-between text-[12px] mb-1">
                          <span className="text-ink-muted">{item.name}</span>
                          <span className="font-mono-num text-ink-subtle">
                            {hideAmounts ? MASK_AMOUNT : formatMoney(item.value, displayCurrency)}{' '}
                            ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </SpotlightCard>
            </div>

            <SpotlightCard className="lg:col-span-7 overflow-hidden">
              <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
                <h3 className="text-[14px] font-medium text-ink">近期本地收支明細</h3>
                <span className="text-[12px] text-ink-subtle">共 {cashflows.length} 筆</span>
              </div>
              <div className="divide-y divide-hairline/70">
                {cashflows.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-ink-subtle">尚無收支明細</div>
                ) : (
                  cashflows.map((cf) => {
                    const isIncome = cf.tx_type === 'income';
                    return (
                      <div
                        key={cf.id}
                        className="px-5 py-3.5 flex items-center justify-between hover:bg-surface-2"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center"
                            style={{
                              backgroundColor: isIncome ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
                              color: isIncome ? 'var(--market-up)' : 'var(--market-down)',
                            }}
                          >
                            {isIncome ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                          </div>
                          <div>
                            <div className="text-[13px] font-medium text-ink">
                              {cf.expense_category || (isIncome ? '收入' : '支出')}
                            </div>
                            <div className="text-[11.5px] text-ink-subtle">
                              {cf.tx_date} {cf.note ? `· ${cf.note}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span
                            className="font-mono-num text-[13.5px] font-medium"
                            style={{ color: isIncome ? 'var(--market-up)' : 'var(--market-down)' }}
                          >
                            {hideAmounts
                              ? MASK_AMOUNT
                              : `${isIncome ? '+' : '-'}${formatMoney(cf.total_amount, cf.currency)}`}
                          </span>
                          <MotionButton
                            onClick={() => onDeleteTransaction(cf.id)}
                            title="刪除紀錄（可復原）"
                            className="p-1.5 rounded hover:bg-[var(--market-down-bg)] text-ink-tertiary hover:text-[var(--market-down)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </MotionButton>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SpotlightCard>
          </div>
        </>
      )}
    </div>
  );
};
