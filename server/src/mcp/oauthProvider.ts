import type { Response } from 'express';
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { InvalidGrantError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type { AuthorizationParams, OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type {
    OAuthClientInformationFull,
    OAuthTokenRevocationRequest,
    OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import config from '../config';
import {
    createGrant,
    getOAuthClient,
    grantForCode,
    issueTokens,
    refreshTokens,
    revokeToken,
    saveOAuthClient,
    type StoredClient,
    verifyAccess,
} from '../db/data/oauth';

/** The one scope there is: everything the MCP tools do with the user's projects, plans and furniture. */
export const MCP_SCOPE = 'plans';

const clientsStore: OAuthRegisteredClientsStore = {
    getClient: (clientId) => getOAuthClient(clientId) as OAuthClientInformationFull | undefined,
    registerClient: (client) => {
        // The SDK has already given it a client_id (and a secret, unless it is a public client).
        saveOAuthClient(client as unknown as StoredClient);
        return client as OAuthClientInformationFull;
    },
};

/**
 * The app as an OAuth 2.1 authorization server for MCP clients. The SDK's mcpAuthRouter serves the
 * endpoints, checks PKCE and registers clients; this decides who is let in. Authorizing sends the
 * person to the app's own consent page (client/src/pages/OAuthConsent.tsx), where they log in if
 * needed and approve the connection; /api/oauth then redirects back to the client with a code.
 */
export const oauthProvider: OAuthServerProvider = {
    get clientsStore() {
        return clientsStore;
    },

    authorize: async (client: OAuthClientInformationFull, params: AuthorizationParams, res: Response) => {
        const grant = createGrant({
            client_id: client.client_id,
            redirect_uri: params.redirectUri,
            code_challenge: params.codeChallenge,
            state: params.state ?? null,
            scopes: (params.scopes?.length ? params.scopes : [MCP_SCOPE]).join(' '),
            resource: params.resource?.href ?? null,
        });
        res.redirect(`${config.get('mcp.issuerUrl')}/oauth/consent?grant=${grant.id}`);
    },

    challengeForAuthorizationCode: async (client, code) => {
        const grant = grantForCode(client.client_id, code);
        if (!grant) throw new InvalidGrantError('Invalid or expired authorization code');
        return grant.code_challenge;
    },

    exchangeAuthorizationCode: async (client, code, _verifier, redirectUri): Promise<OAuthTokens> => {
        const grant = grantForCode(client.client_id, code);
        if (!grant) throw new InvalidGrantError('Invalid or expired authorization code');
        if (redirectUri !== undefined && redirectUri !== grant.redirect_uri) {
            throw new InvalidGrantError('redirect_uri does not match the one the code was issued for');
        }
        return issueTokens(grant);
    },

    exchangeRefreshToken: async (client, refreshToken): Promise<OAuthTokens> => {
        const tokens = refreshTokens(client.client_id, refreshToken);
        if (!tokens) throw new InvalidGrantError('Invalid or expired refresh token');
        return tokens;
    },

    verifyAccessToken: async (token: string): Promise<AuthInfo> => {
        const access = verifyAccess(token);
        if (!access) throw new InvalidTokenError('Invalid or expired access token');
        return {
            token,
            clientId: access.clientId,
            scopes: access.scopes,
            expiresAt: access.expiresAt,
            ...(access.resource ? { resource: new URL(access.resource) } : {}),
            extra: { userId: access.userId },
        };
    },

    revokeToken: async (client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest) => {
        revokeToken(client.client_id, request.token);
    },
};
