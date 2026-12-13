import { createHash, randomBytes } from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

// Storage for the OAuth authorization server MCP clients connect through (see mcp/oauthProvider.ts).
// Codes and tokens are random strings handed to the client once; only their sha256 is stored.

/** How long someone has to log in and approve a connection. */
const GRANT_TTL_SEC = 15 * 60;
const ACCESS_TTL_SEC = 60 * 60;
const REFRESH_TTL_SEC = 60 * 24 * 60 * 60;

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');

// ---- Clients ------------------------------------------------------------------------------------

/** A registered client as the MCP SDK sees it: its registration metadata plus id and secret. */
export type StoredClient = Record<string, unknown> & { client_id: string; client_secret?: string };

export const getOAuthClient = (clientId: string): StoredClient | undefined => {
    const row = getDb()
        .prepare('SELECT client_id, client_secret, metadata FROM oauth_clients WHERE client_id = ?')
        .get(clientId) as { client_id: string; client_secret: string | null; metadata: string } | null;
    if (!row) return undefined;
    return {
        ...(JSON.parse(row.metadata) as Record<string, unknown>),
        client_id: row.client_id,
        ...(row.client_secret ? { client_secret: row.client_secret } : {}),
    };
};

export const saveOAuthClient = (client: StoredClient): void => {
    const { client_id, client_secret, ...metadata } = client;
    getDb()
        .prepare('INSERT INTO oauth_clients (client_id, client_secret, metadata, created_at) VALUES (?, ?, ?, ?)')
        .run(client_id, client_secret ?? null, JSON.stringify(metadata), nowSec());
};

/** A client's name as it registered itself, for the consent page and the list of connected apps. */
export const clientName = (client: StoredClient | undefined) =>
    (typeof client?.client_name === 'string' && client.client_name.trim()) || 'An unnamed app';

// ---- Grants: from "log in and approve" to an authorization code ----------------------------------

export type Grant = {
    id: string;
    client_id: string;
    redirect_uri: string;
    code_challenge: string;
    state: string | null;
    scopes: string;
    resource: string | null;
    user_id: string | null;
    expires_at: number;
};

const GRANT_COLUMNS = 'id, client_id, redirect_uri, code_challenge, state, scopes, resource, user_id, expires_at';

export const createGrant = (fields: Omit<Grant, 'id' | 'user_id' | 'expires_at'>): Grant => {
    const db = getDb();
    db.prepare('DELETE FROM oauth_grants WHERE expires_at < ?').run(nowSec());
    const grant: Grant = { ...fields, id: uuidv4(), user_id: null, expires_at: nowSec() + GRANT_TTL_SEC };
    db.prepare(`INSERT INTO oauth_grants (${GRANT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        grant.id,
        grant.client_id,
        grant.redirect_uri,
        grant.code_challenge,
        grant.state,
        grant.scopes,
        grant.resource,
        grant.user_id,
        grant.expires_at,
    );
    return grant;
};

/** A grant still waiting for someone to approve it. */
export const getPendingGrant = (id: string): Grant | null =>
    getDb()
        .prepare(`SELECT ${GRANT_COLUMNS} FROM oauth_grants WHERE id = ? AND user_id IS NULL AND expires_at >= ?`)
        .get(id, nowSec()) as Grant | null;

/** The user approved: returns the authorization code for the client (once), or null if it expired. */
export const approveGrant = (id: string, userId: string): string | null => {
    const code = secret();
    const changed = getDb()
        .prepare(
            `UPDATE oauth_grants SET user_id = ?, code_hash = ?, expires_at = ?
             WHERE id = ? AND user_id IS NULL AND expires_at >= ?`,
        )
        // From here the client has a few minutes to exchange the code.
        .run(userId, sha256(code), nowSec() + 5 * 60, id, nowSec()).changes;
    return changed > 0 ? code : null;
};

export const deleteGrant = (id: string) => getDb().prepare('DELETE FROM oauth_grants WHERE id = ?').run(id);

/** The approved grant an authorization code belongs to, if it is the client's and still valid. */
export const grantForCode = (clientId: string, code: string): Grant | null =>
    getDb()
        .prepare(
            `SELECT ${GRANT_COLUMNS} FROM oauth_grants
             WHERE code_hash = ? AND client_id = ? AND user_id IS NOT NULL AND expires_at >= ?`,
        )
        .get(sha256(code), clientId, nowSec()) as Grant | null;

// ---- Tokens --------------------------------------------------------------------------------------

export type IssuedTokens = {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
    token_type: 'bearer';
};

/** Exchanges an approved grant for a new connection; the grant is used up. */
export const issueTokens = (grant: Grant): IssuedTokens => {
    const access = secret();
    const refresh = secret();
    const now = nowSec();
    const db = getDb();
    db.transaction(() => {
        db.prepare('DELETE FROM oauth_grants WHERE id = ?').run(grant.id);
        db.prepare(
            `INSERT INTO oauth_tokens (id, client_id, user_id, access_hash, refresh_hash, scopes, resource,
                access_expires_at, refresh_expires_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
            uuidv4(),
            grant.client_id,
            grant.user_id,
            sha256(access),
            sha256(refresh),
            grant.scopes,
            grant.resource,
            now + ACCESS_TTL_SEC,
            now + REFRESH_TTL_SEC,
            now,
        );
    })();
    return {
        access_token: access,
        refresh_token: refresh,
        expires_in: ACCESS_TTL_SEC,
        scope: grant.scopes,
        token_type: 'bearer',
    };
};

