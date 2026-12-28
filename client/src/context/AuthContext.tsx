import { createContext, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { clearCorrelationId, setBannedHandler } from '@/lib/http';

export type AuthUser = { id: string; name: string; email: string; role: string; lang?: string };

type AuthCtx = {
    token: string | null;
    user: AuthUser | null;
    state: 'loggedin' | 'loggedout' | 'unknown';
    login: (token: string, user: AuthUser) => void;
    logout: () => void;
};

const AuthContext = createContext<AuthCtx | null>(null);

function parseJwtPayload(
    token: string,
): { exp?: number; sub?: string; email?: string; name?: string; role?: string } | null {
    try {
        return JSON.parse(atob(token.split('.')[1]));
    } catch {
        return null;
    }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const navigate = useNavigate();
    const [state, setState] = useState<'loggedin' | 'loggedout' | 'unknown'>('unknown');
    const [token, setToken] = useState<string | null>(null);
    const [user, setUser] = useState<AuthUser | null>(null);

    useEffect(() => {
        const stored = localStorage.getItem('token');
        if (!stored) {
            setState('loggedout');
            return;
        }

        const payload = parseJwtPayload(stored);
        if (!payload || !payload.exp || payload.exp * 1000 < Date.now()) {
            localStorage.removeItem('token');
            setState('loggedout');
            return;
        }

        setToken(stored);
        setState('loggedin');
        setUser({ id: payload.sub!, name: payload.name!, email: payload.email!, role: payload.role ?? 'user' });
    }, []);

    function login(newToken: string, newUser: AuthUser) {
        localStorage.setItem('token', newToken);
        setState('loggedin');
        setToken(newToken);
        setUser(newUser);
    }

    function logout() {
        localStorage.removeItem('token');
        clearCorrelationId();
        setState('loggedout');
        setToken(null);
        setUser(null);
        navigate('/login');
    }

    // Banned while logged in: out at once, with the reason staying up until they close it.
    useEffect(() => {
        setBannedHandler((reason) => {
            logout();
            if (reason) toast.error(reason, { duration: Number.POSITIVE_INFINITY, closeButton: true });
        });
        return () => setBannedHandler(null);
    });

    return <AuthContext value={{ token, user, state, login, logout }}>{children}</AuthContext>;
}

export function useAuth(): AuthCtx {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
