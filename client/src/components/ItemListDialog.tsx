import { Download04Icon, PrinterIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { furnitureName } from '@/components/FurnitureLibrary';
import { PrintArea, printPage } from '@/components/PrintArea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLanguage } from '@/context/LanguageContext';
import type { FloorPlan } from '@shared/floor-plan';
import { type ItemRow, itemList, itemListCsv } from '@/lib/item-list';
import { cn } from '@/lib/utils';

/** The list as a table: on screen rows can be clicked; on paper it is plain. */
export const ItemTable = ({
    rows,
    onPick,
    paper = false,
}: {
    rows: ItemRow[];
    onPick?: (row: ItemRow) => void;
    /** Printed: black on white, small type, no hover. */
    paper?: boolean;
}) => {
    const { t } = useLanguage();
    const h = t.list.headers;
    const cell = paper
        ? 'border-b border-neutral-300 px-2 py-1 align-top'
        : 'border-b border-border px-2 py-2 align-top';
    const head = cn(cell, 'text-left font-medium', paper ? 'text-neutral-600' : 'text-muted-foreground');
    return (
        <table className={cn('w-full border-collapse', paper ? 'text-[10pt]' : 'text-sm')}>
            <thead>
                <tr>
                    <th className={cn(head, 'w-10 text-right')}>{h.qty}</th>
                    <th className={head}>{h.item}</th>
                    <th className={head}>{h.brand}</th>
                    <th className={head}>{h.model}</th>
                    <th className={head}>{h.colour}</th>
                    <th className={cn(head, 'whitespace-nowrap')}>{h.size}</th>
                    <th className={head}>{h.notes}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((r) => (
                    <tr
                        key={r.key}
                        onClick={onPick && (() => onPick(r))}
                        className={cn(onPick && 'cursor-pointer hover:bg-muted/60')}
                    >
                        <td className={cn(cell, 'text-right tabular-nums')}>{r.qty}</td>
                        <td className={cn(cell, 'font-medium')}>{r.name}</td>
                        <td className={cell}>{r.brand}</td>
                        <td className={cell}>{r.model}</td>
                        <td className={cell}>{r.colour}</td>
                        <td className={cn(cell, 'whitespace-nowrap tabular-nums')}>{r.size} cm</td>
                        <td className={cn(cell, 'whitespace-pre-line')}>{r.notes}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
};

/** Every piece of furniture on the plan, counted, with its specification: to check, download or print. */
export const ItemListDialog = ({
    open,
    onOpenChange,
    plan,
    title,
    onPick,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    plan: FloorPlan;
    /** Heading on the printed list, e.g. the project's name. */
    title: string;
    /** A row was clicked: show its first item on the plan. */
    onPick: (id: string) => void;
}) => {
    const { t } = useLanguage();
    const rows = itemList(plan, (type) => furnitureName(t, type));
    const h = t.list.headers;
    const total = rows.reduce((n, r) => n + r.qty, 0);

    const download = () => {
        const csv = itemListCsv(rows, [h.qty, h.item, h.brand, h.model, h.colour, `${h.size} (cm)`, h.notes]);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = t.list.fileName;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[min(90dvh,48rem)] flex-col sm:max-w-4xl">
                <DialogHeader>
                    <DialogTitle>{t.list.title}</DialogTitle>
                    <DialogDescription>
                        {rows.length > 0 ? t.list.description.replace('{count}', String(total)) : t.list.empty}
                    </DialogDescription>
                </DialogHeader>
                {rows.length > 0 && (
                    <>
                        <div className="min-h-0 flex-1 overflow-y-auto">
                            <ItemTable
                                rows={rows}
                                onPick={(row) => {
                                    onPick(row.ids[0]);
                                    onOpenChange(false);
                                }}
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button variant="outline" size="sm" onClick={download}>
                                <HugeiconsIcon icon={Download04Icon} data-icon="inline-start" />
                                {t.list.download}
                            </Button>
                            <Button size="sm" onClick={() => printPage('A4 portrait', '15mm')}>
                                <HugeiconsIcon icon={PrinterIcon} data-icon="inline-start" />
                                {t.list.print}
                            </Button>
                        </div>
                        {open && (
                            <PrintArea width="180mm">
                                <h1 className="mb-1 text-[16pt] font-semibold">{title || t.list.title}</h1>
                                <p className="mb-4 text-[10pt] text-neutral-600">
                                    {t.list.printedCount.replace('{count}', String(total))}
                                </p>
                                <ItemTable rows={rows} paper />
                            </PrintArea>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};
