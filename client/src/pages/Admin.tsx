import { NavLink, Outlet } from 'react-router-dom';

import { useSupportCounts } from '@/hooks/use-support-counts';
import { cn } from '@/lib/utils';

// Admin-only pages (role === 'admin'). Copy here is hardcoded English by design — see DESIGN_PATTERNS.md.

// To add an admin page: a section component in components/Admin*.tsx, a tab here, a child <Route> under
// admin in App.tsx and its address in shared/routes.ts.
const TABS = [
    { path: 'support', label: 'Support' },
    { path: 'users', label: 'Users' },
    { path: 'settings', label: 'Site settings' },
    { path: 'ip-access', label: 'IP access' },
    { path: 'feedback', label: 'Feedback' },
    { path: 'database', label: 'Database' },
];

/** The tabs above every admin page; the page itself is the child route. */
export const Admin = () => {
    const { waiting } = useSupportCounts();

    return (
        <div className="space-y-6">
            <nav aria-label="Admin" className="flex flex-wrap gap-x-1 border-b border-border">
                {TABS.map((tab) => (
                    <NavLink
                        key={tab.path}
                        to={`/dashboard/admin/${tab.path}`}
                        className={({ isActive }) =>
                            cn(
                                'flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground',
                                isActive && 'border-brand font-medium text-foreground',
                            )
                        }
                    >
                        {tab.label}
                        {tab.path === 'support' && waiting > 0 && (
                            <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
                                {waiting}
                                <span className="sr-only"> tickets need a reply</span>
                            </span>
                        )}
                    </NavLink>
                ))}
            </nav>
            <Outlet />
        </div>
    );
};
