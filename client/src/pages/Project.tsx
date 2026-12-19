import {
    Add01Icon,
    ArrowDown01Icon,
    ArrowLeft01Icon,
    FloorPlanIcon,
    MoreVerticalIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { ConfirmDeleteDialog, formatDate, NameDialog } from '@/components/ProjectDialogs';
import { ShareDialog } from '@/components/ShareDialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/LanguageContext';
import { demoChanged, loadDemo } from '@/lib/demo';
import { http } from '@/lib/http';
import type { PlanSummary, Project as ProjectType } from '@/lib/projects';
import { cn } from '@/lib/utils';

/** One project: its plans, and making new ones. */
export const Project = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { t, lang } = useLanguage();
    const [project, setProject] = useState<ProjectType | null>(null);
    const [plans, setPlans] = useState<PlanSummary[] | null>(null);
    const [notFound, setNotFound] = useState(false);
    const [loading, setLoading] = useState(false);
    const [renamingProject, setRenamingProject] = useState(false);
    const [deletingProject, setDeletingProject] = useState(false);
    const [renaming, setRenaming] = useState<PlanSummary | null>(null);
    const [deleting, setDeleting] = useState<PlanSummary | null>(null);
    const [sharing, setSharing] = useState<PlanSummary | null>(null);
    // Someone who changed the demo in this browser can keep their version in a project.
    const [localPlan] = useState(demoChanged);

    useEffect(() => {
        http.get<{ project: ProjectType; plans: PlanSummary[] }>(`/api/projects/${id}`).then((res) => {
            if (res.ok) {
                setProject(res.data.project);
                setPlans(res.data.plans);
            } else if (res.status === 404 || res.status === 400) {
                setNotFound(true);
            } else {
                toast.error(res.data.message ?? t.projects.loadError);
            }
        });
    }, [id, t]);

    const createPlan = async (fromBrowser: boolean) => {
        setLoading(true);
        const demo = fromBrowser ? await loadDemo().catch(() => null) : null;
        const body = demo
            ? { name: t.plans.browserName, data: demo.plan, underlay: demo.underlay, settings: demo.settings }
            : { name: t.plans.defaultName };
        const res = await http.post<PlanSummary>(`/api/projects/${id}/plans`, body);
        setLoading(false);
        if (res.ok) navigate(`/plans/${res.data.id}`);
        else toast.error(res.data.message ?? t.plans.createError);
    };

    const renameProject = async (name: string) => {
        const res = await http.patch<ProjectType>(`/api/projects/${id}`, { name });
        if (!res.ok) return res.data.message ?? t.projects.saveError;
        setProject(res.data);
        return null;
    };

    const deleteProject = async () => {
        const res = await http.delete(`/api/projects/${id}`);
        if (res.ok) navigate('/dashboard');
        else toast.error(t.projects.deleteError);
    };

    const renamePlan = async (name: string) => {
        if (!renaming) return null;
        const res = await http.patch<{ updated_at: number }>(`/api/plans/${renaming.id}`, { name });
        if (!res.ok) return res.data.message ?? t.plans.saveError;
        setPlans(
            (list) =>
                list?.map((p) => (p.id === renaming.id ? { ...p, name, updated_at: res.data.updated_at } : p)) ?? null,
        );
        return null;
    };

    const deletePlan = async (plan: PlanSummary) => {
        const res = await http.delete(`/api/plans/${plan.id}`);
        if (res.ok) setPlans((list) => list?.filter((p) => p.id !== plan.id) ?? null);
        else toast.error(t.plans.deleteError);
    };

    /** A plan's link turned on or off: kept in the list, so the badge and the dialog agree. */
    const setShareToken = useCallback(
        (token: string | null) => {
            if (!sharing) return;
            setSharing((p) => (p ? { ...p, share_token: token } : p));
            setPlans((list) => list?.map((p) => (p.id === sharing.id ? { ...p, share_token: token } : p)) ?? null);
        },
        [sharing],
    );

    if (notFound) {
        return (
            <div className="mx-auto max-w-5xl space-y-4">
                <BackLink />
                <p className="text-sm text-muted-foreground">{t.projects.notFound}</p>
            </div>
        );
    }

    const newPlanButton = localPlan ? (
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button disabled={loading} />}>
                <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
                {t.plans.new}
                <HugeiconsIcon icon={ArrowDown01Icon} data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onClick={() => createPlan(false)}>{t.plans.newEmpty}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => createPlan(true)} className="flex-col items-start gap-0.5">
                    <span>{t.plans.fromBrowser}</span>
                    <span className="text-xs text-muted-foreground">{t.plans.fromBrowserHint}</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    ) : (
        <Button disabled={loading} onClick={() => createPlan(false)}>
            <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
            {t.plans.new}
        </Button>
    );

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <BackLink />

            <div className="flex flex-wrap items-center justify-between gap-4">
                {project ? (
                    <div className="flex min-w-0 items-center gap-1">
                        <h1 className="truncate text-xl font-semibold text-foreground">{project.name}</h1>
                        <DropdownMenu>
                            <DropdownMenuTrigger
                                render={<Button variant="ghost" size="icon-sm" aria-label={t.projects.actions} />}
                            >
                                <HugeiconsIcon icon={MoreVerticalIcon} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-44">
                                <DropdownMenuItem onClick={() => setRenamingProject(true)}>
                                    {t.projects.rename}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" onClick={() => setDeletingProject(true)}>
                                    {t.projects.delete}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                ) : (
                    <Skeleton className="h-7 w-48" />
                )}
                {plans !== null && plans.length > 0 && newPlanButton}
            </div>

            {plans === null ? (
                <div className="space-y-2">
                    {[0, 1].map((i) => (
                        <Skeleton key={i} className="h-16 rounded-2xl" />
                    ))}
                </div>
            ) : plans.length === 0 ? (
                <Empty className="border border-dashed border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={FloorPlanIcon} />
                        </EmptyMedia>
                        <EmptyTitle>{t.plans.emptyTitle}</EmptyTitle>
                        <EmptyDescription>{t.plans.emptyBody}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>{newPlanButton}</EmptyContent>
                </Empty>
            ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {plans.map((plan) => (
                        <li key={plan.id} className="relative flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-2/12 text-brand-2-strong dark:text-brand-2">
                                <HugeiconsIcon icon={FloorPlanIcon} size={18} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <Link
                                    to={`/plans/${plan.id}`}
                                    className="block truncate font-medium text-foreground after:absolute after:inset-0"
                                >
                                    {plan.name}
                                </Link>
                                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                    {plan.share_token && <Badge variant="secondary">{t.share.shared}</Badge>}
                                    {t.projects.changed.replace('{date}', formatDate(plan.updated_at, lang))}
                                </p>
                            </div>
                            <DropdownMenu>
                                <DropdownMenuTrigger
                                    render={
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            className="relative z-10"
                                            aria-label={t.plans.actions}
                                        />
                                    }
                                >
                                    <HugeiconsIcon icon={MoreVerticalIcon} />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44">
                                    <DropdownMenuItem onClick={() => setRenaming(plan)}>
                                        {t.plans.rename}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setSharing(plan)}>{t.share.menu}</DropdownMenuItem>
                                    <DropdownMenuItem variant="destructive" onClick={() => setDeleting(plan)}>
                                        {t.plans.delete}
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </li>
                    ))}
                </ul>
            )}

            <NameDialog
                open={renamingProject}
                onOpenChange={setRenamingProject}
                title={t.projects.renameTitle}
                initial={project?.name}
                submitLabel={t.projects.save}
                onSubmit={renameProject}
            />
            <ConfirmDeleteDialog
                open={deletingProject}
                onOpenChange={setDeletingProject}
                title={t.projects.deleteTitle}
                description={t.projects.deleteBody.replace('{name}', project?.name ?? '')}
                onConfirm={deleteProject}
            />
            <NameDialog
                open={renaming !== null}
                onOpenChange={(open) => !open && setRenaming(null)}
                title={t.plans.renameTitle}
                initial={renaming?.name}
                submitLabel={t.projects.save}
                onSubmit={renamePlan}
            />
            <ShareDialog
                open={sharing !== null}
                onOpenChange={(open) => !open && setSharing(null)}
                planId={sharing?.id ?? ''}
                token={sharing?.share_token ?? null}
                onTokenChange={setShareToken}
            />
            <ConfirmDeleteDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t.plans.deleteTitle}
                description={t.plans.deleteBody.replace('{name}', deleting?.name ?? '')}
                onConfirm={() => deleting && deletePlan(deleting)}
            />
        </div>
    );
};

const BackLink = () => {
    const { t } = useLanguage();
    return (
        <Link to="/dashboard" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-3')}>
            <HugeiconsIcon icon={ArrowLeft01Icon} data-icon="inline-start" />
            {t.projects.back}
        </Link>
    );
};
