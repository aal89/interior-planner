import { Add01Icon, Folder01Icon, MoreVerticalIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { ConfirmDeleteDialog, formatDate, NameDialog } from '@/components/ProjectDialogs';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/LanguageContext';
import { http } from '@/lib/http';
import type { Project, ProjectSummary } from '@/lib/projects';

/** The logged-in home: the user's projects, each a folder of floor plans. */
export const Projects = () => {
    const { t, lang } = useLanguage();
    const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
    const [creating, setCreating] = useState(false);
    const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
    const [deleting, setDeleting] = useState<ProjectSummary | null>(null);

    useEffect(() => {
        http.get<ProjectSummary[]>('/api/projects').then((res) => {
            if (res.ok) setProjects(res.data);
            else {
                setProjects([]);
                toast.error(res.data.message ?? t.projects.loadError);
            }
        });
    }, [t]);

    const create = async (name: string) => {
        const res = await http.post<Project>('/api/projects', { name });
        if (!res.ok) return res.data.message ?? t.projects.saveError;
        setProjects((list) => [{ ...res.data, plan_count: 0 }, ...(list ?? [])]);
        return null;
    };

    const rename = async (name: string) => {
        if (!renaming) return null;
        const res = await http.patch<Project>(`/api/projects/${renaming.id}`, { name });
        if (!res.ok) return res.data.message ?? t.projects.saveError;
        setProjects((list) => list?.map((p) => (p.id === res.data.id ? { ...p, ...res.data } : p)) ?? null);
        return null;
    };

    const remove = async (project: ProjectSummary) => {
        const res = await http.delete(`/api/projects/${project.id}`);
        if (res.ok) setProjects((list) => list?.filter((p) => p.id !== project.id) ?? null);
        else toast.error(t.projects.deleteError);
    };

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold text-foreground">{t.projects.title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t.projects.subtitle}</p>
                </div>
                {projects !== null && projects.length > 0 && (
                    <Button onClick={() => setCreating(true)}>
                        <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
                        {t.projects.new}
                    </Button>
                )}
            </div>

            {projects === null ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-28 rounded-2xl" />
                    ))}
                </div>
            ) : projects.length === 0 ? (
                <Empty className="border border-dashed border-border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <HugeiconsIcon icon={Folder01Icon} />
                        </EmptyMedia>
                        <EmptyTitle>{t.projects.emptyTitle}</EmptyTitle>
                        <EmptyDescription>{t.projects.emptyBody}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        <Button onClick={() => setCreating(true)}>
                            <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" />
                            {t.projects.new}
                        </Button>
                    </EmptyContent>
                </Empty>
            ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {projects.map((project) => (
                        <li
                            key={project.id}
                            className="group relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-[#2dd4bf]/60"
                        >
                            <div className="flex items-start gap-3">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#2dd4bf]/12 text-[#0d9488] dark:text-[#2dd4bf]">
                                    <HugeiconsIcon icon={Folder01Icon} size={18} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    {/* The link covers the card; the menu button sits above it. */}
                                    <Link
                                        to={`/dashboard/projects/${project.id}`}
                                        className="block truncate font-medium text-foreground after:absolute after:inset-0 after:rounded-2xl"
                                    >
                                        {project.name}
                                    </Link>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {project.plan_count === 1
                                            ? t.projects.planCountOne
                                            : t.projects.planCount.replace('{n}', String(project.plan_count))}
                                    </p>
                                </div>
                                <DropdownMenu>
                                    <DropdownMenuTrigger
                                        render={
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                className="relative z-10 -mt-1 -mr-1"
                                                aria-label={t.projects.actions}
                                            />
                                        }
                                    >
                                        <HugeiconsIcon icon={MoreVerticalIcon} />
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-44">
                                        <DropdownMenuItem onClick={() => setRenaming(project)}>
                                            {t.projects.rename}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(project)}>
                                            {t.projects.delete}
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {t.projects.changed.replace('{date}', formatDate(project.updated_at, lang))}
                            </p>
                        </li>
                    ))}
                </ul>
            )}

            <NameDialog
                open={creating}
                onOpenChange={setCreating}
                title={t.projects.newTitle}
                description={t.projects.newBody}
                placeholder={t.projects.namePlaceholder}
                submitLabel={t.projects.create}
                onSubmit={create}
            />
            <NameDialog
                open={renaming !== null}
                onOpenChange={(open) => !open && setRenaming(null)}
                title={t.projects.renameTitle}
                initial={renaming?.name}
                submitLabel={t.projects.save}
                onSubmit={rename}
            />
            <ConfirmDeleteDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t.projects.deleteTitle}
                description={t.projects.deleteBody.replace('{name}', deleting?.name ?? '')}
                onConfirm={() => deleting && remove(deleting)}
            />
        </div>
    );
};
