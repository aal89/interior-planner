import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import config from './config';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { attachOtelLogStream, log, nonCorrelatedLogger } from './log';
import { contextMiddleware, correlationIdHeader } from './middlewares/context';
import { errorHandlerMiddleware } from './middlewares/errors';
import { healthCheckDb } from './db/sqlite';
import { promoteUserToAdmin } from './db/data/users';
import { initDbPool } from './db/pool';
import { runPendingMigrations } from './db/migrate';
import { createMcpRouter } from './mcp/router';
import { dutchOnlyMiddleware, firewallMiddleware } from './middlewares/firewall';
import { initFirewall } from './services/firewall';
import { routes } from './routes';
import { devRouter } from './routers/dev';
import { seoRouter } from './routers/seo';
import { NodeSDK, api, logs, resources, tracing } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { observeProcess, otlpMetricReader } from './metrics';
import { STATIC_ROUTE } from './utils/route';
import { SERVICE_NAME, SERVICE_VERSION } from './constants';
import { GUIDE_PAGES, isPagePath, PRIVACY_PATHS } from '../../shared/routes';

process.on('uncaughtException', (err, origin) => {
    try {
        log().fatal({ err, origin }, `Uncaught Exception: ${err.message}`);
    } catch {}

    process.emit('beforeExit', 127);
});
process.on('unhandledRejection', (reason) => {
    try {
        // biome-ignore lint/suspicious/noExplicitAny: exceptional cases
        log().fatal({ reason, stack: (reason as any).stack }, `Unhandled Rejection: ${reason}`);
    } catch {}

    process.emit('beforeExit', 127);
});

config.load();

if (config.get('deploymentEnv') === 'prod') {
    if (config.get('flags.debug')) {
        api.diag.setLogger(new api.DiagConsoleLogger(), api.DiagLogLevel.ALL);
    }

    // No `instrumentations`: @opentelemetry/instrumentation patches modules through the CommonJS
    // loader hooks that Bun does not implement, so auto-instrumentation reports nothing under this
    // runtime and the package is not installed. Every span comes from the helpers in ./trace, which
    // the request middleware, the pg pool and the outbound callers use explicitly.
    //
    // All three signals are built from one `resource` so that service.name is identical across them
    // and the observability backend files traces, metrics and logs under a single service.
    const sdk = new NodeSDK({
        resource: resources.resourceFromAttributes({
            'service.name': SERVICE_NAME,
            'service.version': SERVICE_VERSION,
            'deployment.environment': config.get('deploymentEnv'),
        }),
        spanProcessors: [new tracing.BatchSpanProcessor(new OTLPTraceExporter({ concurrencyLimit: 10 }))],
        // Registers the global MeterProvider that metrics.ts takes its meter from. Without it the
        // record helpers there resolve to a no-op meter, which is what every non-prod run gets.
        metricReaders: [otlpMetricReader()],
        // Likewise for logs: this is the provider log.ts emits pino records into, replacing the
        // worker-thread pino-opentelemetry-transport that pino cannot construct in-process.
        logRecordProcessors: [
            new logs.BatchLogRecordProcessor({ exporter: new OTLPLogExporter({ concurrencyLimit: 10 }) }),
        ],
    });

    sdk.start();

    // Only after start(), the stream resolves its logger from the provider the SDK just registered.
    attachOtelLogStream();
    observeProcess();
}

const app = express();

// Exactly one reverse proxy sits in front of the app: req.ip is the address it saw, the last one in
// X-Forwarded-For. Anything a client wrote further left in that header is ignored, which the Dutch-only
// IP check (middlewares/firewall.ts) depends on.
app.set('trust proxy', 1);

app.use(cookieParser());
// MCP clients (and the OAuth endpoints they log in through) call from other origins with bearer
// tokens, so they come before the app's own CORS policy and bring their own. See mcp/router.ts.
app.use(contextMiddleware);
app.use(firewallMiddleware);
app.use(createMcpRouter());
// After the MCP router, which stays open to AI assistants calling from abroad; before everything else.
app.use(dutchOnlyMiddleware);
app.use(
    cors({
        // Same-origin requests (the SPA served from public/) never need CORS. This only matters when
        // the API is called from another origin; set PUBLIC_URL to allow it.
        origin: config.get('publicUrl') || false,
        credentials: true,
        exposedHeaders: correlationIdHeader,
    }),
);

app.use(seoRouter);

