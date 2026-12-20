import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckmarkCircle02Icon, AlertCircleIcon, Logout01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { LanguageSelector } from '@/components/LanguageSelector';
import { ThemeSelector } from '@/components/ThemeSelector';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { http } from '@/lib/http';

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
    return (
        <div className="rounded-xl border border-border bg-card">
            <div className="border-b border-border px-5 py-4">
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
            </div>
            <div className="space-y-4 px-5 py-5">{children}</div>
        </div>
    );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-foreground">{label}</label>
                {hint && <span className="text-xs text-muted-foreground">({hint})</span>}
            </div>
            {children}
        </div>
    );
}

type Connection = { client_id: string; name: string; connected_at: number; last_used_at: number | null };

/** The address to give an AI assistant, and the assistants already connected to this account. */
function ConnectedApps() {
    const { t, lang } = useLanguage();
    const [connections, setConnections] = useState<Connection[] | null>(null);
    const [copied, setCopied] = useState(false);
    const address = `${window.location.origin}/mcp`;
    const date = (sec: number) =>
        new Date(sec * 1000).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });

    useEffect(() => {
        http.get<Connection[]>('/api/oauth/connections').then((res) => setConnections(res.ok ? res.data : []));
    }, []);

    const disconnect = async (c: Connection) => {
        const res = await http.delete(`/api/oauth/connections/${encodeURIComponent(c.client_id)}`);
        if (res.ok) setConnections((list) => list?.filter((x) => x.client_id !== c.client_id) ?? null);
        else toast.error(t.connections.disconnectError);
    };

    return (
        <Section title={t.connections.title} description={t.connections.description}>
            <div className="flex flex-col gap-1.5">
                <p className="text-sm text-foreground">{t.connections.howTo}</p>
                <div className="flex gap-2">
                    <Input readOnly value={address} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                    <Button
                        variant="outline"
                        onClick={() => {
                            void navigator.clipboard.writeText(address);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                        }}
                    >
                        {copied ? t.connections.copied : t.connections.copy}
                    </Button>
                </div>
            </div>
            <div className="flex flex-col gap-2">
                <p className="text-sm font-medium text-foreground">{t.connections.connected}</p>
                {connections !== null && connections.length === 0 && (
                    <p className="text-sm text-muted-foreground">{t.connections.none}</p>
                )}
                {connections?.map((c) => (
                    <div
                        key={c.client_id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                    >
                        <div className="min-w-0">
                            <p className="truncate text-sm text-foreground">{c.name}</p>
                            <p className="text-xs text-muted-foreground">
                                {t.connections.since.replace('{date}', date(c.connected_at))}
                                {c.last_used_at
                                    ? ` · ${t.connections.lastUsed.replace('{date}', date(c.last_used_at))}`
                                    : ''}
                            </p>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => disconnect(c)}>
                            {t.connections.disconnect}
                        </Button>
                    </div>
                ))}
            </div>
        </Section>
    );
}

function DeleteModal({
    onConfirm,
    onCancel,
    deleting,
    keyword,
    title,
    body,
    placeholder,
    confirmAction,
    cancelLabel,
}: {
    onConfirm: () => void;
    onCancel: () => void;
    deleting: boolean;
    keyword: string;
    title: string;
    body: string;
    placeholder: string;
    confirmAction: string;
    cancelLabel: string;
}) {
    const [input, setInput] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
            onClick={(e) => {
                if (e.target === e.currentTarget) onCancel();
            }}
        >
            <div className="w-full max-w-sm rounded-xl border border-destructive/40 bg-card p-6 shadow-xl">
                <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-destructive/10">
                    <svg
                        className="size-5 text-destructive"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                    </svg>
                </div>
                <h2 className="mb-2 text-base font-semibold text-foreground">{title}</h2>
                <p className="mb-4 text-sm text-muted-foreground">
                    {body} <span className="font-mono font-semibold text-foreground">{keyword}</span> below.
                </p>
                <Input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={placeholder}
                    className="mb-4 font-mono focus-visible:ring-destructive/20 focus-visible:border-destructive"
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && input === keyword && !deleting) onConfirm();
                    }}
                />
                <div className="flex gap-2">
                    <Button
                        variant="destructive"
                        size="sm"
                        className="flex-1"
                        disabled={input !== keyword || deleting}
                        onClick={onConfirm}
                    >
                        {deleting ? '…' : confirmAction}
                    </Button>
                    <Button variant="outline" size="sm" className="flex-1" onClick={onCancel} disabled={deleting}>
                        {cancelLabel}
                    </Button>
                </div>
            </div>
        </div>
    );
}

