import { type EditorSettings, parseSettings } from '@/hooks/use-editor-settings';
import { parseUnderlay, type Underlay } from '@/hooks/use-underlay';
import { storageKey } from '@/lib/app';
import { type FloorPlan, parsePlan } from '@shared/floor-plan';

// The demo at /editor: a finished plan anyone can open and change without an account. The original
// is public/demo/plan.json; a visitor's changes are kept in this browser only, apart from each other
// (plan, underlay, settings) so a reset or a large image never touches more than it must.

const KEYS = {
    plan: storageKey('demo_plan'),
    underlay: storageKey('demo_underlay'),
    settings: storageKey('demo_settings'),
} as const;

export type DemoState = { plan: FloorPlan; underlay: Underlay | null; settings: EditorSettings };

const read = (key: string): unknown => {
    const raw = localStorage.getItem(key);
    if (raw === null) return undefined;
    try {
        return JSON.parse(raw);
    } catch {
        return undefined;
    }
};

const write = (key: string, value: unknown) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Over the storage quota (a large image): keep it for this visit only.
    }
};

/** The demo as first shown, before anyone changed it. */
export const loadOriginalDemo = async (): Promise<DemoState> => {
    const res = await fetch('/demo/plan.json');
    const data = (await res.json()) as { plan?: unknown; underlay?: unknown; settings?: unknown };
    return {
        plan: parsePlan(JSON.stringify(data.plan ?? null)),
        underlay: parseUnderlay(data.underlay),
        settings: parseSettings(data.settings),
    };
};

/** The demo as this visitor left it: their changes over the original. */
export const loadDemo = async (): Promise<DemoState> => {
    const original = await loadOriginalDemo();
    const plan = read(KEYS.plan);
    const underlay = read(KEYS.underlay);
    const settings = read(KEYS.settings);
    return {
        plan: plan === undefined ? original.plan : parsePlan(JSON.stringify(plan)),
        underlay: underlay === undefined ? original.underlay : parseUnderlay(underlay),
        settings: settings === undefined ? original.settings : parseSettings(settings),
    };
};

export const saveDemoPlan = (plan: FloorPlan) => write(KEYS.plan, plan);
export const saveDemoUnderlay = (underlay: Underlay | null) => write(KEYS.underlay, underlay);
export const saveDemoSettings = (settings: EditorSettings) => write(KEYS.settings, settings);

/** Whether this visitor changed the demo: then it is theirs, worth offering to keep in a project. */
export const demoChanged = () => Object.values(KEYS).some((key) => localStorage.getItem(key) !== null);

/** Back to the original demo. */
export const resetDemo = () => {
    for (const key of Object.values(KEYS)) localStorage.removeItem(key);
};
