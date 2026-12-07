// The product's identity, in one place. Rename the app here (and in client/src/lib/app.ts) if
// the product is renamed.

/** Human-readable product name, used in mail copy and dev pages. */
export const APP_NAME = 'Interior Planner';

/**
 * Machine name: the OpenTelemetry service.name, the compiled binary name and the tracer/meter name.
 * Keep it lowercase and free of spaces.
 */
export const SERVICE_NAME = 'interior-planner';

export const SERVICE_VERSION = '1.0.0';

/** Languages the app ships translations for. Mirrors client/src/i18n/translations.ts. */
export const ALLOWED_LANGS = ['en-US', 'nl-NL'] as const;
