import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AppLogo } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';
import type { AuthUser } from '@/context/AuthContext';

export function Login() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    // Where to go after logging in: a page that sent us here (connecting an app, say), else the dashboard.
    // Only paths on this site, so a crafted link cannot send someone elsewhere.
    const next = params.get('next');
    const after = next?.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
    const auth = useAuth();
    const { t, setLang } = useLanguage();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const result = await http.post<{ token: string; user: AuthUser; banned?: boolean }>('/api/auth/login', {
                email,
                password,
            });

            if (!result.ok) {
                const errData = result.data as { message?: string; banned?: boolean };
                if (errData.banned) {
                    toast.error(errData.message ?? t.login.errorGeneric, { duration: 8000 });
                } else {
                    setError(errData.message ?? t.login.errorGeneric);
                }
                return;
            }

            if (result.data.user.lang) setLang(result.data.user.lang as Parameters<typeof setLang>[0]);
            auth.login(result.data.token, result.data.user);
            navigate(after);
        } catch {
            setError(t.login.errorUnreachable);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4">
            <AppLogo className="mb-8" size="lg" />

            {/* Card */}
            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
                <h1 className="mb-1 text-xl font-semibold text-foreground">{t.login.title}</h1>
                <p className="mb-6 text-sm text-muted-foreground">{t.login.subtitle}</p>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="email" className="text-sm font-medium text-foreground">
                            {t.login.email}
                        </label>
                        <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                        />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                            <label htmlFor="password" className="text-sm font-medium text-foreground">
                                {t.login.password}
                            </label>
                            <Link
                                to="/forgot-password"
                                className="text-xs text-brand-strong dark:text-brand hover:underline"
                            >
                                {t.login.forgotPassword}
                            </Link>
                        </div>
                        <Input
                            id="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                        />
                    </div>

                    {error && <p className="text-sm text-destructive">{error}</p>}

                    <Button type="submit" className="mt-1 w-full" disabled={loading}>
                        {loading ? t.login.submitting : t.login.submit}
                    </Button>
                </form>

                <p className="mt-5 text-center text-sm text-muted-foreground">
                    {t.login.noAccount}{' '}
                    <Link
                        to={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'}
                        className="font-medium text-brand-strong dark:text-brand hover:underline"
                    >
                        {t.login.signupLink}
                    </Link>
                </p>
            </div>

            <div className="mt-6">
                <LanguageSelector />
            </div>
        </div>
    );
}
