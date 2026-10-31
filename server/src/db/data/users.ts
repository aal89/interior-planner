import { getDb } from '../sqlite';

export type User = {
    id: string;
    name: string;
    email: string;
    password_hash: string;
    role: string;
    banned: number;
    ban_reason: string | null;
    email_verified: number;
    email_verification_token: string | null;
    password_reset_token: string | null;
    password_reset_token_expires_at: number | null;
    created_at: number;
};

export type UserSummary = Omit<User, 'password_hash'>;

const USER_COLUMNS =
    'id, name, email, password_hash, role, banned, ban_reason, email_verified, email_verification_token, password_reset_token, password_reset_token_expires_at, created_at';

export const findUserById = (id: string): User | null => {
    return getDb().prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as User | null;
};

export const findUserByEmail = (email: string): User | null => {
    return getDb().prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).get(email) as User | null;
};

export const findUserByVerificationToken = (token: string): User | null => {
    return getDb()
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email_verification_token = ?`)
        .get(token) as User | null;
};

export const findUserByPasswordResetToken = (token: string): User | null => {
    return getDb()
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE password_reset_token = ?`)
        .get(token) as User | null;
};

export const setPasswordResetToken = (id: string, token: string, expiresAt: number): void => {
    getDb()
        .prepare('UPDATE users SET password_reset_token = ?, password_reset_token_expires_at = ? WHERE id = ?')
        .run(token, expiresAt, id);
};

export const clearPasswordResetToken = (id: string): void => {
    getDb()
        .prepare('UPDATE users SET password_reset_token = NULL, password_reset_token_expires_at = NULL WHERE id = ?')
        .run(id);
};

export const updatePasswordHash = (id: string, passwordHash: string): void => {
    getDb().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, id);
};

export const setEmailVerificationToken = (id: string, token: string): void => {
    getDb().prepare('UPDATE users SET email_verification_token = ? WHERE id = ?').run(token, id);
};

export const setEmailVerified = (id: string): void => {
    getDb().prepare('UPDATE users SET email_verified = 1, email_verification_token = NULL WHERE id = ?').run(id);
};

export type UserSummaryWithLang = UserSummary & { lang: string };

export const getAllUsersWithLang = (): UserSummaryWithLang[] => {
    return getDb()
        .prepare(
            `SELECT u.id, u.name, u.email, u.role, u.banned, u.ban_reason, u.email_verified, u.created_at,
                    COALESCE(s.lang, 'en-US') AS lang
             FROM users u
             LEFT JOIN user_settings s ON s.user_id = u.id
             ORDER BY u.created_at ASC`,
        )
        .all() as UserSummaryWithLang[];
};

export const banUser = (id: string, reason: string): boolean => {
    return getDb().prepare('UPDATE users SET banned = 1, ban_reason = ? WHERE id = ?').run(reason, id).changes > 0;
};

export const unbanUser = (id: string): boolean => {
    return getDb().prepare('UPDATE users SET banned = 0, ban_reason = NULL WHERE id = ?').run(id).changes > 0;
};

export const updateUserRole = (id: string, role: string): boolean => {
    return getDb().prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id).changes > 0;
};

export const promoteUserToAdmin = (email: string): boolean => {
    return getDb().prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email).changes > 0;
};

export const updateUserName = (id: string, name: string): void => {
    getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
};

export const deleteUser = (id: string): boolean => {
    return getDb().prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;
};

export const createUser = (user: {
    id: string;
    name: string;
    email: string;
    passwordHash: string;
    createdAt: number;
}): void => {
    getDb()
        .prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(user.id, user.name, user.email, user.passwordHash, user.createdAt);
};
