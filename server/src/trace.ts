import { SERVICE_NAME, SERVICE_VERSION } from './constants';
import { type Attributes, type Span, type SpanContext, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';

// Sibling of metrics.ts, and the only place the tracing API is touched directly.
//
// Bun does not implement the CommonJS loader hooks (require-in-the-middle / import-in-the-middle)
// that @opentelemetry/instrumentation is built on, so @opentelemetry/auto-instrumentations-node
// reports nothing under this runtime — no express spans, no pg spans, no fetch spans. Every span
// this application produces is therefore created by hand, through the helpers below:
//
//   - the HTTP server span per request, in middlewares/context.ts
//   - a span per PostgreSQL statement, in db/pool.ts
//   - wrap any outbound call (third-party API, webhook, ...) in withSpan(..., SpanKind.CLIENT)
//
// Outside prod no TracerProvider is registered and @opentelemetry/api hands back a no-op tracer, so
// these helpers cost effectively nothing and are safe to call unconditionally — the same bargain
// metrics.ts makes with its no-op meter.

const TRACER_NAME = SERVICE_NAME;
const TRACER_VERSION = SERVICE_VERSION;

const tracer = () => trace.getTracer(TRACER_NAME, TRACER_VERSION);

// Re-exported so call sites only ever import OpenTelemetry through this module.
export { SpanKind, SpanStatusCode };

// Runs fn inside a new active span, recording anything it throws on that span before rethrowing.
// The span is always ended, including on the error path.
//
// `kind` defaults to INTERNAL; pass CLIENT for work that leaves the process, which is what makes
// the tracing backend treat the span as an external dependency rather than as in-process work.
export const withSpan = async <T>(
    name: string,
    attributes: Attributes,
    fn: (span: Span) => Promise<T>,
    kind: SpanKind = SpanKind.INTERNAL,
): Promise<T> =>
    tracer().startActiveSpan(name, { attributes, kind }, async (span) => {
        try {
            return await fn(span);
        } catch (err) {
            span.recordException(err as Error);
            span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });

            throw err;
        } finally {
            span.end();
        }
    });

// Opens a span that outlives the call that started it, for work whose end is signalled by an event
// rather than by a promise resolving — an express response finishing, in practice. The caller owns
// the returned span and must end() it; `run` makes it the active span for everything the callback
// starts, so spans created downstream nest under it.
export const startSpan = <T>(
    name: string,
    attributes: Attributes,
    run: (span: Span) => T,
    kind: SpanKind = SpanKind.INTERNAL,
): T => tracer().startActiveSpan(name, { attributes, kind }, run);

// The span context of the currently active span, or null when nothing is being traced. Used to
// stamp log records with the trace they belong to, see ./log.
export const getSpanContext = (): SpanContext | null => trace.getActiveSpan()?.spanContext() ?? null;