/** Swaps a refresh token for a fresh pair (the old refresh token stops working), or null. */
export const refreshTokens = (clientId: string, refreshToken: string): IssuedTokens | null => {
    const db = getDb();
    const row = db
        .prepare(
            'SELECT id, scopes FROM oauth_tokens WHERE refresh_hash = ? AND client_id = ? AND refresh_expires_at >= ?',
        )
        .get(sha256(refreshToken), clientId, nowSec()) as { id: string; scopes: string } | null;
    if (!row) return null;
    const access = secret();
    const refresh = secret();
    const now = nowSec();
    db.prepare(
        `UPDATE oauth_tokens SET access_hash = ?, refresh_hash = ?, access_expires_at = ?, refresh_expires_at = ?
         WHERE id = ?`,
    ).run(sha256(access), sha256(refresh), now + ACCESS_TTL_SEC, now + REFRESH_TTL_SEC, row.id);
    return {
        access_token: access,
        refresh_token: refresh,
        expires_in: ACCESS_TTL_SEC,
        scope: row.scopes,
        token_type: 'bearer',
    };
};

export type AccessGrant = {
    userId: string;
    clientId: string;
    scopes: string[];
    expiresAt: number;
    resource: string | null;
};

/** Who a live access token acts for, or null. */
export const verifyAccess = (accessToken: string): AccessGrant | null => {
    const db = getDb();
    const row = db
        .prepare(
            `SELECT id, user_id, client_id, scopes, access_expires_at, resource, last_used_at FROM oauth_tokens
             WHERE access_hash = ? AND access_expires_at >= ?`,
        )
        .get(sha256(accessToken), nowSec()) as {
        id: string;
        user_id: string;
        client_id: string;
        scopes: string;
        access_expires_at: number;
        resource: string | null;
        last_used_at: number | null;
    } | null;
    if (!row) return null;
    // Enough for "last used" in the list of connections, without a write on every request.
    if (!row.last_used_at || nowSec() - row.last_used_at > 60) {
        db.prepare('UPDATE oauth_tokens SET last_used_at = ? WHERE id = ?').run(nowSec(), row.id);
    }
    return {
        userId: row.user_id,
        clientId: row.client_id,
        scopes: row.scopes.split(' ').filter(Boolean),
        expiresAt: row.access_expires_at,
        resource: row.resource,
    };
};

/** Ends the connection a token (access or refresh) belongs to, if it is the client's. */
export const revokeToken = (clientId: string, token: string): void => {
    const hash = sha256(token);
    getDb()
        .prepare('DELETE FROM oauth_tokens WHERE client_id = ? AND (access_hash = ? OR refresh_hash = ?)')
        .run(clientId, hash, hash);
};

// ---- Connections, as the user sees them in Settings ----------------------------------------------

export type Connection = { client_id: string; name: string; connected_at: number; last_used_at: number | null };

/** The apps connected to a user's account, one entry per app however often it connected. */
export const listConnections = (userId: string): Connection[] => {
    const rows = getDb()
        .prepare(
            `SELECT client_id, MIN(created_at) AS connected_at, MAX(last_used_at) AS last_used_at FROM oauth_tokens
             WHERE user_id = ? AND refresh_expires_at >= ? GROUP BY client_id ORDER BY connected_at DESC`,
        )
        .all(userId, nowSec()) as Omit<Connection, 'name'>[];
    return rows.map((r) => ({ ...r, name: clientName(getOAuthClient(r.client_id)) }));
};

export const disconnect = (userId: string, clientId: string): boolean =>
    getDb().prepare('DELETE FROM oauth_tokens WHERE user_id = ? AND client_id = ?').run(userId, clientId).changes > 0;
