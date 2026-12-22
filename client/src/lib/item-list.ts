// The shopping list: every piece of furniture on the plan, identical ones counted together.
// Pure: no React, no DOM.

import type { FloorPlan } from '@shared/floor-plan';
import { catalogItem, FURNITURE_CATEGORIES, type FurnitureCategory, isStairwell } from '@shared/furniture';

export type ItemRow = {
    key: string;
    /** The items it counts, in plan order. */
    ids: string[];
    qty: number;
    category: FurnitureCategory;
    name: string;
    brand: string;
    model: string;
    colour: string;
    /** Width × depth in cm. */
    size: string;
    notes: string;
};

/** Rows of the list, by category in library order and then by name. */
export const itemList = (plan: FloorPlan, nameOf: (type: string) => string): ItemRow[] => {
    const rows = new Map<string, ItemRow>();
    for (const item of plan.furniture) {
        // A hole in the floor is not something to buy.
        if (isStairwell(item)) continue;
        const spec = item.spec ?? {};
        const row: Omit<ItemRow, 'key' | 'ids' | 'qty'> = {
            category: catalogItem(item.type).category,
            name: spec.name?.trim() || nameOf(item.type),
            brand: spec.brand?.trim() ?? '',
            model: spec.model?.trim() ?? '',
            colour: spec.colour?.trim() ?? '',
            size: `${Math.round(item.width)} × ${Math.round(item.depth)}`,
            notes: spec.notes?.trim() ?? '',
        };
        // Same type, same details and same size: the same thing to buy.
        const key = JSON.stringify([item.type, row]);
        const existing = rows.get(key);
        if (existing) {
            existing.qty++;
            existing.ids.push(item.id);
        } else rows.set(key, { key, ids: [item.id], qty: 1, ...row });
    }
    const order = (c: FurnitureCategory) => FURNITURE_CATEGORIES.indexOf(c);
    return [...rows.values()].sort((a, b) => order(a.category) - order(b.category) || a.name.localeCompare(b.name));
};

/** The list as CSV, with a byte-order mark so spreadsheet apps read it as UTF-8. */
export const itemListCsv = (rows: ItemRow[], headers: string[]): string => {
    const cell = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const lines = [
        headers.map(cell).join(','),
        ...rows.map((r) => [r.qty, r.name, r.brand, r.model, r.colour, r.size, r.notes].map(cell).join(',')),
    ];
    return `﻿${lines.join('\r\n')}\r\n`;
};
