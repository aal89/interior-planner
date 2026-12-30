import { Cancel01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useState } from 'react';

import { FURNITURE_DRAG_TYPE } from '@/components/FloorPlanCanvas';
import { FurnitureThumbnail } from '@/components/FurnitureSymbol';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Toggle } from '@/components/ui/toggle';
import { useLanguage } from '@/context/LanguageContext';
import type { en } from '@/i18n/translations';
import {
    CATALOG,
    type CatalogItem,
    catalogItem,
    FURNITURE_CATEGORIES,
    type FurnitureCategory,
    studioCatalog,
} from '@shared/furniture';
import { cn } from '@/lib/utils';
import { FURNITURE_SEARCH_WORDS } from '@shared/furniture-names';

/** The item's name in the current language (Studio pieces have their own); unknown types show their id. */
export const furnitureName = (t: typeof en, type: string) =>
    catalogItem(type).name ?? (t.furniture.items as Record<string, string>)[type] ?? type;

/** Searchable, categorised catalogue: click an item to place it, or drag it onto the plan. */
export const FurnitureLibrary = ({
    active,
    onPick,
    onDragStart,
    onDragEnd,
    onClose,
}: {
    /** The type currently being placed, highlighted in the list. */
    active: string | null;
    onPick: (type: string) => void;
    onDragStart: (type: string) => void;
    onDragEnd: () => void;
    onClose: () => void;
}) => {
    const { t } = useLanguage();
    const [query, setQuery] = useState('');
    /** A category, or `studio` for the pieces people made in the Studio, or null for everything. */
    const [category, setCategory] = useState<FurnitureCategory | 'studio' | null>(null);

    const q = query.trim().toLowerCase();
    const studio = studioCatalog();
    const found = (c: CatalogItem) =>
        !q ||
        `${furnitureName(t, c.type)}\n${c.type}\n${FURNITURE_SEARCH_WORDS[c.type] ?? ''}`.toLowerCase().includes(q);
    // Studio pieces get their own group on top; picking a category shows them in it with the rest.
    const groups = [
        ...(category === null || category === 'studio'
            ? [{ key: 'studio', label: t.furniture.studio, items: studio.filter(found) }]
            : []),
        ...(category === 'studio' ? [] : FURNITURE_CATEGORIES)
            .filter((cat) => category === null || category === cat)
            .map((cat) => ({
                key: cat,
                label: t.furniture.categories[cat],
                items: [...(category === cat ? studio : []), ...CATALOG].filter((c) => c.category === cat && found(c)),
            })),
    ].filter((g) => g.items.length > 0);
    const filters: (FurnitureCategory | 'studio' | null)[] = [
        null,
        ...(studio.length > 0 ? ['studio' as const] : []),
        ...FURNITURE_CATEGORIES,
    ];

    const tile = (c: CatalogItem) => (
        <button
            key={c.type}
            type="button"
            draggable
            onClick={() => onPick(c.type)}
            onDragStart={(e) => {
                e.dataTransfer.setData(FURNITURE_DRAG_TYPE, c.type);
                e.dataTransfer.effectAllowed = 'copy';
                onDragStart(c.type);
            }}
            onDragEnd={onDragEnd}
            aria-pressed={active === c.type}
            className={cn(
                'flex cursor-grab flex-col items-center gap-1 rounded-xl border border-border p-2 text-center transition-colors hover:bg-muted active:cursor-grabbing',
                active === c.type && 'border-brand bg-brand/10',
            )}
        >
            <FurnitureThumbnail
                shape={c.shape}
                width={c.width}
                depth={c.depth}
                swatch={c.swatch}
                canopy={c.canopy}
                stairwell={c.stairwell}
                color={c.color}
                className="h-14 w-full"
            />
            <span className="line-clamp-2 text-xs leading-tight text-foreground">{furnitureName(t, c.type)}</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
                {c.width} × {c.depth}
            </span>
        </button>
    );

    return (
        <aside
            className="flex w-72 shrink-0 flex-col border-r border-border bg-background"
            aria-label={t.furniture.library}
            data-tour="furniture"
        >
            <div className="flex items-center justify-between px-3 pt-3">
                <h2 className="text-sm font-semibold text-foreground">{t.furniture.library}</h2>
                <Button variant="ghost" size="icon-xs" aria-label={t.editor.close} onClick={onClose}>
                    <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
            </div>
            <p className="px-3 pb-2 text-xs text-muted-foreground">{t.furniture.libraryHint}</p>
            <div className="relative px-3">
                <HugeiconsIcon
                    icon={Search01Icon}
                    className="pointer-events-none absolute top-1/2 left-5.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.furniture.search}
                    aria-label={t.furniture.search}
                    className="h-8 pl-8"
                />
            </div>
            <div className="flex flex-wrap gap-1 px-3 py-2" role="group" aria-label={t.furniture.categoriesLabel}>
                {filters.map((cat) => (
                    <Toggle
                        key={cat ?? 'all'}
                        size="sm"
                        variant="outline"
                        pressed={category === cat}
                        onPressedChange={() => setCategory(cat)}
                        className="h-7 px-2.5 text-xs aria-pressed:border-brand aria-pressed:bg-brand/15"
                    >
                        {cat === 'studio' ? t.furniture.studio : cat ? t.furniture.categories[cat] : t.furniture.all}
                    </Toggle>
                ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
                {groups.length === 0 && (
                    <p className="py-6 text-center text-sm text-muted-foreground">{t.furniture.noResults}</p>
                )}
                {groups.map((g) => (
                    <section key={g.key} className="mb-3">
                        {!category && <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{g.label}</h3>}
                        <div className="grid grid-cols-2 gap-1.5">{g.items.map(tile)}</div>
                    </section>
                ))}
            </div>
        </aside>
    );
};
