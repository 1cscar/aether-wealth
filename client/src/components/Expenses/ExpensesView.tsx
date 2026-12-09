import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  CurrencyCode,
  LightsplitExpense,
  LightsplitLedger,
  LightsplitStatus,
  Transaction,
  TxType,
} from '../../types';
import { formatMoney } from '../../utils/format';

interface ExpensesViewProps {
  transactions: Transaction[];
  displayCurrency: CurrencyCode;
  fxRate: number;
  lightsplitNotice?: { type: 'success' | 'error'; text: string } | null;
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
  onAddTransaction,
  onDeleteTransaction,
}) => {
  const [sourceMode, setSourceMode] = useState<'lightsplit' | 'local'>('lightsplit');

  // Lightsplit State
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
  const [lsLoading, setLsLoading] = useState(false);
  const [lsError, setLsError] = useState<string | null>(null);
  const [showManualToken, setShowManualToken] = useState(false);
  const [manualToken, setManualToken] = useState('');

  // Lightsplit New Expense Form
  const [lsTitle, setLsTitle] = useState('');
  const [lsAmount, setLsAmount] = useState('');
  const [lsCurrency, setLsCurrency] = useState<CurrencyCode>('TWD');
  const [lsCategory, setLsCategory] = useState(EXPENSE_CATS[0]);
  const [lsDate, setLsDate] = useState(new Date().toISOString().slice(0, 10));
  const [lsSubmitting, setLsSubmitting] = useState(false);

  // Local SQLite Expense Form
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TWD');
  const [category, setCategory] = useState(EXPENSE_CATS[0]);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const loadLedgerExpenses = useCallback(async (ledgerId: string) => {
    if (!ledgerId) return;
    setLsLoading(true);
    setLsError(null);
    try {
      const res = await fetch(`/api/lightsplit/ledgers/${encodeURIComponent(ledgerId)}/expenses`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '讀取帳本明細失敗');
      setLsExpenses(data.expenses || []);
      setLsRawSummary(data.rawSummary || '');
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '讀取帳本失敗');
    } finally {
      setLsLoading(false);
    }
  }, []);

  const loadLightsplitData = useCallback(async () => {
    setLsLoading(true);
    setLsError(null);
    try {
      const statusRes = await fetch('/api/lightsplit/status');
      const ct = statusRes.headers.get('content-type') || '';
      if (!statusRes.ok || !ct.includes('application/json')) {
        setSourceMode('local');
        setLedgers([]);
        setLsExpenses([]);
        return;
      }
      const statusData = (await statusRes.json()) as LightsplitStatus;
      setLsStatus(statusData);

      if (!statusData.connected) {
        setLedgers([]);
        setLsExpenses([]);
        return;
      }

      const ledgersRes = await fetch('/api/lightsplit/ledgers');
      const ledgersData = await ledgersRes.json();
      if (!ledgersRes.ok) throw new Error(ledgersData.error || '取得帳本失敗');

      const list = (ledgersData.ledgers || []) as LightsplitLedger[];
      setLedgers(list);

      let activeId = statusData.selectedLedger?.id;
      if (!activeId && list.length > 0) {
        activeId = list[0].id;
        await fetch('/api/lightsplit/ledgers/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: list[0].id, name: list[0].name }),
        });
        setLsStatus((prev) => ({
          ...prev,
          selectedLedger: { id: list[0].id, name: list[0].name },
        }));
      }

      if (activeId) {
        await loadLedgerExpenses(activeId);
      } else if (ledgersData.rawText) {
        setLsRawSummary(ledgersData.rawText);
      }
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '同步 Lightsplit 失敗');
    } finally {
      setLsLoading(false);
    }
  }, [loadLedgerExpenses]);

  useEffect(() => {
    loadLightsplitData();
  }, [loadLightsplitData]);

  const handleStartOAuth = async () => {
    setLsError(null);
    setLsLoading(true);
    try {
      const res = await fetch('/api/lightsplit/auth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: window.location.origin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '無法啟動授權流程');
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
      const res = await fetch('/api/lightsplit/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: manualToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Token 驗證失敗');
      setManualToken('');
      setShowManualToken(false);
      await loadLightsplitData();
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '登入失敗');
      setLsLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/lightsplit/logout', { method: 'POST' });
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
  };

  const handleSelectLedger = async (ledger: LightsplitLedger) => {
    await fetch('/api/lightsplit/ledgers/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ledger.id, name: ledger.name }),
    });
    setLsStatus((prev) => ({
      ...prev,
      selectedLedger: { id: ledger.id, name: ledger.name },
    }));
    await loadLedgerExpenses(ledger.id);
  };

  const handleAddLightsplitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const ledgerId = lsStatus.selectedLedger?.id;
    const amt = Number(lsAmount);
    if (!ledgerId || !(amt > 0) || !lsTitle.trim()) return;
    setLsSubmitting(true);
    setLsError(null);
    try {
      const res = await fetch(`/api/lightsplit/ledgers/${encodeURIComponent(ledgerId)}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: lsTitle.trim(),
          amount: amt,
          currency: lsCurrency,
          category: lsCategory,
          date: lsDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '寫入 Lightsplit 失敗');
      setLsTitle('');
      setLsAmount('');
      await loadLedgerExpenses(ledgerId);
    } catch (err) {
      setLsError(err instanceof Error ? err.message : '寫入失敗');
    } finally {
      setLsSubmitting(false);
    }
  };

  // Local SQLite calculations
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
      <div className="surface-card p-3.5 md:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
            <button
              onClick={() => setSourceMode('lightsplit')}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                sourceMode === 'lightsplit' ? 'bg-accent text-white' : 'text-ink-subtle hover:text-ink'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Lightsplit 帳本</span>
              {lsStatus.connected && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--market-up)]" />
              )}
            </button>
            <button
              onClick={() => setSourceMode('local')}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                sourceMode === 'local' ? 'bg-accent text-white' : 'text-ink-subtle hover:text-ink'
              }`}
            >
              本地記帳
            </button>
          </div>
        </div>

        <div className="text-[12px] text-ink-subtle">
          {sourceMode === 'lightsplit'
            ? lsStatus.connected
              ? `已登入 Lightsplit · ${lsStatus.selectedLedger?.name || '請選擇帳本'}`
              : '登入 Lightsplit 即可讀取並選擇內部既有帳本'
            : '儲存在本地 SQLite 資料庫之收支記錄'}
        </div>
      </div>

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
          <div className="surface-card p-6 md:p-8 max-w-2xl mx-auto space-y-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-ink">
                  連結您的 Lightsplit 帳號與既有帳本
                </h2>
                <p className="text-[13px] text-ink-subtle mt-1 leading-relaxed">
                  透過 Lightsplit 官方 OAuth 2.1 + PKCE 安全授權登入，即可直接選擇您在 Lightsplit
                  內部已建立的個人或多人分帳帳本，同步檢視消費明細與新增支出。
                </p>
              </div>
            </div>

            {lsError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--market-down-bg)] border border-[var(--market-down)]/30 text-[12.5px] text-[var(--market-down)]">
                {lsError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleStartOAuth}
                disabled={lsLoading}
                className="px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{lsLoading ? '連線授權中...' : '登入 Lightsplit 帳號'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowManualToken(!showManualToken)}
                className="px-4 py-2.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" /> 進階：貼上 Access Token
              </button>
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
                  <button
                    type="submit"
                    disabled={lsLoading}
                    className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
                  >
                    驗證連線
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* Lightsplit Authenticated Ledger Workspace */
          <div className="space-y-5">
            {/* Ledger Picker Header */}
            <div className="surface-card p-4 md:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--market-up)]" />
                  <span className="text-[13.5px] font-medium text-ink">
                    選擇 Lightsplit 內部帳本
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => loadLightsplitData()}
                    disabled={lsLoading}
                    className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${lsLoading ? 'animate-spin' : ''}`} />
                    重新同步
                  </button>
                  <button
                    onClick={handleLogout}
                    className="px-3 py-1.5 rounded-full bg-[var(--market-down-bg)] text-[var(--market-down)] text-[12px] flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> 登出
                  </button>
                </div>
              </div>

              {ledgers.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {ledgers.map((l) => {
                    const active = lsStatus.selectedLedger?.id === l.id;
                    return (
                      <button
                        key={l.id}
                        onClick={() => handleSelectLedger(l)}
                        className={`px-3.5 py-2 rounded-xl text-[12.5px] border transition-colors cursor-pointer flex items-center gap-2 ${
                          active
                            ? 'bg-accent text-white border-accent font-medium'
                            : 'bg-surface-2 text-ink-muted border-hairline hover:border-hairline-strong hover:text-ink'
                        }`}
                      >
                        <span>{l.name}</span>
                        <span className="text-[11px] font-mono-num opacity-80">{l.currency}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[12.5px] text-ink-subtle">
                  {lsLoading ? '正在讀取 Lightsplit 帳本清單...' : '尚未在 Lightsplit 找到既有帳本'}
                </div>
              )}

              {lsError && (
                <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] text-[12.5px] text-[var(--market-down)]">
                  {lsError}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6">
              {/* Add expense directly into selected Lightsplit ledger */}
              <form
                onSubmit={handleAddLightsplitExpense}
                className="lg:col-span-5 surface-card p-5 space-y-4 h-fit"
              >
                <h3 className="text-[14.5px] font-medium text-ink">
                  記一筆至「{lsStatus.selectedLedger?.name || '所選帳本'}」
                </h3>

                <div>
                  <label className="block text-[11px] text-ink-subtle mb-1">消費項目</label>
                  <input
                    type="text"
                    required
                    value={lsTitle}
                    onChange={(e) => setLsTitle(e.target.value)}
                    placeholder="例如 團隊聚餐 / 日常採買"
                    className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] text-ink"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">金額</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={lsAmount}
                      onChange={(e) => setLsAmount(e.target.value)}
                      placeholder="350"
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">幣別</label>
                    <select
                      value={lsCurrency}
                      onChange={(e) => setLsCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] font-mono-num text-ink"
                    >
                      <option value="TWD">TWD</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">分類</label>
                    <select
                      value={lsCategory}
                      onChange={(e) => setLsCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] text-ink"
                    >
                      {EXPENSE_CATS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">日期</label>
                    <input
                      type="date"
                      value={lsDate}
                      onChange={(e) => setLsDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[13px] font-mono-num text-ink"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={lsSubmitting || !lsStatus.selectedLedger?.id}
                  className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lsSubmitting ? '同步寫入中...' : '新增至 Lightsplit 帳本'}</span>
                </button>
              </form>

              {/* Lightsplit Ledger Expenses List */}
              <div className="lg:col-span-7 surface-card overflow-hidden">
                <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
                  <h3 className="text-[14px] font-medium text-ink">
                    帳本消費明細（{lsStatus.selectedLedger?.name || '未選擇'}）
                  </h3>
                  <span className="text-[12px] text-ink-subtle">共 {lsExpenses.length} 筆</span>
                </div>

                {lsExpenses.length > 0 ? (
                  <div className="divide-y divide-hairline/70">
                    {lsExpenses.map((ex) => (
                      <div
                        key={ex.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-ink truncate">{ex.title}</div>
                          <div className="text-[11.5px] text-ink-subtle mt-0.5">
                            {ex.date} · {ex.category}
                            {ex.payer ? ` · 付款人 ${ex.payer}` : ''}
                          </div>
                        </div>
                        <div className="font-mono-num text-[13.5px] font-medium text-[var(--market-down)] shrink-0">
                          -{ex.currency} {ex.amount.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : lsRawSummary ? (
                  <pre className="p-5 text-[12px] font-mono-num text-ink-muted whitespace-pre-wrap overflow-x-auto">
                    {lsRawSummary}
                  </pre>
                ) : (
                  <div className="py-12 text-center text-[13px] text-ink-subtle">
                    {lsLoading ? '正在載入 Lightsplit 帳本明細...' : '此帳本目前尚無消費明細'}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      ) : (
        /* Local SQLite Cashflow Mode */
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="surface-card p-5">
              <div className="text-[12px] text-ink-subtle">累計記錄收入 ({displayCurrency})</div>
              <div
                className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                style={{ color: 'var(--market-up)' }}
              >
                {formatMoney(totalIncome, displayCurrency)}
              </div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-ink-subtle">累計消費支出 ({displayCurrency})</div>
              <div
                className="text-[22px] md:text-[24px] font-mono-num font-semibold mt-2"
                style={{ color: 'var(--market-down)' }}
              >
                {formatMoney(totalExpense, displayCurrency)}
              </div>
            </div>
            <div className="surface-card p-5">
              <div className="text-[12px] text-ink-subtle">淨現金流 / 儲蓄率</div>
              <div className="text-[22px] md:text-[24px] font-mono-num font-semibold text-ink mt-2">
                {formatMoney(netCashflow, displayCurrency, { showSign: true })}
                <span className="ml-2 text-[13px] text-accent">
                  ({savingsRate.toFixed(1)}%)
                </span>
              </div>
            </div>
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

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{saving ? '儲存中...' : `新增${txType === 'expense' ? '消費支出' : '收入'}`}</span>
                </button>
              </form>

              <div className="surface-card p-5 space-y-3">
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
                            {formatMoney(item.value, displayCurrency)} ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                          <div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-7 surface-card overflow-hidden">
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
                            {isIncome ? '+' : '-'}
                            {formatMoney(cf.total_amount, cf.currency)}
                          </span>
                          <button
                            onClick={() => onDeleteTransaction(cf.id)}
                            className="p-1.5 rounded hover:bg-[var(--market-down-bg)] text-ink-tertiary hover:text-[var(--market-down)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
