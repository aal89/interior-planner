import { ok } from 'node:assert';
import { Router } from 'express';
import {
    approveGrant,
    clientName,
    deleteGrant,
    disconnect,
    getOAuthClient,
    getPendingGrant,
    listConnections,
} from '../db/data/oauth';
import { authMiddleware, type AuthUser } from '../middlewares/auth';

// The app's side of connecting an MCP client (Claude, say): the consent page reads a pending grant and
// approves or denies it as the logged-in user; Settings lists connected apps and disconnects them.
// The OAuth endpoints themselves (/authorize, /token, …) are the MCP SDK's, mounted in mcp/router.ts.

export const oauthRouter = Router();

/** The client's redirect URI with the answer added, keeping any query it already has. */
const redirectWith = (redirectUri: string, params: Record<string, string | null>) => {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries(params)) if (value !== null) url.searchParams.set(key, value);
    return url.href;
};

// GET /api/oauth/grants/:id: what the consent page shows: which app asks, and where it sends you back.
oauthRouter.get('/oauth/grants/:id', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const grant = getPendingGrant(req.params.id);
    if (!grant) return res.status(404).json({ ok: false, message: 'This connection request has expired' });
    const client = getOAuthClient(grant.client_id);
    return res.json({
        ok: true,
        data: {
            client_name: clientName(client),
            client_uri: typeof client?.client_uri === 'string' ? client.client_uri : null,
            redirect_host: new URL(grant.redirect_uri).host,
        },
    });
});

// POST /api/oauth/grants/:id/approve: the user lets the app in; the page then follows redirect_to.
oauthRouter.post('/oauth/grants/:id/approve', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const user = res.locals.user as AuthUser;
    const grant = getPendingGrant(req.params.id);
    const code = grant && approveGrant(grant.id, user.sub);
    if (!grant || !code) return res.status(404).json({ ok: false, message: 'This connection request has expired' });
    return res.json({
        ok: true,
        data: { redirect_to: redirectWith(grant.redirect_uri, { code, state: grant.state }) },
    });
});

// POST /api/oauth/grants/:id/deny: the user says no; the app is told so (access_denied).
oauthRouter.post('/oauth/grants/:id/deny', authMiddleware, (req, res) => {
    ok(req.params.id && typeof req.params.id === 'string');
    const grant = getPendingGrant(req.params.id);
    if (!grant) return res.status(404).json({ ok: false, message: 'This connection request has expired' });
    deleteGrant(grant.id);
    return res.json({
        ok: true,
        data: { redirect_to: redirectWith(grant.redirect_uri, { error: 'access_denied', state: grant.state }) },
    });
});

// GET /api/oauth/connections: the apps connected to the user's account.
oauthRouter.get('/oauth/connections', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    return res.json({ ok: true, data: listConnections(user.sub) });
});

oauthRouter.delete('/oauth/connections/:clientId', authMiddleware, (req, res) => {
    ok(req.params.clientId && typeof req.params.clientId === 'string');
    const user = res.locals.user as AuthUser;
    if (!disconnect(user.sub, req.params.clientId)) {
        return res.status(404).json({ ok: false, message: 'Connection not found' });
    }
    return res.status(204).send();
});
