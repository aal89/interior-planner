import { Link } from 'react-router-dom';

import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

// Placeholder brand mark. Swap the SVG for your own logo; the gradient uses the two brand accents.
export const AppMark = ({ className }: { className?: string }) => (
    <svg className={cn('size-7 shrink-0', className)} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="26" height="26" rx="7" stroke="url(#appMarkGrad)" strokeWidth="2.5" />
        <circle cx="16" cy="16" r="4.5" fill="url(#appMarkGrad)" />
        <defs>
            <linearGradient id="appMarkGrad" x1="3" y1="3" x2="29" y2="29">
                <stop stopColor="#2dd4bf" />
                <stop offset="1" stopColor="#38bdf8" />
            </linearGradient>
        </defs>
    </svg>
);

export const AppName = ({ className }: { className?: string }) => (
    <span
        className={cn(
            'bg-gradient-to-r from-[#2dd4bf] to-[#38bdf8] bg-clip-text text-base font-semibold text-transparent',
            className,
        )}
    >
        {APP_NAME}
    </span>
);

/** Mark + name, linking home. `size="lg"` is the variant used above the auth cards. */
export const AppLogo = ({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) => (
    <Link to="/" className={cn('flex items-center gap-2.5', className)}>
        <AppMark className={size === 'lg' ? 'size-8' : undefined} />
        <AppName className={size === 'lg' ? 'text-lg' : undefined} />
    </Link>
);
