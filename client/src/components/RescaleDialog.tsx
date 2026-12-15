import { useState } from 'react';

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
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/context/LanguageContext';
import { formatLength } from '@shared/floor-plan';

/** Rescaling by more than this either way is almost certainly a typo. */
const MAX_FACTOR = 10;

/**
 * Asks the real length of a distance measured with the rescale tool, to make the plan that much
 * bigger or smaller. `measured` is the length in cm as drawn; null keeps the dialog closed.
 */
export const RescaleDialog = ({
    measured,
    onApply,
    onCancel,
}: {
    measured: number | null;
    onApply: (factor: number, thickness: boolean) => void;
    onCancel: () => void;
}) => {
    const { t } = useLanguage();
    return (
        <Dialog open={measured !== null} onOpenChange={(open) => !open && onCancel()}>
            <DialogContent className="sm:max-w-md">
                {measured !== null && (
                    <RescaleForm key={measured} measured={measured} onApply={onApply} onCancel={onCancel} t={t} />
                )}
            </DialogContent>
        </Dialog>
    );
};

const RescaleForm = ({
    measured,
    onApply,
    onCancel,
    t,
}: {
    measured: number;
    onApply: (factor: number, thickness: boolean) => void;
    onCancel: () => void;
    t: ReturnType<typeof useLanguage>['t'];
}) => {
    const [text, setText] = useState(String(Math.round(measured)));
    const [thickness, setThickness] = useState(true);
    const real = Number(text.replace(',', '.'));
    const factor = real / measured;
    const valid = Number.isFinite(factor) && factor > 1 / MAX_FACTOR && factor < MAX_FACTOR;
    const percent = Math.round((factor - 1) * 100);

    return (
        <form
            className="contents"
            onSubmit={(e) => {
                e.preventDefault();
                if (valid) onApply(factor, thickness);
            }}
        >
            <DialogHeader>
                <DialogTitle>{t.rescale.title}</DialogTitle>
                <DialogDescription>{t.rescale.body(formatLength(measured))}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3">
                <div>
                    <label htmlFor="rescale-real" className="mb-1 block text-sm font-medium">
                        {t.rescale.realLength}
                    </label>
                    <div className="relative">
                        <Input
                            id="rescale-real"
                            inputMode="decimal"
                            autoFocus
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            onFocus={(e) => e.target.select()}
                            className="pr-10"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
                            cm
                        </span>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                        {!valid
                            ? t.rescale.invalid
                            : percent === 0
                              ? t.rescale.same
                              : percent > 0
                                ? t.rescale.bigger(percent)
                                : t.rescale.smaller(-percent)}
                    </p>
                </div>
                <label className="flex items-center justify-between gap-3 text-sm">
                    {t.rescale.thickness}
                    <Switch checked={thickness} onCheckedChange={setThickness} />
                </label>
                <p className="text-xs text-muted-foreground">{t.rescale.furniture}</p>
            </div>
            <DialogFooter>
                <Button type="button" variant="outline" onClick={onCancel}>
                    {t.rescale.cancel}
                </Button>
                <Button type="submit" disabled={!valid || percent === 0}>
                    {t.rescale.apply}
                </Button>
            </DialogFooter>
        </form>
    );
};
