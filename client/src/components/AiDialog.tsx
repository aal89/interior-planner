import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { PromptList } from '@/components/CopyParts';
import { buttonVariants } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';

/**
 * What the editor's AI button opens: that an AI assistant can work on the plan, what to ask it, and the way to
 * Settings, where it is connected. Assistants cannot reach the demo, so there it leads to an account or a project.
 */
export const AiDialog = ({
    open,
    onOpenChange,
    demo,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    demo: boolean;
}) => {
    const { t } = useLanguage();
    const { state } = useAuth();
    const loggedIn = state === 'loggedin';
    /** The names of the connected assistants. */
    const [connected, setConnected] = useState<string[]>([]);

    // Asked each time it opens: they may have connected one since, in another tab.
    useEffect(() => {
        if (!open || !loggedIn) return;
        http.get<{ name: string }[]>('/api/oauth/connections')
            .then((res) => res.ok && setConnected([...new Set(res.data.map((c) => c.name))]))
            .catch(() => undefined);
    }, [open, loggedIn]);

    const ready = connected.length > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t.ai.title}</DialogTitle>
                    <DialogDescription>{t.ai.body}</DialogDescription>
                </DialogHeader>

                {ready ? (
                    <p className="flex items-center gap-2 rounded-xl border border-brand/50 bg-brand/8 px-3 py-2.5 text-foreground">
                        <HugeiconsIcon
                            icon={CheckmarkCircle02Icon}
                            size={18}
                            className="shrink-0 text-brand-strong dark:text-brand"
                        />
                        {t.ai.connected.replace('{names}', connected.join(', '))}
                    </p>
                ) : (
                    <div className="space-y-2">
                        <h3 className="font-medium text-foreground">{t.ai.howTitle}</h3>
                        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
                            {(demo ? t.ai.stepsDemo : t.ai.steps).map((step) => (
                                <li key={step}>{step}</li>
                            ))}
                        </ol>
                    </div>
                )}

                <div className="space-y-2">
                    <h3 className="font-medium text-foreground">{t.ai.promptsTitle}</h3>
                    <PromptList prompts={t.ai.prompts} />
                </div>

                <DialogFooter>
                    {loggedIn && (
                        <Link to="/dashboard/get-started#ai" className={buttonVariants({ variant: 'outline' })}>
                            {t.ai.tutorial}
                        </Link>
                    )}
                    {demo ? (
                        <Link to={loggedIn ? '/dashboard' : '/signup'} className={buttonVariants()}>
                            {loggedIn ? t.demo.ctaProjects : t.demo.ctaSignup}
                        </Link>
                    ) : (
                        <Link to="/dashboard/settings#ai-assistants" className={buttonVariants()}>
                            {ready ? t.ai.manage : t.ai.openSettings}
                        </Link>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
