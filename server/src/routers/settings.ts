import { Router } from 'express';
import jwt from 'jsonwebtoken';
import config from '../config';
import { ALLOWED_LANGS } from '../constants';
import { getUserSettings, patchUserSettings, type SettingsPatch } from '../db/data/userSettings';
import { deleteUser, findUserById, updateUserName } from '../db/data/users';
import { authMiddleware, type AuthUser } from '../middlewares/auth';

export const settingsRouter = Router();

settingsRouter.get('/settings', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    const settings = getUserSettings(user.sub);
    const fullUser = findUserById(user.sub);

    return res.json({
        name: user.name,
        email: user.email,
        email_verified: fullUser?.email_verified === 1,
        lang: settings.lang,
        editor_tour_done: settings.editor_tour_done,
    });
});

settingsRouter.patch('/settings', authMiddleware, (req, res) => {
    const user = res.locals.user as AuthUser;
    const { name, lang, editor_tour_done } = req.body ?? {};
    if (editor_tour_done !== undefined && typeof editor_tour_done !== 'boolean')
        return res.status(400).json({ message: 'editor_tour_done must be a boolean' });

    let newToken: string | undefined;

    if (name !== undefined && typeof name === 'string' && name.trim()) {
        updateUserName(user.sub, name.trim());
        // The name is carried in the JWT, so a rename needs a fresh token for the client to keep.
        newToken = jwt.sign(
            { sub: user.sub, email: user.email, name: name.trim(), role: user.role },
            config.get('jwt.secret'),
            { expiresIn: '30d' },
        );
    }

    const patch: SettingsPatch = {};
    if (lang !== undefined && (ALLOWED_LANGS as readonly string[]).includes(lang)) patch.lang = lang;
    if (editor_tour_done !== undefined) patch.editor_tour_done = editor_tour_done;

    patchUserSettings(user.sub, patch);

    return res.json({ ok: true, ...(newToken ? { token: newToken } : {}) });
});

settingsRouter.delete('/account', authMiddleware, (_req, res) => {
    const user = res.locals.user as AuthUser;
    deleteUser(user.sub); // user_settings cascades via FK
    return res.status(204).send();
});
