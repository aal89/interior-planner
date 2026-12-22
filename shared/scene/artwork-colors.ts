// What the artwork of paintings in 3D is made of: its colours, and random numbers from the painting's id.

/** Palettes that sit well in a room: a background and three colours to paint with. */
export const PALETTES: [string, string, string, string][] = [
    ['#efe6d8', '#c9734f', '#2f4a4a', '#d9a441'],
    ['#f2ede4', '#7d8c6a', '#c99a7a', '#3d3a36'],
    ['#e9e2d6', '#b4503a', '#e3b86b', '#4f6c7a'],
    ['#f4efe8', '#8aa3b0', '#d8c3a5', '#5a4a3f'],
    ['#ebe4da', '#a85d4a', '#6f8a7a', '#e8d2b0'],
    ['#e5ded3', '#3e5c58', '#c4a47c', '#b86a50'],
    ['#f1e9df', '#d08c60', '#8c6b8f', '#e6c9a8'],
];

/** Seeded random numbers from text. */
export const seeded = (text: string) => {
    let s = 2166136261;
    for (let i = 0; i < text.length; i++) s = Math.imul(s ^ text.charCodeAt(i), 16777619);
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};
