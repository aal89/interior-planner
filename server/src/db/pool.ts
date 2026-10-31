import { Pool } from 'pg';
import { nonCorrelatedLogger } from '../log';
import { SpanKind, withSpan } from '../trace';

let pool: Pool;

// Wraps pool.query so every statement produces a span. Bun cannot auto-instrument pg (see ../trace),
// and patching the pool once here covers every accessor without touching their call sites. Only the
// statement text is recorded — bound values are deliberately left off the span, they can carry user
// data.
const traceQueries = (target: Pool) => {
    const query = target.query.bind(target);

    // biome-ignore lint/suspicious/noExplicitAny: pg types query() through a large overload set
    target.query = ((...args: any[]) => {
        const statement = typeof args[0] === 'string' ? args[0] : args[0]?.text;
        const operation = String(statement ?? '')
            .trim()
            .split(/\s+/)[0]
            ?.toUpperCase();

        return withSpan(
            `pg ${operation ?? 'QUERY'}`,
            { 'db.system.name': 'postgresql', 'db.operation.name': operation, 'db.query.text': statement },
            // biome-ignore lint/suspicious/noExplicitAny: forwarding the overloaded arguments verbatim
            async () => (query as any)(...args),
            SpanKind.CLIENT,
        );
    }) as typeof target.query;
};

export const initDbPool = (connectionString: string, poolSize = 5, idleTimeoutMillis = 10000): void => {
    if (pool) {
        return;
    }

    let connectCount = 0;

    const url = new URL(connectionString);

    nonCorrelatedLogger().debug(
        { host: url.hostname, port: url.port, poolSize, idleTimeoutMillis },
        'Initializing new database connection pool',
    );

    pool = new Pool({ connectionString, max: poolSize, idleTimeoutMillis });

    traceQueries(pool);

    pool.on('error', async (err) => {
        nonCorrelatedLogger().fatal({ err }, 'Unexpected error on db pool');
        process.exit(128);
    });

    pool.on('connect', () => {
        if (++connectCount === poolSize) {
            nonCorrelatedLogger().debug(
                { host: url.hostname, port: url.port, poolSize, connectCount },
                'Maximum number of clients connected',
            );
        }
    });
};

export const shutDownDbPool = async (): Promise<void> => {
    if (!pool) {
        nonCorrelatedLogger().debug('No initialized database pool found, skipping shutdown');
        return;
    }

    await pool.end();
    pool = null as unknown as Pool;

    nonCorrelatedLogger().debug('Database pool closed successfully');
};

export const healthCheckDbPool = async () => {
    if (!pool) {
        throw new Error('No initialized database pool found');
    }

    try {
        await pool.query('SELECT NOW()');
    } catch (err) {
        const pgErr = err as Error & { code?: string };
        throw new Error(`Database pool health check failed: ${pgErr.message} (code: ${pgErr.code ?? 'unknown'})`);
    }
};

export const getDbPool = () => {
    if (!pool) {
        throw new Error('Database pool not initialized, call initDbPool() first');
    }

    return pool;
};
