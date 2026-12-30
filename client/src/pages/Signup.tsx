import { PRIVACY_PATHS } from '@shared/routes';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { PRIVACY } from '@/i18n/privacy';
import { http } from '@/lib/http';
import type { AuthUser } from '@/context/AuthContext';

export function Signup() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    // Where to go once signed up: see Login.
    const next = params.get('next');
    const after = next?.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
    const auth = useAuth();
    const { t, lang, setLang } = useLanguage();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [registrationDisabled, setRegistrationDisabled] = useState(false);
    const [disabledMessage, setDisabledMessage] = useState('');

    useEffect(() => {
        http.get<{ enabled: boolean; message: string }>('/api/auth/registration-status').then((res) => {
            if (res.ok && !res.data.enabled) {
                setRegistrationDisabled(true);
                setDisabledMessage(res.data.message);
            }
        });
    }, []);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const result = await http.post<{ token: string; user: AuthUser }>('/api/auth/signup', {
                name,
                email,
                password,
                lang,
            });

            if (!result.ok) {
                setError(result.data.message ?? t.signup.errorGeneric);
                return;
            }

            if (result.data.user.lang) setLang(result.data.user.lang as Parameters<typeof setLang>[0]);
            auth.login(result.data.token, result.data.user);
            navigate(after);
        } catch {
            setError(t.signup.errorUnreachable);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4">
            <AppLogo className="mb-8" size="lg" />

            {/* Card */}
            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
                <h1 className="mb-1 text-xl font-semibold text-foreground">{t.signup.title}</h1>
                <p className="mb-6 text-sm text-muted-foreground">{t.signup.subtitle}</p>

                {registrationDisabled ? (
                    <div className="space-y-1 rounded-lg border border-border bg-muted/40 p-4">
                        <p className="text-sm font-medium text-foreground">{t.signup.closedTitle}</p>
                        <p className="text-sm text-muted-foreground">{disabledMessage || t.signup.closedBody}</p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="name" className="text-sm font-medium text-foreground">
                                {t.signup.name}
                            </label>
                            <Input
                                id="name"
                                type="text"
                                autoComplete="name"
                                required
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Jane Doe"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="email" className="text-sm font-medium text-foreground">
                                {t.signup.email}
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
                            <label htmlFor="password" className="text-sm font-medium text-foreground">
                                {t.signup.password}
                            </label>
                            <Input
                                id="password"
                                type="password"
                                autoComplete="new-password"
                                required
                                minLength={8}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••"
                            />
                        </div>

                        <p className="text-xs text-muted-foreground">
                            {t.signup.privacy} {/* In a new tab, so what is filled in here stays. */}
                            <Link
                                to={PRIVACY_PATHS[lang]}
                                target="_blank"
                                className="font-medium text-brand-strong hover:underline dark:text-brand"
                            >
                                {PRIVACY[lang].link}
                            </Link>
                        </p>

                        {error && <p className="text-sm text-destructive">{error}</p>}

                        <Button type="submit" className="mt-1 w-full" disabled={loading}>
                            {loading ? t.signup.submitting : t.signup.submit}
                        </Button>
                    </form>
                )}

                <p className="mt-5 text-center text-sm text-muted-foreground">
                    {t.signup.haveAccount}{' '}
                    <Link to="/login" className="font-medium text-brand-strong dark:text-brand hover:underline">
                        {t.signup.loginLink}
                    </Link>
                </p>
            </div>

            <div className="mt-6">
                <LanguageSelector />
            </div>
        </div>
    );
}
