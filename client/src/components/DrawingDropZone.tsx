import { ImageUpload01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/context/LanguageContext';
import { DRAWING_TYPES } from '@/lib/drawing-file';
import { cn } from '@/lib/utils';

/** Where a drawing (a picture or a PDF) is dropped or chosen; `busy` says what is going on meanwhile. */
export const DrawingDropZone = ({ onFile, busy }: { onFile: (file: File) => void; busy: string | null }) => {
    const { t } = useLanguage();
    const inputRef = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);

    return (
        <div
            className={cn(
                'flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-border p-8 text-center transition-colors',
                over && 'border-brand bg-brand/5',
            )}
            onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const file = e.dataTransfer.files[0];
                if (file) onFile(file);
            }}
        >
            {busy !== null ? (
                <>
                    <Spinner />
                    <p className="text-sm text-muted-foreground">{busy}</p>
                </>
            ) : (
                <>
                    <HugeiconsIcon icon={ImageUpload01Icon} size={32} className="text-muted-foreground" />
                    <p className="text-sm text-foreground">
                        {t.importer.drop}{' '}
                        <button
                            type="button"
                            className="font-medium text-brand-strong underline-offset-4 hover:underline dark:text-brand"
                            onClick={() => inputRef.current?.click()}
                        >
                            {t.importer.choose}
                        </button>
                    </p>
                    <p className="text-xs text-muted-foreground">{t.importer.formats}</p>
                </>
            )}
            <input
                ref={inputRef}
                type="file"
                accept={DRAWING_TYPES}
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onFile(file);
                    e.target.value = '';
                }}
            />
        </div>
    );
};

/** Which page of a PDF to use; nothing for a drawing of one page. */
export const PagePicker = ({
    page,
    pages,
    disabled,
    onChange,
}: {
    page: number;
    pages: number;
    disabled?: boolean;
    onChange: (page: number) => void;
}) => {
    const { t } = useLanguage();
    if (pages <= 1) return null;
    return (
        <label htmlFor="drawing-page" className="flex items-center gap-2 text-sm text-foreground">
            {t.drawing.page}
            <Input
                id="drawing-page"
                type="number"
                min={1}
                max={pages}
                value={page}
                disabled={disabled}
                onChange={(e) => {
                    const next = Math.round(Number(e.target.value));
                    if (next >= 1 && next <= pages && next !== page) onChange(next);
                }}
                className="h-8 w-20 tabular-nums"
            />
            <span className="text-muted-foreground tabular-nums">/ {pages}</span>
        </label>
    );
};
