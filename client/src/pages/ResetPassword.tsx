import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

export function ResetPassword() {
    const { t } = useLanguage();
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token');

    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        if (password !== confirmPassword) {
            setError(t.resetPassword.errorMismatch);
            return;
        }

        setLoading(true);

        try {
            const res = await http.post('/api/auth/reset-password', { token, password });
            if (!res.ok) {
                setError(res.data.message ?? t.resetPassword.errorGeneric);
                return;
            }
            setSubmitted(true);
        } catch {
            setError(t.resetPassword.errorUnreachable);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
            <AppLogo className="mb-8" size="lg" />

            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
                {!token ? (
                    <div className="flex flex-col items-center gap-4 text-center">
                        <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10">
                            <svg
                                className="size-6 text-destructive"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <circle cx="12" cy="12" r="10" />
                                <line x1="12" y1="8" x2="12" y2="12" />
                                <line x1="12" y1="16" x2="12.01" y2="16" />
                            </svg>
                        </div>
                        <div>
                            <h1 className="text-xl font-semibold text-foreground">
                                {t.resetPassword.errorInvalidToken}
                            </h1>
                        </div>
                        <Link
                            to="/forgot-password"
                            className="text-sm font-medium text-brand-strong dark:text-brand hover:underline"
                        >
                            {t.forgotPassword.submit}
                        </Link>
                    </div>
                ) : submitted ? (
                    <div className="flex flex-col items-center gap-4 text-center">
                        <div className="flex size-12 items-center justify-center rounded-full bg-brand/10">
                            <svg
                                className="size-6 text-brand-strong dark:text-brand"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M20 6L9 17l-5-5" />
                            </svg>
                        </div>
                        <div>
                            <h1 className="text-xl font-semibold text-foreground">{t.resetPassword.successTitle}</h1>
                            <p className="mt-2 text-sm text-muted-foreground">{t.resetPassword.successBody}</p>
                        </div>
                        <Link
                            to="/login"
                            className="mt-2 text-sm font-medium text-brand-strong dark:text-brand hover:underline"
                        >
                            {t.resetPassword.successAction}
                        </Link>
                    </div>
                ) : (
                    <>
                        <h1 className="mb-1 text-xl font-semibold text-foreground">{t.resetPassword.title}</h1>
                        <p className="mb-6 text-sm text-muted-foreground">{t.resetPassword.subtitle}</p>

                        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="password" className="text-sm font-medium text-foreground">
                                    {t.resetPassword.password}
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

                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="confirm-password" className="text-sm font-medium text-foreground">
                                    {t.resetPassword.confirmPassword}
                                </label>
                                <Input
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    required
                                    minLength={8}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="••••••••"
                                />
                            </div>

                            {error && <p className="text-sm text-destructive">{error}</p>}

                            <Button type="submit" className="mt-1 w-full" disabled={loading}>
                                {loading ? t.resetPassword.submitting : t.resetPassword.submit}
                            </Button>
                        </form>

                        <p className="mt-5 text-center text-sm">
                            <Link to="/login" className="font-medium text-brand-strong dark:text-brand hover:underline">
                                {t.resetPassword.backToLogin}
                            </Link>
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}
