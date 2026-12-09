import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import './db/database.js';
import { repository } from './db/repository.js';
import { QuoteEngine } from './engine/quoteEngine.js';
import { resolveTradingViewLogo } from './providers/tradingviewLogo.js';
import { createApiRouter } from './routes/api.js';
import { githubSync } from './sync/githubSync.js';
import { getCurrentVersion } from './updater/autoUpdater.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 4000);

async function backfillMissingLogos(): Promise<void> {
  const holdings = repository.listHoldings();
  await Promise.all(
    holdings
      .filter((h) => !h.logo_url)
      .map(async (h) => {
        const logoUrl = await resolveTradingViewLogo(h.symbol, h.category_id, h.market, h.quote_currency);
        if (logoUrl) {
          repository.updateHolding(h.id, { logo_url: logoUrl });
        }
      }),
  );
}

async function bootstrap() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const quoteEngine = new QuoteEngine();

  app.get('/health', (_req, res) => {
    res.json({ ok: true, version: getCurrentVersion(), uptime: process.uptime() });
  });

  app.use('/api', createApiRouter(quoteEngine));

  // Serve built frontend static assets in single-process desktop / production mode
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist));
    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/ws') &&
        !req.path.startsWith('/health')
      ) {
        res.sendFile(path.join(clientDist, 'index.html'));
        return;
      }
      next();
    });
  }

  const server = http.createServer(app);
  await quoteEngine.start(server);
  githubSync.startAutoSync(quoteEngine);

  // Backfill TradingView logos for existing holdings in background
  backfillMissingLogos().catch(() => {});

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[AetherWealth Server] HTTP & WebSocket running on http://0.0.0.0:${PORT}`);
    console.log(`[AetherWealth Server] Quote broadcast interval: ${quoteEngine.getIntervalMs()}ms`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
