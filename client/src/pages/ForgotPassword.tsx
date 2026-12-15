import { useState } from 'react';
import { Link } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

export function ForgotPassword() {
    const { t } = useLanguage();
    const [email, setEmail] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const res = await http.post('/api/auth/forgot-password', { email });
            if (!res.ok) {
                setError(res.data.message ?? t.forgotPassword.errorGeneric);
                return;
            }
            setSubmitted(true);
        } catch {
            setError(t.forgotPassword.errorUnreachable);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
            <AppLogo className="mb-8" size="lg" />

            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
                {submitted ? (
                    <div className="flex flex-col items-center gap-4 text-center">
                        {/* Check icon */}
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
                            <h1 className="text-xl font-semibold text-foreground">{t.forgotPassword.successTitle}</h1>
                            <p className="mt-2 text-sm text-muted-foreground">{t.forgotPassword.successBody}</p>
                        </div>
                        <Link
                            to="/login"
                            className="mt-2 text-sm font-medium text-brand-strong dark:text-brand hover:underline"
                        >
                            {t.forgotPassword.successAction}
                        </Link>
                    </div>
                ) : (
                    <>
                        <h1 className="mb-1 text-xl font-semibold text-foreground">{t.forgotPassword.title}</h1>
                        <p className="mb-6 text-sm text-muted-foreground">{t.forgotPassword.subtitle}</p>

                        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1.5">
                                <label htmlFor="email" className="text-sm font-medium text-foreground">
                                    {t.forgotPassword.email}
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

                            {error && <p className="text-sm text-destructive">{error}</p>}

                            <Button type="submit" className="mt-1 w-full" disabled={loading}>
                                {loading ? t.forgotPassword.submitting : t.forgotPassword.submit}
                            </Button>
                        </form>

                        <p className="mt-5 text-center text-sm">
                            <Link to="/login" className="font-medium text-brand-strong dark:text-brand hover:underline">
                                {t.forgotPassword.backToLogin}
                            </Link>
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}
