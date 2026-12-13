import type { FloorPlan } from '@/lib/floor-plan';
import type { Underlay } from '@/hooks/use-underlay';

// The shapes /api/projects and /api/plans return. Timestamps are unix seconds.

export type Project = { id: string; name: string; created_at: number; updated_at: number };

export type ProjectSummary = Project & { plan_count: number };

export type PlanSummary = { id: string; project_id: string; name: string; created_at: number; updated_at: number };

/** `data` is passed through parsePlan before use: the server stores it without checking each element. */
export type SavedPlan = PlanSummary & { data: unknown; underlay: Underlay | null };
export type { FloorPlan };
