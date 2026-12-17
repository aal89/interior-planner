import { v4 as uuidv4 } from 'uuid';
import { nowSec } from '../../utils/time';
import { getDb } from '../sqlite';

export const FEEDBACK_KINDS = ['missing_feature', 'problem', 'idea'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** How many pieces of feedback one account may send in a day, so a looping assistant cannot flood it. */
export const MAX_FEEDBACK_PER_DAY = 25;

export type FeedbackFields = {
    kind: FeedbackKind;
    summary: string;
    details: string;
    user_request: string;
    plan_id: string | null;
};

export type Feedback = FeedbackFields & {
    id: string;
    user_id: string | null;
    user_name: string | null;
    user_email: string | null;
    client_name: string | null;
    created_at: number;
    resolved_at: number | null;
};

export const createFeedback = (userId: string, clientName: string | null, fields: FeedbackFields): string => {
    const id = uuidv4();
    getDb()
        .prepare(
            `INSERT INTO feedback (id, user_id, client_name, kind, summary, details, user_request, plan_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
            id,
            userId,
            clientName,
            fields.kind,
            fields.summary,
            fields.details,
            fields.user_request,
            fields.plan_id,
            nowSec(),
        );
    return id;
};

export const countFeedbackSince = (userId: string, since: number): number =>
    (
        getDb()
            .prepare('SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at >= ?')
            .get(userId, since) as {
            n: number;
        }
    ).n;

/** Every piece of feedback, open ones first, newest first within each. */
export const listFeedback = (): Feedback[] =>
    getDb()
        .prepare(
            `SELECT f.*, u.name AS user_name, u.email AS user_email
             FROM feedback f LEFT JOIN users u ON u.id = f.user_id
             ORDER BY f.resolved_at IS NOT NULL, f.created_at DESC`,
        )
        .all() as Feedback[];

export const setFeedbackResolved = (id: string, resolved: boolean): boolean =>
    getDb()
        .prepare('UPDATE feedback SET resolved_at = ? WHERE id = ?')
        .run(resolved ? nowSec() : null, id).changes > 0;

export const deleteFeedback = (id: string): boolean =>
    getDb().prepare('DELETE FROM feedback WHERE id = ?').run(id).changes > 0;