type SettingsData = {
    name: string;
    email: string;
    email_verified: boolean;
};

export function Settings() {
    const { t } = useLanguage();
    const { user, login, logout } = useAuth();
    const { enabled: themeEnabled } = useTheme();

    const [loaded, setLoaded] = useState(false);

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [emailVerified, setEmailVerified] = useState(false);
    const [sendingVerification, setSendingVerification] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [passwordSaving, setPasswordSaving] = useState(false);

    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        http.get<SettingsData>('/api/settings').then((res) => {
            if (res.ok) {
                setName(res.data.name);
                setEmail(res.data.email);
                setEmailVerified(res.data.email_verified);
            }
            setLoaded(true);
        });
    }, []);

    async function sendVerification() {
        setSendingVerification(true);
        const result = await http.post('/api/auth/send-verification', {});
        if (result.ok) {
            toast.success(t.settings.emailVerificationSent);
        } else {
            toast.error(result.data.message ?? t.settings.emailVerificationSentError);
        }
        setSendingVerification(false);
    }

    async function saveProfile() {
        setProfileSaving(true);
        const result = await http.patch<{ ok: boolean; token?: string }>('/api/settings', { name });
        if (result.ok) {
            if (result.data.token && user) {
                login(result.data.token, { id: user.id, name, email: user.email, role: user.role });
            }
            toast.success(t.settings.saveSuccess);
        } else {
            toast.error(t.settings.saveError);
        }
        setProfileSaving(false);
    }

    async function changePassword() {
        if (newPassword !== confirmNewPassword) {
            toast.error(t.settings.changePasswordMismatch);
            return;
        }
        if (newPassword.length < 8) {
            toast.error(t.settings.changePasswordTooShort);
            return;
        }
        setPasswordSaving(true);
        const result = await http.post<{ ok: boolean }>('/api/auth/change-password', {
            currentPassword,
            newPassword,
        });
        if (result.ok) {
            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
            toast.success(t.settings.changePasswordSuccess);
        } else {
            toast.error(result.data?.message ?? t.settings.changePasswordError);
        }
        setPasswordSaving(false);
    }

    async function deleteAccount() {
        setDeleting(true);
        const result = await http.delete('/api/account');
        if (result.ok) {
            logout();
        } else {
            setDeleting(false);
            setShowDeleteModal(false);
        }
    }

    if (!loaded) {
        return (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                {t.settings.loading}
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-xl space-y-6">
            {/* Profile */}
            <Section title={t.settings.profileTitle}>
                {!emailVerified && (
                    <div className="flex flex-col gap-3 rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                        <div className="flex items-start gap-2.5">
                            <HugeiconsIcon
                                icon={AlertCircleIcon}
                                size={16}
                                className="mt-0.5 shrink-0 text-yellow-500"
                            />
                            <div>
                                <p className="text-sm font-medium text-foreground">
                                    {t.settings.emailUnverifiedBannerTitle}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {t.settings.emailUnverifiedBannerText}
                                </p>
                            </div>
                        </div>
                        <Button
                            size="sm"
                            variant="outline"
                            // Under the text on a phone, lined up with it; beside it from sm up.
                            className="ml-6.5 shrink-0 self-start sm:ml-0"
                            onClick={sendVerification}
                            disabled={sendingVerification}
                        >
                            {t.settings.emailUnverifiedBannerButton}
                        </Button>
                    </div>
                )}
                <Field label={t.settings.name}>
                    <Input type="text" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field label={t.settings.email} hint={t.settings.cannotChangeEmail}>
                    <Input type="email" value={email} disabled />
                    {emailVerified && (
                        <div className="flex items-center gap-1.5 text-xs text-emerald-500">
                            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} />
                            {t.settings.emailVerifiedLabel}
                        </div>
                    )}
                </Field>
                <div className="flex items-center gap-3 pt-1">
                    <Button size="sm" onClick={saveProfile} disabled={profileSaving}>
                        {profileSaving ? t.settings.saving : t.settings.saveChanges}
                    </Button>
                </div>
            </Section>

            {/* Preferences: the only place to find these on a phone, where the header has no room for them. */}
            <Section title={t.settings.preferencesTitle} description={t.settings.preferencesDescription}>
                {themeEnabled && (
                    <Field label={t.settings.theme}>
                        <div className="flex">
                            <ThemeSelector />
                        </div>
                    </Field>
                )}
                <Field label={t.settings.language}>
                    <div className="flex">
                        <LanguageSelector />
                    </div>
                </Field>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
                    <div>
                        <p className="text-sm font-medium text-foreground">{t.settings.logoutTitle}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{t.settings.logoutDesc}</p>
                    </div>
                    <Button variant="outline" size="sm" className="shrink-0" onClick={logout}>
                        <HugeiconsIcon icon={Logout01Icon} size={16} />
                        {t.dashboardPage.logout}
                    </Button>
                </div>
            </Section>

            <ConnectedApps />

            {/* Change password */}

            <Section title={t.settings.changePasswordTitle} description={t.settings.changePasswordDescription}>
                <Field label={t.settings.currentPassword}>
                    <Input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        autoComplete="current-password"
                    />
                </Field>
                <Field label={t.settings.newPassword}>
                    <Input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                    />
                </Field>
                <Field label={t.settings.confirmNewPassword}>
                    <Input
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        autoComplete="new-password"
                    />
                </Field>
                <div className="flex items-center gap-3 pt-1">
                    <Button
                        size="sm"
                        onClick={changePassword}
                        disabled={passwordSaving || !currentPassword || !newPassword || !confirmNewPassword}
                    >
                        {passwordSaving ? t.settings.saving : t.settings.changePasswordSave}
                    </Button>
                </div>
            </Section>

            {/* Danger zone */}
            <div className="rounded-xl border border-destructive/40 bg-card">
                <div className="border-b border-destructive/40 px-5 py-4">
                    <h3 className="text-sm font-semibold text-destructive">{t.settings.dangerZone}</h3>
                </div>
                <div className="flex items-center justify-between gap-4 px-5 py-5">
                    <div>
                        <p className="text-sm font-medium text-foreground">{t.settings.deleteAccount}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{t.settings.deleteAccountDesc}</p>
                    </div>
                    <Button
                        variant="destructive"
                        size="sm"
                        className="shrink-0"
                        onClick={() => setShowDeleteModal(true)}
                    >
                        {t.settings.deleteAccount}
                    </Button>
                </div>
            </div>

            {showDeleteModal && (
                <DeleteModal
                    onConfirm={deleteAccount}
                    onCancel={() => setShowDeleteModal(false)}
                    deleting={deleting}
                    keyword={t.settings.deleteConfirmKeyword}
                    title={t.settings.deleteConfirmTitle}
                    body={t.settings.deleteConfirmBody}
                    placeholder={t.settings.deleteConfirmPlaceholder}
                    confirmAction={deleting ? t.settings.deleteDeleting : t.settings.deleteConfirmAction}
                    cancelLabel={t.settings.deleteConfirmCancel}
                />
            )}
        </div>
    );
}
