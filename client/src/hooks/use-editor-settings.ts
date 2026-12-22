import { useEffect, useRef, useState } from 'react';

import { DEFAULT_MARKER, type MarkerStyle, parseMarker } from '@/hooks/use-marker-style';
import { DEFAULT_SHADOW, parseShadow, type ShadowStyle } from '@/hooks/use-shadow-style';
import { DEFAULT_SHEET, parseSheet, type SheetSettings } from '@/hooks/use-sheet-settings';
import { DEFAULT_SKETCH, parseSketch, type SketchStyle } from '@/hooks/use-sketch-style';
import { DEFAULT_SUN, parseSun, type SunStyle } from '@/hooks/use-sun-style';
import { parseRotation } from '@/hooks/use-view-rotation';
import { DEFAULT_OVERHEAD, type OverheadMode, parseOverhead } from '@shared/drawing-styles';

/**
 * How a plan is shown and presented: the drawing styles, furniture detail, view rotation and the
 * presentation sheet. Not part of the plan's undo history, but saved with it (on the server for a
 * plan in a project, in this browser for the demo), so a plan looks the same wherever it is opened.
 */
export type EditorSettings = {
    sheet: SheetSettings;
    sketch: SketchStyle;
    shadow: ShadowStyle;
    sun: SunStyle;
    marker: MarkerStyle;
    detail: boolean;
    /** How furniture above head height (a canopy's roof) is drawn on the plan. */
    overhead: OverheadMode;
    rotation: number;
    /** The 3D view stands the house in a garden (lawn, paths, trees). */
    garden: boolean;
};

export const DEFAULT_SETTINGS: EditorSettings = {
    sheet: DEFAULT_SHEET,
    sketch: DEFAULT_SKETCH,
    shadow: DEFAULT_SHADOW,
    sun: DEFAULT_SUN,
    marker: DEFAULT_MARKER,
    detail: true,
    overhead: DEFAULT_OVERHEAD,
    rotation: 0,
    garden: true,
};

/** Settings as stored, each part read defensively: anything missing or odd falls back to its default. */
export const parseSettings = (raw: unknown): EditorSettings => {
    const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof EditorSettings, unknown>>;
    return {
        sheet: parseSheet(data.sheet),
        sketch: parseSketch(data.sketch),
        shadow: parseShadow(data.shadow),
        sun: parseSun(data.sun),
        marker: parseMarker(data.marker),
        detail: data.detail !== false,
        overhead: parseOverhead(data.overhead),
        rotation: parseRotation(data.rotation),
        garden: data.garden !== false,
    };
};

/** One part of the settings, with a setter taking an update function: what each style hook works on. */
export type Slot<T> = readonly [T, (update: (value: T) => T) => void];

export type SettingsSource = {
    initial: EditorSettings;
    onChange: (settings: EditorSettings) => void;
    /** Hands over settings changed elsewhere (an AI assistant, another tab); returns the unsubscribe. */
    subscribe?: (receive: (settings: EditorSettings) => void) => () => void;
};

/** The editor's settings, handing every change after the first render to `source.onChange`. */
export const useEditorSettings = (source: SettingsSource) => {
    const [settings, setSettings] = useState(source.initial);

    const onChange = useRef(source.onChange);
    useEffect(() => {
        onChange.current = source.onChange;
    });
    const loaded = useRef(settings);
    useEffect(() => {
        if (settings !== loaded.current) onChange.current(settings);
    }, [settings]);
    // Settings from elsewhere are already saved: shown, not sent back.
    useEffect(
        () =>
            source.subscribe?.((remote) => {
                loaded.current = remote;
                setSettings(remote);
            }),
        [source.subscribe],
    );

    const slot = <K extends keyof EditorSettings>(key: K): Slot<EditorSettings[K]> => [
        settings[key],
        (update) => setSettings((s) => ({ ...s, [key]: update(s[key]) })),
    ];
    return slot;
};
