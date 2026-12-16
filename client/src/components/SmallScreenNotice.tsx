import { ComputerIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Link } from 'react-router-dom';

import { buttonVariants } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';

/** Shown in place of the floor plan editor on a phone, where there is no room to draw. */
export const SmallScreenNotice = ({ to, label }: { to: string; label: string }) => {
    const { t } = useLanguage();
    return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-brand/10 text-brand-strong dark:text-brand">
                <HugeiconsIcon icon={ComputerIcon} size={24} />
            </div>
            <div className="max-w-sm space-y-1.5">
                <h2 className="text-base font-semibold text-foreground">{t.smallScreen.title}</h2>
                <p className="text-sm text-muted-foreground">{t.smallScreen.body}</p>
            </div>
            <Link to={to} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                {label}
            </Link>
        </div>
    );
};
