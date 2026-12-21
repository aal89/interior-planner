import { ok } from 'assert';
import path from 'node:path';
import { hasDeepValue } from 'has-deep-value';
import { APP_NAME } from './constants';
import { DotNotation, DotNotationValue, getPropertyDeep, setPropertyDeep } from './utils/object';

let config: {
    deploymentEnv: 'local' | 'test' | 'prod';
    port: string;
    // The public origin of the site, e.g. https://www.example.com. Used for CORS and for the links
    // in transactional mail. Falls back to the request's host when empty.
    publicUrl: string;
    db: {
        // Optional Postgres connection. When empty the pool in db/pool.ts is never initialised.
        connectionString: string;
        poolSize: number;
        idleTimeoutMillis: number;
        sqlite: {
            path: string;
            backupDir: string;
            backupRetention: number;
        };
    };
    storage: {
        // Where uploaded files live (high-quality 3D models of Studio furniture). Like backups, beside
        // the database by default, so it lands on the same (mounted) volume.
        modelsDir: string;
    };
    flags: {
        jsonlog: boolean;
        debug: boolean;
    };
    adminUser: string;
    jwt: {
        secret: string;
    };
    smtp: {
        host: string;
        port: number;
        user: string;
        pass: string;
        from: string;
    };
    geoBlock: {
        // GEO_BLOCK_FORCE_OFF=true lets everyone in whatever the admin page says: the way back in
        // after locking yourself out.
        forceOff: boolean;
    };
    cron: {
        secret: string;
    };
    encryption: {
        key: string;
    };
    mcp: {
        // Origin of the OAuth authorization server and the MCP endpoint (/mcp), and where the consent
        // page lives. PUBLIC_URL in production; locally the Vite dev server, which proxies to this one.
        issuerUrl: string;
    };
};

const isDeploymentEnv = (value: string | undefined): value is 'local' | 'test' | 'prod' =>
    value === 'local' || value === 'test' || value === 'prod';

export default {
    load: () => {
        const deploymentEnv = process.env.DEPLOYMENT_ENV;
        ok(isDeploymentEnv(deploymentEnv), 'DEPLOYMENT_ENV is not set to local, test or prod');
        ok(process.env.JWT_SECRET, 'JWT_SECRET is not set');

        if (deploymentEnv === 'prod') {
            // The OTLP exporters read these from the environment themselves; asserting them here only
            // makes a misconfigured deploy die at boot instead of silently dropping telemetry.
            ok(process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT, 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is not set');
            ok(process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT is not set');
            ok(process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT, 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT is not set');
            ok(process.env.CRON_SECRET, 'CRON_SECRET is not set');
        }

        // Only needed by utils/crypto.ts. Validated when present so a bad key fails at boot rather
        // than at the first encrypt().
        ok(
            !process.env.ENCRYPTION_KEY || /^[0-9a-f]{64}$/i.test(process.env.ENCRYPTION_KEY),
            'ENCRYPTION_KEY is not a 64-character hex string (32 bytes for AES-256)',
        );

        const sqlitePath = process.env.SQLITE_PATH ?? './dev.sqlite3';

        config = {
            deploymentEnv,
            port: process.env.PORT ?? '8080',
            publicUrl: (process.env.PUBLIC_URL ?? '').replace(/\/$/, ''),
            db: {
                connectionString: process.env.PG_CONNECTION_STRING ?? '',
                poolSize: parseInt(process.env.PG_POOL_SIZE ?? '5', 10),
                idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT ?? '10000', 10),
                sqlite: {
                    path: sqlitePath,
                    // Defaults to a `backups/` directory beside the database file, so a backup lands on
                    // the same (mounted) volume as the database rather than inside the container.
                    backupDir: process.env.SQLITE_BACKUP_PATH ?? path.join(path.dirname(sqlitePath), 'backups'),
                    // Number of backups kept on disk; the oldest are pruned after each new one.
                    backupRetention: parseInt(process.env.SQLITE_BACKUP_RETENTION ?? '14', 10),
                },
            },
            storage: {
                modelsDir: process.env.MODELS_PATH ?? path.join(path.dirname(sqlitePath), 'models'),
            },
            flags: {
                jsonlog: process.env.LOG_OUTPUT_JSON === 'true',
                debug: process.env.LOG_OUTPUT_DEBUG === 'true',
            },
            adminUser: process.env.ADMIN_USER ?? '',
            jwt: {
                secret: process.env.JWT_SECRET ?? '',
            },
            smtp: {
                host: process.env.SMTP_HOST ?? '',
                port: parseInt(process.env.SMTP_PORT ?? '587', 10),
                user: process.env.SMTP_USER ?? '',
                pass: process.env.SMTP_PASS ?? '',
                from: process.env.SMTP_FROM ?? `${APP_NAME} <noreply@example.com>`,
            },
            geoBlock: {
                forceOff: process.env.GEO_BLOCK_FORCE_OFF === 'true',
            },
            cron: {
                secret: process.env.CRON_SECRET ?? '',
            },
            encryption: {
                key: process.env.ENCRYPTION_KEY ?? '',
            },
            mcp: {
                issuerUrl: (process.env.PUBLIC_URL ?? '').replace(/\/$/, '') || 'http://localhost:5173',
            },
        };
    },
    set: <Path extends DotNotation<typeof config>>(dotNotation: Path, value: DotNotationValue<typeof config, Path>) => {
        if (!config) {
            throw new Error('Config not loaded, call load() first');
        }

        if (!hasDeepValue(config, dotNotation)) {
            throw new Error('Unknown config path, fix your dot notation');
        }

        setPropertyDeep(config, dotNotation, value);
    },
    get: <Path extends DotNotation<typeof config>>(dotNotation: Path) => {
        if (!config) {
            throw new Error('Config not loaded, call load() first');
        }

        if (!hasDeepValue(config, dotNotation)) {
            throw new Error('Unknown config path, fix your dot notation');
        }

        return getPropertyDeep(config, dotNotation);
    },
};
