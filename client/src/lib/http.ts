import { DEFAULT_LOCALE, storedLocale } from '@/lib/languages';

const CORRELATION_ID_KEY = 'x-correlation-id';
const TOKEN_KEY = 'token';

function syncCorrelationId(res: Response): void {
    const id = res.headers.get(CORRELATION_ID_KEY);
    if (id) {
        localStorage.setItem(CORRELATION_ID_KEY, id);
    }
}

function buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept-Language': storedLocale() ?? DEFAULT_LOCALE,
    };
    const correlationId = localStorage.getItem(CORRELATION_ID_KEY);
    if (correlationId) {
        headers[CORRELATION_ID_KEY] = correlationId;
    }
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
}

// Routes that follow the response envelope send { ok: true, data }; hand call sites the inner data,
// so they read res.data.x whichever shape the route uses. Unenveloped bodies pass through unchanged.
const unwrap = (body: unknown): unknown =>
    typeof body === 'object' && body !== null && (body as { ok?: unknown }).ok === true && 'data' in body
        ? (body as { data: unknown }).data
        : body;

let onBanned: ((reason?: string) => void) | null = null;

/** What to do when the server says the logged-in account is banned; AuthContext logs them out. */
export const setBannedHandler = (handler: typeof onBanned): void => {
    onBanned = handler;
};

// Only with a token: a banned account trying to log in gets the same answer, which the login form shows.
const checkBanned = (status: number, body: unknown): void => {
    if (status !== 403 || typeof body !== 'object' || body === null || !localStorage.getItem(TOKEN_KEY)) return;
    const { banned, message } = body as { banned?: unknown; message?: unknown };
    if (banned === true) onBanned?.(typeof message === 'string' ? message : undefined);
};

type ApiResponse<T> =
    | { ok: true; status: number; data: T }
    | { ok: false; status: number; data: { message?: string; error?: string } };

async function get<T>(url: string): Promise<ApiResponse<T>> {
    const res = await fetch(url, {
        method: 'GET',
        headers: buildHeaders(),
    });
    syncCorrelationId(res);
    const data = await res.json();
    checkBanned(res.status, data);
    return res.ok
        ? { ok: true, status: res.status, data: unwrap(data) as T }
        : { ok: false, status: res.status, data: data as { message?: string } };
}

async function post<T>(url: string, body: unknown): Promise<ApiResponse<T>> {
    const res = await fetch(url, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(body),
    });
    syncCorrelationId(res);
    const data = await res.json();
    checkBanned(res.status, data);
    return res.ok
        ? { ok: true, status: res.status, data: unwrap(data) as T }
        : { ok: false, status: res.status, data: data as { message?: string } };
}

async function patch<T>(url: string, body: unknown): Promise<ApiResponse<T>> {
    const res = await fetch(url, {
        method: 'PATCH',
        headers: buildHeaders(),
        body: JSON.stringify(body),
    });
    syncCorrelationId(res);
    const data = await res.json();
    checkBanned(res.status, data);
    return res.ok
        ? { ok: true, status: res.status, data: unwrap(data) as T }
        : { ok: false, status: res.status, data: data as { message?: string } };
}

/** A refused delete carries the server's message, when it sent one. */
async function del(url: string): Promise<{ ok: boolean; status: number; message?: string }> {
    const res = await fetch(url, {
        method: 'DELETE',
        headers: buildHeaders(),
    });
    syncCorrelationId(res);
    if (res.ok) return { ok: true, status: res.status };
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    checkBanned(res.status, body);
    return {
        ok: false,
        status: res.status,
        ...(typeof body?.message === 'string' ? { message: body.message } : {}),
    };
}

// Saves a file the API returns, rather than parsing it as JSON. It goes through the same headers
// as every other call — a bare fetch would drop the auth token, and this endpoint needs it — and
// only then hands the blob to an object URL so the browser writes it to disk.
async function download(url: string, filename: string): Promise<{ ok: boolean; status: number; message?: string }> {
    const res = await fetch(url, {
        method: 'GET',
        headers: buildHeaders(),
    });
    syncCorrelationId(res);

    if (!res.ok) {
        // A failure still comes back as JSON, so the caller can show the same message it would on
        // any other call.
        const data = await res.json().catch(() => ({}) as { message?: string });
        checkBanned(res.status, data);
        return { ok: false, status: res.status, message: (data as { message?: string }).message };
    }

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(objectUrl);

    return { ok: true, status: res.status };
}

// Sends a file as the raw request body — no multipart, no FormData. The server streams it straight
// to disk, so nothing on either side has to hold a database file in memory.
async function upload<T>(url: string, file: File): Promise<ApiResponse<T>> {
    const res = await fetch(url, {
        method: 'POST',
        // Content-Type is overridden, not merged away: buildHeaders() declares JSON, which would
        // send this body through express.json() and its 2 MB limit.
        headers: { ...buildHeaders(), 'Content-Type': 'application/octet-stream' },
        body: file,
    });
    syncCorrelationId(res);
    const data = await res.json();
    checkBanned(res.status, data);
    return res.ok
        ? { ok: true, status: res.status, data: unwrap(data) as T }
        : { ok: false, status: res.status, data: data as { message?: string } };
}

export function clearCorrelationId(): void {
    localStorage.removeItem(CORRELATION_ID_KEY);
}

export const http = { get, post, patch, delete: del, download, upload };
