import { AsyncLocalStorage } from 'node:async_hooks';
import { Writable } from 'node:stream';
import { context as otelContext, TraceFlags, trace } from '@opentelemetry/api';
import { type LogAttributes, type LogRecord, logs, SeverityNumber } from '@opentelemetry/api-logs';
import logger from 'pino';
import pretty from 'pino-pretty';
import { NIL } from 'uuid';
import config from './config';
import { SERVICE_NAME, SERVICE_VERSION } from './constants';
import { getSpanContext } from './trace';

export interface LoggerContext {
    correlationId: string;
    logger: ReturnType<typeof nonCorrelatedLogger>;
}

export const context = new AsyncLocalStorage<LoggerContext>();

let defaultLogger: logger.Logger | null = null;
let streams: ReturnType<typeof logger.multistream> | null = null;
let otelAttached = false;

/** Pino's numeric levels mapped onto the OpenTelemetry severity range. */
const severities: Record<number, [SeverityNumber, string]> = {
    10: [SeverityNumber.TRACE, 'trace'],
    20: [SeverityNumber.DEBUG, 'debug'],
    30: [SeverityNumber.INFO, 'info'],
    40: [SeverityNumber.WARN, 'warn'],
    50: [SeverityNumber.ERROR, 'error'],
    60: [SeverityNumber.FATAL, 'fatal'],
};

const configuredLevel = () => (config.get('flags.debug') ? 'debug' : 'info');

/**
 * Stamps every record with the trace it was written inside of, which is what lets the observability backend jump from a
 * log line to its span and back. Only active once the OTLP stream is attached, so local runs keep
 * their clean pretty-printed output.
 */
const traceContextMixin = () => {
    const spanContext = otelAttached ? getSpanContext() : null;

    return spanContext
        ? { trace_id: spanContext.traceId, span_id: spanContext.spanId, trace_flags: spanContext.traceFlags }
        : {};
};

/**
 * Turns one serialized pino record into an OpenTelemetry log record. `trace_id`/`span_id` are lifted
 * back out of the payload into a real span context (rather than left as attributes) because that is
 * the only form the exporter turns into the record's trace fields.
 * @param line One serialized pino record, without its trailing newline.
 * @returns The log record to emit, or null when the line is not parseable JSON.
 */
export const toLogRecord = (line: string): LogRecord | null => {
    let record: Record<string, unknown>;

    try {
        record = JSON.parse(line);
    } catch {
        // A record we cannot parse is not worth taking the logger down for, the same line still went
        // to stdout through the other stream.
        return null;
    }

    const {
        time,
        level,
        pid,
        hostname,
        msg,
        trace_id: traceId,
        span_id: spanId,
        trace_flags: traceFlags,
        ...attributes
    } = record;

    const [severityNumber, severityText] = severities[level as number] ?? [SeverityNumber.UNSPECIFIED, undefined];

    return {
        ...(typeof time === 'number' ? { timestamp: time } : {}),
        severityNumber,
        ...(severityText ? { severityText } : {}),
        ...(typeof msg === 'string' ? { body: msg } : {}),
        attributes: attributes as LogAttributes,
        ...(typeof traceId === 'string' && typeof spanId === 'string'
            ? {
                  context: trace.setSpanContext(otelContext.active(), {
                      traceId,
                      spanId,
                      traceFlags: typeof traceFlags === 'number' ? traceFlags : TraceFlags.SAMPLED,
                  }),
              }
            : {}),
    };
};

/**
 * A pino destination that forwards records to the logger provider started in app.ts. Chunks are line
 * buffered because a Writable is handed whatever the caller wrote, not necessarily whole records.
 */
const otelLogStream = () => {
    const otelLogger = logs.getLogger(SERVICE_NAME, SERVICE_VERSION);
    let pending = '';

    return new Writable({
        write(chunk, _encoding, callback) {
            pending += chunk.toString();

            const lines = pending.split('\n');
            pending = lines.pop() ?? '';

            for (const line of lines) {
                const logRecord = line ? toLogRecord(line) : null;

                if (logRecord) {
                    otelLogger.emit(logRecord);
                }
            }

            callback();
        },
    });
};

/**
 * Pino's `transport` option spawns a worker thread that resolves the target package by module path at
 * runtime, which is a poor fit for Bun and, in the case of pino-opentelemetry-transport, does not work
 * at all: that package is built on pino-abstract-transport with `expectPinoConfig: true`, a flag pino
 * only satisfies when it spawns the transport itself in a worker. Every destination is therefore
 * constructed in-process here and combined with multistream.
 *
 * Each entry carries an explicit level: multistream defaults a stream without one to `info` and drops
 * everything below it, which would silently swallow every debug record even when LOG_OUTPUT_DEBUG is
 * set.
 */
export const nonCorrelatedLogger = () => {
    if (defaultLogger) {
        return defaultLogger;
    }

    try {
        const level = configuredLevel();

        streams = logger.multistream([
            config.get('flags.jsonlog')
                ? { level, stream: logger.destination({ dest: 1, sync: false }) } // this writes to STDOUT
                : { level, stream: pretty({ colorize: true }) },
        ]);

        defaultLogger = logger({ level, mixin: traceContextMixin }, streams);

        return defaultLogger;
    } catch {
        streams = logger.multistream([{ level: 'info', stream: pretty({ colorize: true }) }]);
        defaultLogger = logger(streams);

        return defaultLogger;
    }
};

/**
 * Attaches the OpenTelemetry log stream to the logger. Called from app.ts once the SDK — and with it
 * the logger provider the stream emits into — has started, which is prod only.
 *
 * Emitting into the SDK's own logger provider rather than through pino-opentelemetry-transport also
 * reuses the resource of the tracer and meter providers, which is what keeps `service.name` identical
 * across all three signals so they are filed under one service.
 */
export const attachOtelLogStream = (): void => {
    // Ensure the logger (and therefore the multistream) exists before adding to it.
    nonCorrelatedLogger();

    streams?.add({ level: configuredLevel(), stream: otelLogStream() });
    otelAttached = true;
};

export const log = () => {
    const store = context.getStore();
    return store?.logger ?? defaultLogger ?? nonCorrelatedLogger();
};

// Adds fields to every subsequent log line of the current request.
//
// contextMiddleware runs globally, long before any route knows who is calling, so the user id can
// only be attached once authMiddleware has decoded the JWT. This re-childs the logger inside the
// store that is already open rather than opening a second AsyncLocalStorage scope: log() reads
// store.logger on every call, and a nested context.run() would leave two stores to keep in step
// for no gain. Metrics deliberately carry no identity, which makes this the only way back from a
// user's complaint to their requests in the logs.
export const enrichLogContext = (fields: Record<string, string>): void => {
    const store = context.getStore();
    if (!store) {
        return;
    }

    store.logger = store.logger.child(fields);
};

export const getCorrelationId = () => {
    const store = context.getStore();
    return store?.correlationId ?? NIL;
};
