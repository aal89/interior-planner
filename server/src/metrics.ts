import { api } from '@opentelemetry/sdk-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { TimeInMs } from './TimeInMs';
import { SERVICE_NAME, SERVICE_VERSION } from './constants';

// Sibling of log.ts. Every instrument the app owns is declared here and nowhere else: routers call
// a record helper and never touch the OpenTelemetry API themselves, so the attribute set of a
// metric — and with it the number of timeseries it can ever produce — is decided in one file.
//
// Nothing recorded here may identify a user. Metric attributes are low-cardinality dimensions only
// (auth state, language, route template, outcome); a user id belongs on the
// log line, which authMiddleware attaches via enrichLogContext.
//
// Outside prod no MeterProvider is registered globally and @opentelemetry/api hands back a no-op
// meter. That is deliberate — the exporter is prod-gated but the recording calls are not, so no
// router needs to know which environment it is running in.

const METER_NAME = SERVICE_NAME;
const METER_VERSION = SERVICE_VERSION;

// Wired into the NodeSDK in app.ts, alongside the trace exporter. The endpoint comes from
// OTEL_EXPORTER_OTLP_METRICS_ENDPOINT, which the exporter reads from the environment itself, the
// same way OTLPTraceExporter does.
export const otlpMetricReader = (): PeriodicExportingMetricReader =>
    new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({ concurrencyLimit: 10 }),
        exportIntervalMillis: TimeInMs.Minute,
    });

type Instruments = {
    httpRequests: api.Counter;
    httpDuration: api.Histogram;
    pageViews: api.Counter;
    sessionDuration: api.Histogram;
    sessionHeartbeats: api.Counter;
    authEvents: api.Counter;
};

let cached: Instruments | null = null;

// Built on first use rather than at import. Unlike tracing, the metrics API has no proxy provider:
// a meter taken before sdk.start() runs stays a no-op for the lifetime of the process.
const instruments = (): Instruments => {
    if (cached) {
        return cached;
    }

    const meter = api.metrics.getMeter(METER_NAME, METER_VERSION);

    cached = {
        httpRequests: meter.createCounter('http.server.requests', {
            description: 'HTTP requests, by route template and status code',
            unit: '{request}',
        }),
        httpDuration: meter.createHistogram('http.server.duration', {
            description: 'HTTP request latency',
            unit: 'ms',
        }),
        pageViews: meter.createCounter('app.page.views', {
            description: 'SPA page views reported by the browser beacon, by route pattern',
            unit: '{view}',
        }),
        sessionDuration: meter.createHistogram('app.session.duration', {
            description: 'Length of a browser tab session, reported once when the tab goes away',
            unit: 's',
            // The defaults are tuned for millisecond latency and put almost every visit in one
            // bucket. These are the boundaries that answer "did they bounce or did they read".
            advice: { explicitBucketBoundaries: [5, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200] },
        }),
        sessionHeartbeats: meter.createCounter('app.session.heartbeats', {
            description: 'One per minute per visible tab — engaged time that survives a lost end beacon',
            unit: '{heartbeat}',
        }),
        authEvents: meter.createCounter('app.auth.events', {
            description: 'Signup and activation funnel steps',
            unit: '{event}',
        }),
    };

    return cached;
};

// ─── HTTP ─────────────────────────────────────────────────────────────────────

export const recordHttpRequest = (method: string, route: string, statusCode: number, durationMs: number): void => {
    instruments().httpRequests.add(1, {
        'http.request.method': method,
        'http.route': route,
        'http.response.status_code': statusCode,
    });
    instruments().httpDuration.record(durationMs, { 'http.request.method': method, 'http.route': route });
};

// ─── Process ──────────────────────────────────────────────────────────────────

// CPU and memory of this process, read once per export rather than recorded by anyone. Called once,
// after sdk.start(): not part of instruments(), which a server without traffic would never build.
export const observeProcess = (): void => {
    const meter = api.metrics.getMeter(METER_NAME, METER_VERSION);

    meter
        .createObservableCounter('process.cpu.time', {
            description: 'CPU time used since the process started; its rate is the number of cores in use',
            unit: 's',
        })
        .addCallback((result) => {
            const { user, system } = process.cpuUsage();
            result.observe(user / 1_000_000, { 'cpu.mode': 'user' });
            result.observe(system / 1_000_000, { 'cpu.mode': 'system' });
        });

    meter
        .createObservableUpDownCounter('process.memory.usage', {
            description: 'Physical memory in use (RSS), what the container memory limit counts',
            unit: 'By',
        })
        .addCallback((result) => result.observe(process.memoryUsage.rss()));
};

// ─── Page views and sessions ──────────────────────────────────────────────────

export const recordPageView = (route: string, authenticated: boolean, lang: string): void =>
    instruments().pageViews.add(1, { route, authenticated, lang });

export const recordSessionHeartbeat = (authenticated: boolean): void =>
    instruments().sessionHeartbeats.add(1, { authenticated });

export const recordSessionEnd = (durationSeconds: number, authenticated: boolean, singlePage: boolean): void =>
    instruments().sessionDuration.record(durationSeconds, { authenticated, single_page: singlePage });

// ─── Auth and activation funnel ───────────────────────────────────────────────

export type AuthEvent =
    | 'signup'
    | 'verification_email_sent'
    | 'email_verified'
    | 'login'
    | 'password_reset_requested'
    | 'password_reset_completed';

export type AuthOutcome =
    | 'success'
    | 'invalid_credentials'
    | 'banned'
    | 'rate_limited'
    | 'unavailable'
    | 'invalid_token'
    | 'rejected';

export const recordAuthEvent = (event: AuthEvent, outcome: AuthOutcome = 'success'): void =>
    instruments().authEvents.add(1, { event, outcome });

// ─── Adding your own ──────────────────────────────────────────────────────────
//
// 1. Add the instrument to `Instruments` and create it in instruments() above.
// 2. Export a small record helper with a closed set of attribute values.
// 3. Call the helper from the router; never touch the OpenTelemetry API there.
