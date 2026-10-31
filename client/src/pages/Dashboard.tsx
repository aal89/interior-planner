import { Link } from 'react-router-dom';

import { buttonVariants } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

// The authenticated home page. Replace with your product's main view.
export const Dashboard = () => {
    const { t } = useLanguage();
    const { user } = useAuth();

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div>
                <h1 className="text-xl font-semibold text-foreground">
                    {t.dashboard.welcome.replace('{name}', user?.name ?? '')}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">{t.dashboard.subtitle}</p>
            </div>

            <Empty className="border border-dashed border-border">
                <EmptyHeader>
                    <EmptyTitle>{t.dashboard.emptyTitle}</EmptyTitle>
                    <EmptyDescription>{t.dashboard.emptyBody}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                    <Link to="/dashboard/settings" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                        {t.dashboard.emptyCta}
                    </Link>
                </EmptyContent>
            </Empty>
        </div>
    );
};
