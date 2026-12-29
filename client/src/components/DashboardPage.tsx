import {
    BubbleChatQuestionIcon,
    DashboardSquare01Icon,
    Logout01Icon,
    PaintBrush01Icon,
    Rocket01Icon,
    Settings01Icon,
    UserShield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import { AppMark, AppName } from '@/components/AppLogo';
import { LanguageSelector } from '@/components/LanguageSelector';
import { ThemeSelector } from '@/components/ThemeSelector';
import { Button } from '@/components/ui/button';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger,
    useSidebar,
} from '@/components/ui/sidebar';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useSupportCounts } from '@/hooks/use-support-counts';

// To add a dashboard page: add an id here, an icon and a path below, a label in NAV_ITEMS, and a
// child <Route> under /dashboard in App.tsx (plus the route pattern in lib/telemetry.ts).
type NavId = 'dashboard' | 'studio' | 'getStarted' | 'support' | 'settings' | 'admin';

const NAV_ICONS: Record<NavId, typeof DashboardSquare01Icon> = {
    dashboard: DashboardSquare01Icon,
    studio: PaintBrush01Icon,
    getStarted: Rocket01Icon,
    support: BubbleChatQuestionIcon,
    settings: Settings01Icon,
    admin: UserShield01Icon,
};

const NAV_PATHS: Record<NavId, string> = {
    dashboard: '/dashboard',
    studio: '/dashboard/studio',
    getStarted: '/dashboard/get-started',
    support: '/dashboard/support',
    settings: '/dashboard/settings',
    admin: '/dashboard/admin',
};

/** `badge`: how many things wait there, shown when there are any, with what they are for screen readers. */
type NavItem = { id: NavId; label: string; badge?: { count: number; label: string } };

interface DashboardPageProps {
    actions?: React.ReactNode;
}

function DashboardNav({ items, activeNav }: { items: NavItem[]; activeNav: NavId }) {
    const navigate = useNavigate();
    const { setOpenMobile } = useSidebar();

    return (
        <SidebarMenu>
            {items.map((item) => (
                <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                        isActive={activeNav === item.id}
                        tooltip={item.label}
                        onClick={() => {
                            navigate(NAV_PATHS[item.id]);
                            setOpenMobile(false);
                        }}
                        className="data-active:bg-brand/10 data-active:font-medium data-active:text-brand-strong dark:data-active:text-brand"
                    >
                        <HugeiconsIcon icon={NAV_ICONS[item.id]} size={18} />
                        <span>{item.label}</span>
                        {item.badge && item.badge.count > 0 && (
                            <span className="sr-only">
                                {item.badge.count} {item.badge.label}
                            </span>
                        )}
                    </SidebarMenuButton>
                    {item.badge && item.badge.count > 0 && (
                        <SidebarMenuBadge
                            aria-hidden
                            className="rounded-full bg-primary text-primary-foreground peer-data-[size=default]/menu-button:top-2 peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"
                        >
                            {item.badge.count}
                        </SidebarMenuBadge>
                    )}
                </SidebarMenuItem>
            ))}
        </SidebarMenu>
    );
}

export function DashboardPage({ actions }: DashboardPageProps) {
    const { user, logout } = useAuth();
    const { t } = useLanguage();
    const { pathname } = useLocation();
    const { unread, waiting } = useSupportCounts();
    const NAV_ITEMS: NavItem[] = [
        { id: 'dashboard', label: t.dashboardPage.navDashboard },
        { id: 'studio', label: t.dashboardPage.navStudio },
        { id: 'getStarted', label: t.dashboardPage.navGetStarted },
        {
            id: 'support',
            label: t.dashboardPage.navSupport,
            badge: { count: unread, label: t.dashboardPage.unreadReplies },
        },
        { id: 'settings', label: t.dashboardPage.navSettings },
        ...(user?.role === 'admin'
            ? [
                  {
                      id: 'admin' as NavId,
                      label: t.dashboardPage.navAdmin,
                      badge: { count: waiting, label: 'tickets need a reply' },
                  },
              ]
            : []),
    ];

    const activeNav =
        (Object.keys(NAV_PATHS) as NavId[]).find((id) => NAV_PATHS[id] === pathname) ??
        (Object.keys(NAV_PATHS) as NavId[]).find((id) => id !== 'dashboard' && pathname.startsWith(NAV_PATHS[id])) ??
        'dashboard';
    const activeLabel = NAV_ITEMS.find((item) => item.id === activeNav)?.label ?? '';

    return (
        <SidebarProvider>
            <Sidebar>
                <SidebarHeader className="border-b border-sidebar-border">
                    <div className="flex h-14 items-center gap-2.5 px-2">
                        <AppMark />
                        <AppName />
                    </div>
                </SidebarHeader>
                <SidebarContent>
                    <SidebarGroup>
                        <SidebarGroupContent>
                            <DashboardNav items={NAV_ITEMS} activeNav={activeNav} />
                        </SidebarGroupContent>
                    </SidebarGroup>
                </SidebarContent>
                <SidebarFooter className="border-t border-sidebar-border">
                    <div className="flex items-center gap-3 px-2 py-1.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground">
                            {user?.name?.[0]?.toUpperCase() ?? 'U'}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-sidebar-foreground">{user?.name ?? ''}</p>
                            <p className="truncate text-xs text-muted-foreground">{user?.email ?? ''}</p>
                        </div>
                        <button
                            type="button"
                            className="shrink-0 text-muted-foreground transition-colors hover:text-sidebar-foreground"
                            aria-label={t.dashboardPage.logout}
                            onClick={logout}
                        >
                            <HugeiconsIcon icon={Logout01Icon} size={16} />
                        </button>
                    </div>
                </SidebarFooter>
            </Sidebar>

            <SidebarInset className="h-dvh overflow-hidden">
                {/* Header */}
                <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 md:px-6">
                    <div className="flex items-center gap-3">
                        <SidebarTrigger className="text-muted-foreground" />
                        <h2 className="text-base font-semibold text-foreground">{activeLabel}</h2>
                    </div>
                    <div className="flex items-center gap-2">
                        {actions}
                        {/* No room for these on a phone: there they live on the settings page. */}
                        <div className="hidden items-center gap-2 md:flex">
                            <ThemeSelector />
                            <LanguageSelector />
                            <Button variant="outline" size="sm" onClick={logout}>
                                <HugeiconsIcon icon={Logout01Icon} size={16} />
                                {t.dashboardPage.logout}
                            </Button>
                        </div>
                    </div>
                </header>

                {/* Page content */}
                <div className="flex-1 overflow-y-auto p-4 md:p-6">
                    <Outlet />
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}
