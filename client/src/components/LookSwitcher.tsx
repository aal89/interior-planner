import { useState } from 'react';

import { storageKey } from '@/lib/app';
import { cn } from '@/lib/utils';

// Experiment: two candidate looks for the app, to compare side by side. `?look=clean` in the address
// picks one and is remembered in this browser; the switcher in the corner flips between them.

const LOOKS = [
    { id: 'editorial', label: 'Editorial' },
    { id: 'clean', label: 'Clean' },
] as const;
type Look = (typeof LOOKS)[number]['id'];

const KEY = storageKey('look');
const isLook = (v: string | null): v is Look => LOOKS.some((l) => l.id === v);

const initialLook = (): Look => {
    const fromUrl = new URLSearchParams(window.location.search).get('look');
    if (isLook(fromUrl)) {
        localStorage.setItem(KEY, fromUrl);
        return fromUrl;
    }
    const stored = localStorage.getItem(KEY);
    return isLook(stored) ? stored : 'editorial';
};

const apply = (look: Look) => {
    document.documentElement.dataset.look = look;
};
apply(initialLook());

export const LookSwitcher = () => {
    const [look, setLook] = useState<Look>(() => (document.documentElement.dataset.look as Look) ?? 'editorial');
    const choose = (next: Look) => {
        setLook(next);
        localStorage.setItem(KEY, next);
        apply(next);
    };
    return (
        <div className="fixed bottom-3 left-3 z-[60] flex items-center gap-1 rounded-md border border-border bg-background/95 p-1 text-xs shadow-sm backdrop-blur print:hidden">
            <span className="px-1.5 text-muted-foreground">Look</span>
            {LOOKS.map((l) => (
                <button
                    key={l.id}
                    type="button"
                    onClick={() => choose(l.id)}
                    className={cn(
                        'cursor-pointer rounded-sm px-2 py-1 font-medium',
                        look === l.id ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted',
                    )}
                >
                    {l.label}
                </button>
            ))}
        </div>
    );
};
