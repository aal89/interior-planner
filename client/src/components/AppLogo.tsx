import { Link } from 'react-router-dom';

import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

// Placeholder brand mark: a little floor plan (outer wall, an inner wall and a door swing) on a tile
// in the text colour. Swap the SVG for your own logo.
export const AppMark = ({ className }: { className?: string }) => (
    <svg className={cn('size-7 shrink-0', className)} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="fill-foreground" />
        <g className="stroke-background" strokeWidth="2.4" strokeLinecap="square">
            <path d="M8 8h16v16H8z" />
            <path d="M17 8v7" />
        </g>
        <path d="M17 24a7 7 0 0 0-7-7" className="stroke-brand" strokeWidth="1.6" strokeDasharray="2 2" />
    </svg>
);

export const AppName = ({ className }: { className?: string }) => (
    <span className={cn('text-base font-semibold tracking-tight whitespace-nowrap text-foreground', className)}>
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
