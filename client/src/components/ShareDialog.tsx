import { Copy01Icon, LinkSquare02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

/** The view-only page for a share token, on this app's own origin. */
export const shareUrl = (token: string) => `${window.location.origin}/view/${token}`;

/**
 * The plan's view-only link, to copy for a client or open on a phone. Opening the dialog turns the
 * link on when the plan has none yet; "Stop sharing" turns it off, so the link stops working.
 * `onTokenChange` hears every change, so the caller can show whether the plan is shared.
 */
export const ShareDialog = ({
    open,
    onOpenChange,
    planId,
    token,
    onTokenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    planId: string;
    token: string | null;
    onTokenChange: (token: string | null) => void;
}) => {
    const { t } = useLanguage();
    const [loading, setLoading] = useState(false);
    // The callbacks are often new on every render of the caller: read them from refs, so a caller
    // re-rendering (an autosave) does not start the request over.
    const callbacks = useRef({ onTokenChange, onOpenChange });
    callbacks.current = { onTokenChange, onOpenChange };

    useEffect(() => {
        if (!open || token) return;
        let cancelled = false;
        const failed = (message?: string) => {
            toast.error(message ?? t.share.error);
            callbacks.current.onOpenChange(false);
        };
        http.post<{ share_token: string }>(`/api/plans/${planId}/share`, {})
            .then((res) => {
                if (cancelled) return;
                if (res.ok) callbacks.current.onTokenChange(res.data.share_token);
                else failed(res.data.message);
            })
            .catch(() => !cancelled && failed());
        return () => {
            cancelled = true;
        };
    }, [open, token, planId, t]);

    const url = token ? shareUrl(token) : '';

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            toast.success(t.share.copied);
        } catch {
            // No clipboard (an insecure origin, or permission refused): the link is selected to copy by hand.
            document.querySelector<HTMLInputElement>('#share-link')?.select();
        }
    };

    const stop = async () => {
        setLoading(true);
        const res = await http.delete(`/api/plans/${planId}/share`).catch(() => null);
        setLoading(false);
        if (!res?.ok) {
            toast.error(t.share.stopError);
            return;
        }
        onTokenChange(null);
        onOpenChange(false);
        toast.success(t.share.stopped);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t.share.title}</DialogTitle>
                    <DialogDescription>{t.share.body}</DialogDescription>
                </DialogHeader>
                {token ? (
                    <div className="grid gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="share-link" className="text-sm font-medium text-foreground">
                                {t.share.link}
                            </label>
                            <div className="flex gap-2">
                                <Input
                                    id="share-link"
                                    readOnly
                                    value={url}
                                    onFocus={(e) => e.currentTarget.select()}
                                    className="min-w-0 flex-1 font-mono text-xs"
                                />
                                <Button onClick={copy} className="shrink-0">
                                    <HugeiconsIcon icon={Copy01Icon} data-icon="inline-start" />
                                    {t.share.copy}
                                </Button>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                            <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                            >
                                <HugeiconsIcon icon={LinkSquare02Icon} data-icon="inline-start" />
                                {t.share.open}
                            </a>
                            <Button variant="ghost" size="sm" disabled={loading} onClick={stop}>
                                {t.share.stop}
                            </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">{t.share.stopHint}</p>
                    </div>
                ) : (
                    <div className="flex justify-center py-6">
                        <Spinner />
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
};
