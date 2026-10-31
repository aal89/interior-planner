import { TimeInMs } from './TimeInMs';

type CacheEntry<T> = {
    value: T;
    expiresAt: number;
};

export class Cache<T> {
    private store = new Map<string, CacheEntry<T>>();

    constructor(private readonly ttlMs: TimeInMs) {}

    get(key: string): T | null {
        const entry = this.store.get(key);
        if (!entry) return null;
        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }
        return entry.value;
    }

    set(key: string, value: T): void {
        this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    }

    delete(key: string): void {
        this.store.delete(key);
    }

    clear(): void {
        this.store.clear();
    }
}
