import { useEffect, useState } from 'react';

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';

/**
 * Asks for a name, for creating or renaming a project or plan. `onSubmit` returns an error message to
 * show under the field, or null when it worked and the dialog may close.
 */
export const NameDialog = ({
    open,
    onOpenChange,
    title,
    description,
    initial = '',
    placeholder,
    submitLabel,
    onSubmit,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    initial?: string;
    placeholder?: string;
    submitLabel: string;
    onSubmit: (name: string) => Promise<string | null>;
}) => {
    const { t } = useLanguage();
    const [name, setName] = useState(initial);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    // Start from the current name each time it opens, not from what was typed last time.
    useEffect(() => {
        if (open) {
            setName(initial);
            setError(null);
        }
    }, [open, initial]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setLoading(true);
        setError(null);
        const message = await onSubmit(name.trim());
        setLoading(false);
        if (message) setError(message);
        else onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <form onSubmit={handleSubmit} className="grid gap-6">
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        {description && <DialogDescription>{description}</DialogDescription>}
                    </DialogHeader>
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor="name-dialog-input" className="text-sm font-medium text-foreground">
                            {t.projects.name}
                        </label>
                        <Input
                            id="name-dialog-input"
                            autoFocus
                            required
                            maxLength={100}
                            value={name}
                            placeholder={placeholder}
                            onChange={(e) => setName(e.target.value)}
                        />
                        {error && <p className="text-sm text-destructive">{error}</p>}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            {t.projects.cancel}
                        </Button>
                        <Button type="submit" disabled={loading || !name.trim()}>
                            {submitLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

export const ConfirmDeleteDialog = ({
    open,
    onOpenChange,
    title,
    description,
    onConfirm,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description: string;
    onConfirm: () => void;
}) => {
    const { t } = useLanguage();
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    <AlertDialogDescription>{description}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>{t.projects.cancel}</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        onClick={() => {
                            onConfirm();
                            onOpenChange(false);
                        }}
                    >
                        {t.projects.delete}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

/** A unix-seconds timestamp as a short date in the UI language. */
export const formatDate = (sec: number, lang: string) =>
    new Date(sec * 1000).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
