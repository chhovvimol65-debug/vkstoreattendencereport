import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import compression from 'compression';
import { buildSecurityHeaders } from './src/utils/securityHeaders.ts';
import {
  createServerSupabaseContext,
  handleCronTickRequest,
  handleGoogleSheetCategoriesRequest,
  handleHealthRequest,
  handleTelegramAccountingReportRequest,
  handleTelegramDailyReportRequest,
  handleTelegramNotifyRequest,
  runScheduledAccountingReportCheck,
  runScheduledDailyReportCheck,
  type ServerRequestLike,
  type ServerResponseLike,
} from './src/server/backend.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const serverCtx = createServerSupabaseContext();

  if (!serverCtx.supabaseConfigured) {
    console.error(`[Server][CONFIG] ${serverCtx.supabaseErrorMessage}`);
  }
  if (!serverCtx.hasServiceRole) {
    if (IS_PRODUCTION) {
      console.error(
        '[Server][CRITICAL] SUPABASE_SERVICE_ROLE_KEY is required in production. /api/telegram/* endpoints will respond with HTTP 503 and will NOT silently fall back to anon key.'
      );
    } else {
      console.warn(
        '[Server] SUPABASE_SERVICE_ROLE_KEY is not set — falling back to anon key in development. Secret settings will be inaccessible once Phase 2B RLS is applied.'
      );
    }
  }

  const app = express();
  app.disable('x-powered-by');
  if (IS_PRODUCTION) {
    app.use((req: Request, res: Response, next) => {
      const forwardedProtoHeader = req.headers['x-forwarded-proto'];
      const forwardedProto = Array.isArray(forwardedProtoHeader)
        ? forwardedProtoHeader[0]
        : forwardedProtoHeader;
      const firstProto =
        typeof forwardedProto === 'string'
          ? forwardedProto.split(',')[0].trim().toLowerCase()
          : '';
      const isHttps = req.secure || firstProto === 'https';
      const secHeaders = buildSecurityHeaders(process.env, serverCtx.supabaseUrl, isHttps);
      for (const [headerName, headerValue] of Object.entries(secHeaders)) {
        res.setHeader(headerName, headerValue);
      }
      next();
    });
    app.use(compression());
  }
  app.use(express.json());

  app.get('/api/health', (req: Request, res: Response) => {
    handleHealthRequest(req as unknown as ServerRequestLike, res as unknown as ServerResponseLike);
  });

  app.post('/api/cron/tick', (req: Request, res: Response) => {
    void handleCronTickRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });
  app.get('/api/cron/tick', (req: Request, res: Response) => {
    void handleCronTickRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });

  app.post('/api/telegram/notify', (req: Request, res: Response) => {
    void handleTelegramNotifyRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });
  app.post('/api/telegram/daily-report', (req: Request, res: Response) => {
    void handleTelegramDailyReportRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });
  app.post('/api/telegram/accounting-report', (req: Request, res: Response) => {
    void handleTelegramAccountingReportRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });
  app.get('/api/accounting/google-sheet-categories', (req: Request, res: Response) => {
    void handleGoogleSheetCategoriesRequest(
      req as unknown as ServerRequestLike,
      res as unknown as ServerResponseLike
    );
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    app.use(
      express.static(distDir, {
        setHeaders: (res: Response, filePath: string) => {
          const normalizedPath = path.resolve(filePath);
          if (normalizedPath.startsWith(assetsDir + path.sep)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (path.basename(normalizedPath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'), {
        cacheControl: false,
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
    });
  }

  let initialCheckTimer: ReturnType<typeof setTimeout> | null = null;
  let schedulerInterval: ReturnType<typeof setInterval> | null = null;
  let isShuttingDown = false;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    initialCheckTimer = setTimeout(() => {
      void runScheduledDailyReportCheck(serverCtx);
      void runScheduledAccountingReportCheck(serverCtx);
    }, 5000);
    schedulerInterval = setInterval(() => {
      void runScheduledDailyReportCheck(serverCtx);
      void runScheduledAccountingReportCheck(serverCtx);
    }, 30_000);
  });

  const shutdown = (signal: 'SIGTERM' | 'SIGINT') => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);

    if (initialCheckTimer) {
      clearTimeout(initialCheckTimer);
      initialCheckTimer = null;
    }
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
      schedulerInterval = null;
    }

    const forceExitTimer = setTimeout(() => {
      console.warn('[Server] Forced exit after 10s graceful shutdown timeout.');
      process.exit(0);
    }, 10_000);
    forceExitTimer.unref();

    server.close((err) => {
      clearTimeout(forceExitTimer);
      if (err) {
        console.error('[Server] Error while closing HTTP server:', err);
        process.exit(1);
        return;
      }
      console.log('[Server] HTTP server closed cleanly.');
      process.exit(0);
    });

    server.closeIdleConnections?.();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void startServer();
