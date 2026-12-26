import { Link } from 'react-router-dom';

import { useLanguage } from '@/context/LanguageContext';
import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

// The brand mark, the same drawing as client/public/favicon.svg: a little floor plan (walls, an inner
// wall and a door swing) on a tile in the primary-button blue. It follows the theme like the buttons
// do; the favicon can't, so it keeps the light theme's blue (#2446d8). Change the two together.
export const AppMark = ({ className }: { className?: string }) => (
    <svg className={cn('size-7 shrink-0', className)} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-primary" />
        <g stroke="#fff" strokeWidth="2.6" strokeLinecap="square">
            <path d="M17 24H24V8H8V24H9" />
            <path d="M17 8V14" />
        </g>
        <path d="M9.5 24V17" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M9.5 17A7 7 0 0 1 16.5 24" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeOpacity="0.6" />
    </svg>
);

export const AppName = ({ className }: { className?: string }) => (
    <span className={cn('text-base font-semibold tracking-tight whitespace-nowrap text-foreground', className)}>
        {APP_NAME}
    </span>
);

/** Mark + name, linking home. `size="lg"` is the variant used above the auth cards. */
export const AppLogo = ({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) => {
    const { homePath } = useLanguage();
    return (
        <Link to={homePath} className={cn('flex items-center gap-2.5', className)}>
            <AppMark className={size === 'lg' ? 'size-8' : undefined} />
            <AppName className={size === 'lg' ? 'text-lg' : undefined} />
        </Link>
    );
};
