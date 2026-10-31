// Knex publishes no types for its individual dialects, and has no `exports` map, so the deep import
// in ./db/knexBunSqlite.ts resolves at runtime but not for tsc. The shape declared here is only the
// part that subclass touches; see that file for why it subclasses the dialect at all.
declare module 'knex/lib/dialects/better-sqlite3' {
    // biome-ignore lint/suspicious/noExplicitAny: knex's dialect internals are untyped throughout
    type Any = any;

    export default class Client_BetterSQLite3 {
        constructor(config: Any);
        driver: Any;
        connectionSettings: { filename: string; options?: { readonly?: boolean } };
        _driver(): Any;
        acquireRawConnection(): Promise<Any>;
        destroyRawConnection(connection: Any): Promise<void>;
        _query(connection: Any, obj: Any): Promise<Any>;
        _formatBindings(bindings: Any): Any[];
    }
}
