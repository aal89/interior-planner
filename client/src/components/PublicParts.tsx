import { Link } from 'react-router-dom';

import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

// Pieces the public pages share: the landing page and the content pages.

/** The two calls to action: an account (or, logged in, the projects) and the demo. */
export const Ctas = ({ className }: { className?: string }) => {
    const { t } = useLanguage();
    const { state } = useAuth();
    return (
        <div className={cn('flex flex-wrap items-center gap-3', className)}>
            {state === 'loggedin' ? (
                <Link to="/dashboard" className={buttonVariants({ size: 'lg' })}>
                    {t.landing.ctaProjects}
                </Link>
            ) : (
                <Link to="/signup" className={buttonVariants({ size: 'lg' })}>
                    {t.landing.ctaSignup}
                </Link>
            )}
            <Link to="/editor" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                {t.landing.ctaDemo}
            </Link>
        </div>
    );
};

/** A picture of the product, in a plain frame. */
export const Shot = ({ className, children }: { className?: string; children: React.ReactNode }) => (
    <div className={cn('overflow-hidden rounded-lg border border-border bg-card shadow-sm', className)}>{children}</div>
);
