import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { useLanguage } from '@/context/LanguageContext';

export function EmailVerifiedSuccess() {
    const { t } = useLanguage();
    const ev = t.emailVerified;

    return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
            <div className="flex max-w-sm flex-col items-center gap-4 text-center">
                <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-12 text-emerald-500" />
                <h1 className="text-lg font-semibold text-foreground">{ev.successTitle}</h1>
                <p className="text-sm text-muted-foreground">{ev.successText}</p>
                <Link to="/dashboard" className="text-sm text-brand-strong dark:text-brand hover:underline">
                    {ev.successLink}
                </Link>
            </div>
        </div>
    );
}
