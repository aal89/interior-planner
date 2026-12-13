import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { AppLogo } from '@/components/AppLogo';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

type GrantInfo = { client_name: string; client_uri: string | null; redirect_host: string };

/**
 * Where an MCP client (Claude, say) sends someone to connect it to their account: the OAuth
 * authorization endpoint redirects here with a pending grant. Logging in first is handled by
 * ProtectedRoute; approving or denying returns a URL on the client to go back to.
 */
export const OAuthConsent = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [params] = useSearchParams();
    const grant = params.get('grant') ?? '';
    const [info, setInfo] = useState<GrantInfo | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [leaving, setLeaving] = useState(false);

    useEffect(() => {
        if (!grant) {
            setError(t.oauth.expired);
            return;
        }
        http.get<GrantInfo>(`/api/oauth/grants/${encodeURIComponent(grant)}`).then((res) => {
            if (res.ok) setInfo(res.data);
            else setError(res.status === 404 ? t.oauth.expired : t.oauth.failed);
        });
    }, [grant, t]);

    const decide = async (allow: boolean) => {
        setLoading(true);
        const res = await http.post<{ redirect_to: string }>(
            `/api/oauth/grants/${encodeURIComponent(grant)}/${allow ? 'approve' : 'deny'}`,
            {},
        );
        if (!res.ok) {
            setLoading(false);
            setError(res.status === 404 ? t.oauth.expired : t.oauth.failed);
            return;
        }
        setLeaving(true);
        window.location.assign(res.data.redirect_to);
    };

    const app = info?.client_name ?? '';
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
            <AppLogo className="mb-8" size="lg" />
            <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 shadow-sm">
                {error ? (
                    <p className="text-sm text-foreground">{error}</p>
                ) : !info || leaving ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                        <Spinner />
                        {leaving && t.oauth.redirecting}
                    </div>
                ) : (
                    <>
                        <h1 className="mb-3 text-xl font-semibold text-foreground">
                            {t.oauth.title.replace('{app}', app)}
                        </h1>
                        <p className="mb-4 text-sm text-muted-foreground">{t.oauth.body.replaceAll('{app}', app)}</p>
                        <p className="mb-1 text-xs text-muted-foreground">
                            {t.oauth.asUser.replace('{name}', user?.email ?? '')}
                        </p>
                        <p className="mb-6 text-xs text-muted-foreground">
                            {t.oauth.redirect.replace('{host}', info.redirect_host)}
                        </p>
                        <div className="flex justify-end gap-2">
                            <Button variant="outline" disabled={loading} onClick={() => decide(false)}>
                                {t.oauth.deny}
                            </Button>
                            <Button disabled={loading} onClick={() => decide(true)}>
                                {t.oauth.allow}
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
