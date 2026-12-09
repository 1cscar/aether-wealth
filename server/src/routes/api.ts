import os from 'node:os';
import { Router } from 'express';
import { localAccountStore } from '../auth/localAccountStore.js';
import { loadCredentials } from '../auth/credentialStore.js';
import { repository } from '../db/repository.js';
import { QuoteEngine } from '../engine/quoteEngine.js';
import { lightsplitService } from '../integrations/lightsplit.js';
import { resolveTradingViewLogo } from '../providers/tradingviewLogo.js';
import { CurrencyCode, HistoryRange, makeQuoteKey } from '../providers/types.js';
import { githubSync } from '../sync/githubSync.js';
import { checkForUpdate, getCurrentVersion, performSelfUpdate } from '../updater/autoUpdater.js';

export function createApiRouter(quoteEngine: QuoteEngine): Router {
  const router = Router();

  // Categories
  router.get('/categories', (_req, res) => {
    res.json({ categories: repository.listCategories() });
  });

  router.post('/categories', (req, res) => {
    try {
      const { id, name, quote_provider, default_currency, color } = req.body;
      if (!id || !name) {
        res.status(400).json({ error: '缺少類別 id 或名稱' });
        return;
      }
      const created = repository.createCategory({
        id,
        name,
        quote_provider: quote_provider || 'manual',
        default_currency: default_currency || 'TWD',
        color: color || '#64748b',
      });
      githubSync.scheduleSync();
      res.status(201).json({ category: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '建立類別失敗' });
    }
  });

  // Holdings
  router.get('/holdings', (_req, res) => {
    res.json({
      holdings: repository.listHoldings(),
      quotes: quoteEngine.getAllQuotes(),
      sparklines: quoteEngine.getAllSparklines(),
      fxRate: quoteEngine.getFxRate(),
    });
  });

  router.post('/holdings', async (req, res) => {
    try {
      const {
        symbol,
        display_name,
        category_id,
        market,
        quote_currency,
        quantity,
        avg_cost,
        manual_price,
        logo_url,
        notes,
        record_initial_tx,
      } = req.body;

      if (!symbol || !category_id || quantity === undefined || avg_cost === undefined) {
        res.status(400).json({ error: '請填寫完整的標的代號、類別、數量與成本價' });
        return;
      }

      const resolvedLogo =
        typeof logo_url === 'string' && logo_url
          ? logo_url
          : await resolveTradingViewLogo(String(symbol), String(category_id), market ? String(market) : '', quote_currency);

      const holding = repository.createHolding({
        symbol: String(symbol),
        display_name: String(display_name || symbol),
        category_id: String(category_id),
        market: market ? String(market) : '',
        quote_currency,
        quantity: Number(quantity),
        avg_cost: Number(avg_cost),
        manual_price: manual_price !== undefined && manual_price !== null ? Number(manual_price) : null,
        logo_url: resolvedLogo,
        notes: notes ? String(notes) : '',
        record_initial_tx,
      });

      await quoteEngine.syncSubscriptions();
      githubSync.scheduleSync();
      res.status(201).json({ holding });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '新增持倉失敗' });
    }
  });

  router.put('/holdings/:id', async (req, res) => {
    const id = Number(req.params.id);
    const updated = repository.updateHolding(id, req.body);
    if (!updated) {
      res.status(404).json({ error: '找不到該筆持倉' });
      return;
    }
    await quoteEngine.syncSubscriptions();
    githubSync.scheduleSync();
    res.json({ holding: updated });
  });

  router.delete('/holdings/:id', async (req, res) => {
    const id = Number(req.params.id);
    const ok = repository.deleteHolding(id);
    if (!ok) {
      res.status(404).json({ error: '找不到該筆持倉' });
      return;
    }
    await quoteEngine.syncSubscriptions();
    githubSync.scheduleSync();
    res.json({ success: true });
  });

  // Transactions (investment & expense/income cashflow)
  router.get('/transactions', (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const holdingId = req.query.holding_id ? Number(req.query.holding_id) : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    res.json({ transactions: repository.listTransactions({ type, holding_id: holdingId, limit }) });
  });

  router.post('/transactions', async (req, res) => {
    try {
      const tx = repository.createTransaction(req.body);
      await quoteEngine.syncSubscriptions();
      githubSync.scheduleSync();
      res.status(201).json({ transaction: tx, holdings: repository.listHoldings() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '新增紀錄失敗' });
    }
  });

  router.delete('/transactions/:id', (req, res) => {
    const ok = repository.deleteTransaction(Number(req.params.id));
    if (!ok) {
      res.status(404).json({ error: '找不到該筆交易' });
      return;
    }
    githubSync.scheduleSync();
    res.json({ success: true });
  });

  // Market Search & History
  router.get('/market/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    if (!q.trim()) {
      res.json({ results: [] });
      return;
    }
    const results = await quoteEngine.search(q, category);
    res.json({ results });
  });

  router.get('/market/history', async (req, res) => {
    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : '';
    const category = typeof req.query.category === 'string' ? req.query.category : 'us_stock';
    const market = typeof req.query.market === 'string' ? req.query.market : undefined;
    const range = (typeof req.query.range === 'string' ? req.query.range : '1M') as HistoryRange;

    if (!symbol) {
      res.status(400).json({ error: '缺少 symbol 參數' });
      return;
    }

    const points = await quoteEngine.getHistory(symbol, category, range, market);
    res.json({ symbol, category, range, points });
  });

  router.get('/market/status', (_req, res) => {
    res.json({
      fxRate: quoteEngine.getFxRate(),
      intervalMs: quoteEngine.getIntervalMs(),
      wsClients: quoteEngine.getClientCount(),
      providers: quoteEngine.getProviderHealth(),
    });
  });

  // Portfolio aggregated historical valuation curve
  router.get('/portfolio/history', async (req, res) => {
    const range = (typeof req.query.range === 'string' ? req.query.range : '1M') as HistoryRange;
    const currency = req.query.currency === 'USD' ? 'USD' : 'TWD';
    const holdings = repository.listHoldings();
    const fxRate = quoteEngine.getFxRate();
    const quotes = quoteEngine.getAllQuotes();

    if (holdings.length === 0) {
      res.json({ range, currency, points: [] });
      return;
    }

    // Fetch history for each non-cash holding in parallel
    const histories = await Promise.all(
      holdings.map(async (h) => {
        if (h.category_id === 'cash') {
          return { holding: h, pts: [] as Array<{ time: number; close: number }> };
        }
        const pts = await quoteEngine.getHistory(h.symbol, h.category_id, range, h.market);
        return { holding: h, pts };
      }),
    );

    // Choose a clean reference timeline (prefer the series with the most data points)
    const longest = histories
      .filter((x) => x.pts.length > 0)
      .sort((a, b) => b.pts.length - a.pts.length)[0];

    const toDisplay = (amt: number, quoteCurrency: CurrencyCode) => {
      const normalizedQuote = quoteCurrency === 'USDT' ? 'USD' : quoteCurrency;
      if (currency === normalizedQuote) return amt;
      return currency === 'TWD' ? amt * fxRate : amt / fxRate;
    };

    const totalCostBasis = holdings.reduce(
      (sum, h) => sum + toDisplay(h.quantity * h.avg_cost, h.quote_currency),
      0,
    );

    if (!longest) {
      const now = Date.now();
      const currentVal = holdings.reduce((sum, h) => {
        const q = quotes[makeQuoteKey(h.category_id, h.symbol)];
        const px = q?.price ?? h.manual_price ?? h.avg_cost;
        return sum + toDisplay(h.quantity * px, h.quote_currency);
      }, 0);
      res.json({
        range,
        currency,
        points: [
          { time: now - 3600_000, label: '稍早', value: currentVal, cost: totalCostBasis },
          { time: now, label: '現在', value: currentVal, cost: totalCostBasis },
        ],
      });
      return;
    }

    // Helper: nearest price <= target time (or first available)
    const lookupPriceAt = (pts: Array<{ time: number; close: number }>, targetTime: number, fallback: number): number => {
      if (pts.length === 0) return fallback;
      let chosen = pts[0].close;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].time <= targetTime) {
          chosen = pts[i].close;
        } else {
          break;
        }
      }
      return chosen;
    };

    const curve = longest.pts.map((refPt) => {
      let totalVal = 0;
      for (const { holding, pts } of histories) {
        const livePrice = quotes[makeQuoteKey(holding.category_id, holding.symbol)]?.price;
        const fallbackPx = holding.manual_price ?? livePrice ?? holding.avg_cost;
        const px = holding.category_id === 'cash' ? (holding.manual_price ?? 1) : lookupPriceAt(pts, refPt.time, fallbackPx);
        totalVal += toDisplay(holding.quantity * px, holding.quote_currency);
      }
      const d = new Date(refPt.time);
      const label =
        range === '1D'
          ? d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
          : range === 'ALL'
            ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
            : d.toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit' });

      return {
        time: refPt.time,
        label,
        value: Math.round(totalVal * 100) / 100,
        cost: Math.round(totalCostBasis * 100) / 100,
      };
    });

    // Append current real-time point as the latest point
    const liveTotal = holdings.reduce((sum, h) => {
      const q = quotes[makeQuoteKey(h.category_id, h.symbol)];
      const px = q?.price ?? h.manual_price ?? h.avg_cost;
      return sum + toDisplay(h.quantity * px, h.quote_currency);
    }, 0);

    if (curve.length > 0) {
      curve[curve.length - 1] = {
        ...curve[curve.length - 1],
        value: Math.round(liveTotal * 100) / 100,
        cost: Math.round(totalCostBasis * 100) / 100,
      };
    }

    res.json({ range, currency, points: curve });
  });

  // Settings & Data Management
  router.get('/settings', (_req, res) => {
    res.json({ settings: repository.getSettings() });
  });

  router.put('/settings', (req, res) => {
    const updated = repository.updateSettings(req.body);
    if (req.body.refresh_interval_ms !== undefined) {
      quoteEngine.setBroadcastInterval(updated.refresh_interval_ms);
    }
    githubSync.scheduleSync();
    res.json({ settings: updated });
  });

  router.get('/export', (_req, res) => {
    res.json(repository.exportAll());
  });

  router.post('/reset-demo', async (_req, res) => {
    repository.resetDemo();
    const holdings = repository.listHoldings();
    await Promise.all(
      holdings.map(async (h) => {
        const logoUrl = await resolveTradingViewLogo(h.symbol, h.category_id, h.market, h.quote_currency);
        if (logoUrl) repository.updateHolding(h.id, { logo_url: logoUrl });
      }),
    );
    await quoteEngine.syncSubscriptions();
    res.json({ success: true, holdings: repository.listHoldings() });
  });

  router.post('/clear-all', async (_req, res) => {
    repository.clearAll();
    await quoteEngine.syncSubscriptions();
    res.json({ success: true });
  });

  // Network Info (LAN IP for mobile/tablet PWA access & local desktop URL)
  router.get('/network-info', (req, res) => {
    const rawHost = req.get('x-forwarded-host') || req.get('host') || '';
    const portMatch = rawHost.match(/:(\d+)$/);
    const activePort = portMatch ? portMatch[1] : String(process.env.PORT || 4000);
    const nets = os.networkInterfaces();
    const lanIps: string[] = [];
    for (const entries of Object.values(nets)) {
      for (const net of entries || []) {
        if (net.family === 'IPv4' && !net.internal) {
          lanIps.push(net.address);
        }
      }
    }
    res.json({
      port: activePort,
      localUrl: `http://localhost:${activePort}`,
      lanIps,
      urls: lanIps.map((ip) => `http://${ip}:${activePort}`),
    });
  });

  // Lightsplit OAuth 2.1 + MCP Integration
  router.get('/lightsplit/status', (_req, res) => {
    res.json(lightsplitService.getStatus());
  });

  router.post('/lightsplit/auth/start', async (req, res) => {
    try {
      const forwardedProto = req.get('x-forwarded-proto') || req.protocol || 'http';
      const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:5173';
      const origin = typeof req.body?.origin === 'string' && req.body.origin
        ? req.body.origin
        : `${forwardedProto}://${host}`;
      const result = await lightsplitService.startAuth(origin);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '啟動 Lightsplit 登入失敗' });
    }
  });

  router.get('/lightsplit/oauth/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';

    if (errParam) {
      res.redirect(`/?tab=expenses&lightsplit_error=${encodeURIComponent(errParam)}`);
      return;
    }

    try {
      const { frontendOrigin } = await lightsplitService.handleCallback(code, state);
      res.redirect(`${frontendOrigin}/?tab=expenses&lightsplit=connected`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '授權失敗';
      res.redirect(`/?tab=expenses&lightsplit_error=${encodeURIComponent(msg)}`);
    }
  });

  router.post('/lightsplit/token', async (req, res) => {
    try {
      const token = typeof req.body?.token === 'string' ? req.body.token : '';
      await lightsplitService.setManualToken(token, req.body?.label);
      res.json({ success: true, status: lightsplitService.getStatus() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Token 驗證失敗' });
    }
  });

  router.post('/lightsplit/logout', async (_req, res) => {
    await lightsplitService.logout();
    res.json({ success: true });
  });

  router.get('/lightsplit/tools', async (_req, res) => {
    try {
      const tools = await lightsplitService.getToolsDebug();
      res.json({ tools });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '取得工具失敗' });
    }
  });

  router.get('/lightsplit/ledgers', async (_req, res) => {
    try {
      const data = await lightsplitService.listLedgers();
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '取得帳本失敗' });
    }
  });

  router.post('/lightsplit/ledgers/select', (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    if (!id) {
      res.status(400).json({ error: '缺少帳本 ID' });
      return;
    }
    repository.setSelectedLightsplitLedger(id, name || id);
    res.json({ selectedLedger: { id, name: name || id } });
  });

  router.get('/lightsplit/ledgers/:ledgerId/expenses', async (req, res) => {
    try {
      const data = await lightsplitService.getLedgerExpenses(req.params.ledgerId);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '取得帳本明細失敗' });
    }
  });

  router.post('/lightsplit/ledgers/:ledgerId/expenses', async (req, res) => {
    try {
      const result = await lightsplitService.addLedgerExpense(req.params.ledgerId, req.body);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '寫入 Lightsplit 失敗' });
    }
  });

  // Unified Account & Conflict-Free Cloud Sync (Encrypted local credential vault)
  router.get('/account/status', (_req, res) => {
    res.json(githubSync.getStatus());
  });

  router.get('/account/pairing-link', (_req, res) => {
    const local = localAccountStore.getStatus();
    const creds = loadCredentials();
    const u = local.username || 'user';
    const s = local.spaceId || 'default';

    const rawSnap = repository.exportSyncSnapshot(quoteEngine.getAllQuotes(), quoteEngine.getFxRate());
    const activeKeys = new Set(
      rawSnap.holdings
        .filter((h) => h.deleted_at_ms === 0)
        .map((h) => makeQuoteKey(h.category_id, h.symbol)),
    );
    const compactQuoteCache: typeof rawSnap.quoteCache = {};
    for (const [k, q] of Object.entries(rawSnap.quoteCache || {})) {
      if (activeKeys.has(k)) {
        compactQuoteCache[k] = q;
      }
    }
    const compactSnap = { ...rawSnap, quoteCache: compactQuoteCache };
    const snapJsonLen = Buffer.byteLength(JSON.stringify(compactSnap), 'utf8');

    const payload: Record<string, unknown> = {
      v: 1,
      u,
      n: local.nickname || u,
      s,
    };
    if (local.avatarDataUrl && local.avatarDataUrl.length <= 300) {
      payload.a = local.avatarDataUrl;
    }
    if (creds?.token && creds?.gistId) {
      payload.g = {
        t: creds.token,
        id: creds.gistId,
        gu: creds.username,
        gn: creds.name,
        ga: creds.avatarUrl,
      };
    }
    if (!creds?.token || !creds?.gistId || snapJsonLen <= 10000) {
      payload.snap = compactSnap;
    }

    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const params = new URLSearchParams({ u, space: s });
    const baseUrl = `https://1cscar.github.io/aether-wealth/?${params.toString()}`;

    res.json({
      baseUrl,
      pairingUrl: `${baseUrl}#pair=${encoded}`,
      hasCloudSync: Boolean(creds?.token && creds?.gistId),
      holdingsCount: rawSnap.holdings.filter((h) => h.deleted_at_ms === 0).length,
    });
  });

  router.post('/account/login', async (req, res) => {
    try {
      const token = typeof req.body?.token === 'string' ? req.body.token : '';
      const status = await githubSync.loginWithGithubToken(token);
      res.json(status);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '登入失敗' });
    }
  });

  router.post('/account/sync', async (_req, res) => {
    try {
      const status = await githubSync.syncNow();
      res.json(status);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '同步失敗' });
    }
  });

  router.post('/account/logout', (_req, res) => {
    githubSync.logout();
    res.json(githubSync.getStatus());
  });

  // Local-Only Unique Account Auth (stored strictly on user's machine)
  router.get('/local-auth/status', (_req, res) => {
    res.json(localAccountStore.getStatus());
  });

  router.post('/local-auth/register', (req, res) => {
    try {
      const status = localAccountStore.register(req.body || {});
      res.status(201).json(status);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '註冊失敗' });
    }
  });

  router.post('/local-auth/login', (req, res) => {
    try {
      const status = localAccountStore.login(req.body || {});
      res.json(status);
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : '登入失敗' });
    }
  });

  router.post('/local-auth/logout', (_req, res) => {
    res.json(localAccountStore.logout());
  });

  router.put('/local-auth/profile', (req, res) => {
    try {
      const status = localAccountStore.updateProfile(req.body || {});
      res.json(status);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '更新個人資料失敗' });
    }
  });

  // Version System & One-Click Self-Updater
  router.get('/version/check', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const info = await checkForUpdate(force);
    res.json(info);
  });

  router.get('/version/current', (_req, res) => {
    res.json({ version: getCurrentVersion() });
  });

  router.post('/version/update', async (_req, res) => {
    try {
      const result = await performSelfUpdate();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : '自動更新失敗' });
    }
  });

  return router;
}