app.use(
    express.static('public', {
        // The pages are the last handler's, / included.
        index: false,
        redirect: false,
        setHeaders: (res, file) => {
            res.locals.route = STATIC_ROUTE;
            // Vite puts a hash of the contents in these names, so a name never gets other contents.
            if (path.relative(path.resolve('public'), file).startsWith(`assets${path.sep}`)) {
                res.set('Cache-Control', 'public, max-age=31536000, immutable');
            }
        },
    }),
);
app.use(
    express.json({
        limit: '2mb',
    }),
);

app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const ms = Date.now() - start;
        // Only the log line. The metric is recorded in contextMiddleware, which also sees the requests
        // that never get this far: MCP, static files and visitors the firewall turned away.
        log().info({ method: req.method, url: req.url, status: res.statusCode, ms }, 'Incoming request resolved');
    });
    next();
});

app.use('/api', routes);

if (config.get('deploymentEnv') !== 'prod') {
    app.use('/dev', devRouter);
}

// The public pages, whose HTML is complete before any script runs (client/scripts/prerender.tsx).
const PRERENDERED: Record<string, string> = {
    '': 'nl.html',
    '/nl': 'nl.html',
    '/en': 'en.html',
    '/editor': 'editor.html',
    '/login': 'login.html',
    '/signup': 'signup.html',
    [PRIVACY_PATHS['nl-NL']]: 'privacy.nl.html',
    [PRIVACY_PATHS['en-US']]: 'privacy.en.html',
    ...Object.fromEntries(GUIDE_PAGES.map((page) => [page.path, page.file])),
};

/** The HTML for a page: its own when it was pre-rendered, otherwise the app's empty shell. */
const pageFile = (pathname: string) => {
    const name = PRERENDERED[pathname.toLowerCase().replace(/\/+$/, '')];
    const file = name && path.resolve('public', 'pages', name);
    return file && existsSync(file) ? file : path.resolve('public', 'index.html');
};

// The app's pages. Any other address is a 404, so search engines do not take it for a page: with the app all
// the same, which sends a visitor on to the landing page, or in plain text when it asked for a file.
app.get(/(.*)/, (req, res) => {
    if (!isPagePath(req.path)) {
        res.status(404);
        if (req.path.startsWith('/assets/') || path.extname(req.path)) return res.type('text/plain').send('Not found');
    }
    return res.sendFile(pageFile(req.path));
});

app.use(errorHandlerMiddleware);

const main = async () => {
    // Run pending SQLite migrations before accepting any traffic, in every environment, so a fresh
    // checkout boots straight into a working database (the file is created if it does not exist).
    // The migrations come from the generated manifest rather than a directory listing: production runs
    // a `bun build --compile` binary, which has no migrations directory beside it and reports the build
    // machine's path as __dirname. See ./db/bundledMigrationSource.ts. `bun start` and `bun run build`
    // both regenerate the manifest first.
    const { batchNo, ran } = await runPendingMigrations();
    if (ran.length > 0) {
        nonCorrelatedLogger().info({ batchNo, count: ran.length, ran }, 'SQLite migrations applied!');
    } else {
        nonCorrelatedLogger().info('SQLite migrations up to date! Nothing applied!');
    }

    healthCheckDb();
    log().info('SQLite DB reachable');

    // The Dutch-only IP check: its settings and ranges, fetched from RIPE NCC in the background when stale.
    initFirewall();

    const pgConnectionString = config.get('db.connectionString');
    if (pgConnectionString) {
        // Optional: only when PG_CONNECTION_STRING is set. Use getDbPool() from ./db/pool in accessors.
        initDbPool(pgConnectionString, config.get('db.poolSize'), config.get('db.idleTimeoutMillis'));
        nonCorrelatedLogger().info('PG pool initialized');
    }

    const adminEmail = config.get('adminUser');
    if (adminEmail) {
        if (promoteUserToAdmin(adminEmail)) {
            nonCorrelatedLogger().info({ email: adminEmail }, 'User promoted to admin');
        } else {
            nonCorrelatedLogger().warn({ email: adminEmail }, 'ADMIN_USER set but no matching user found');
        }
    }

    app.listen(config.get('port'), () => {
        log().info({ port: config.get('port') }, 'Server running');
    });
};

main().catch((err) => {
    nonCorrelatedLogger().fatal({ err }, 'Bootstrap failed, exiting');
    process.exit(1);
});
