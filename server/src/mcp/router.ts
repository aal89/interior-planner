import cors from 'cors';
import express, { Router } from 'express';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { getOAuthProtectedResourceMetadataUrl, mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import config from '../config';
import { APP_NAME } from '../constants';
import { findUserById, touchLastActive } from '../db/data/users';
import { log } from '../log';
import { MCP_SCOPE, oauthProvider } from './oauthProvider';
import { buildMcpServer } from './server';

/**
 * The MCP endpoint (/mcp) and the OAuth authorization server in front of it (/authorize, /token,
 * /register, /revoke and the /.well-known metadata, all from the MCP SDK). Mounted at the root in
 * app.ts, before the app's own CORS policy: MCP clients call from other origins, and authenticate
 * with bearer tokens rather than cookies, so any origin may.
 */
export const createMcpRouter = () => {
    const mcpRouter = Router();
    const issuer = new URL(config.get('mcp.issuerUrl'));
    const mcpUrl = new URL('/mcp', issuer);

    mcpRouter.use(
        mcpAuthRouter({
            provider: oauthProvider,
            issuerUrl: issuer,
            resourceServerUrl: mcpUrl,
            scopesSupported: [MCP_SCOPE],
            resourceName: APP_NAME,
        }),
    );

    const mcpCors = cors({
        origin: '*',
        exposedHeaders: ['Mcp-Session-Id', 'WWW-Authenticate'],
        allowedHeaders: ['Authorization', 'Content-Type', 'Mcp-Session-Id', 'Mcp-Protocol-Version', 'Last-Event-ID'],
    });

    const bearer = requireBearerAuth({
        verifier: oauthProvider,
        requiredScopes: [MCP_SCOPE],
        resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
    });

    mcpRouter.options('/mcp', mcpCors);

    // POST /mcp: one JSON-RPC exchange. Stateless: a fresh server and transport per request, bound to the
    // user the access token belongs to.
    mcpRouter.post('/mcp', mcpCors, express.json({ limit: '2mb' }), bearer, async (req, res, next) => {
        const userId = req.auth?.extra?.userId;
        const user = typeof userId === 'string' ? findUserById(userId) : null;
        if (!user || user.banned) {
            return res
                .status(403)
                .json({ jsonrpc: '2.0', error: { code: -32001, message: 'This account cannot be used' }, id: null });
        }
        // An assistant working for them counts as using the account, but its address is not theirs.
        touchLastActive(user.id, null);
        try {
            const server = buildMcpServer(user.id, req.auth?.clientId ?? null, user.role === 'admin');
            const transport = new StreamableHTTPServerTransport({});
            res.on('close', () => {
                void transport.close();
                void server.close();
            });
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        } catch (err) {
            log().error({ err }, 'MCP request failed');
            if (!res.headersSent) return next(err);
        }
    });

    // Without sessions there is no stream to resume (GET) and nothing to end (DELETE).
    mcpRouter.get('/mcp', mcpCors, (_req, res) => {
        res.status(405)
            .set('Allow', 'POST')
            .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
    });
    mcpRouter.delete('/mcp', mcpCors, (_req, res) => {
        res.status(405)
            .set('Allow', 'POST')
            .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
    });

    return mcpRouter;
};
