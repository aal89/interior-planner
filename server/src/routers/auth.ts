import bcrypt from 'bcryptjs';
import { Router, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import config from '../config';
import {
    clearPasswordResetToken,
    createUser,
    findUserByEmail,
    findUserById,
    findUserByPasswordResetToken,
    findUserByVerificationToken,
    setEmailVerificationToken,
    setEmailVerified,
    setPasswordResetToken,
    updatePasswordHash,
} from '../db/data/users';
import { getUserSettings, patchUserSettings } from '../db/data/userSettings';
import { getAllSiteSettings } from '../db/data/siteSettings';
import { authMessages, getLocale } from '../i18n/translations';
import { authMiddleware, type AuthUser } from '../middlewares/auth';
import { sendEmailVerificationMail, sendPasswordResetMail, sendRegistrationMail } from '../mail/mailer';
import { ALLOWED_LANGS } from '../constants';
import { log } from '../log';
import { recordAuthEvent } from '../metrics';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Where links in transactional mail point. PUBLIC_URL wins so mail sent from behind a proxy never
// links to an internal host; otherwise the request's own origin, which is right for local dev.
const baseUrl = (req: Request) => config.get('publicUrl') || `${req.protocol}://${req.get('host')}`;

export const authRouter = Router();

authRouter.get('/auth/registration-status', (_req, res) => {
    const settings = getAllSiteSettings();
    return res.json({
        enabled: settings.registration_enabled,
        message: settings.registration_disabled_message,
    });
});

authRouter.post('/auth/signup', async (req, res) => {
    const { name, email, password, lang } = req.body ?? {};
    const msg = authMessages[getLocale(req.headers['accept-language'])];

    const settings = getAllSiteSettings();
    if (!settings.registration_enabled) {
        recordAuthEvent('signup', 'rejected');
        return res.status(403).json({ message: settings.registration_disabled_message, registrationDisabled: true });
    }

    if (!name || !email || !password || typeof name !== 'string' || typeof email !== 'string') {
        return res.status(400).json({ message: msg.nameEmailPasswordRequired });
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
        return res.status(400).json({ message: msg.emailInvalid });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ message: msg.passwordTooShort });
    }

    if (findUserByEmail(email)) {
        return res.status(409).json({ message: msg.emailInUse });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const id = uuidv4();
    const createdAt = Math.floor(Date.now() / 1000);
    const validLang = (ALLOWED_LANGS as readonly string[]).includes(lang) ? lang : 'en-US';

    createUser({ id, name, email, passwordHash, createdAt });
    getUserSettings(id); // creates default row
    patchUserSettings(id, { lang: validLang });

    const verificationToken = uuidv4();
    setEmailVerificationToken(id, verificationToken);
    const verifyUrl = `${baseUrl(req)}/api/auth/verify-email?token=${verificationToken}`;
    const locale = validLang === 'nl-NL' ? 'nl-NL' : 'en-US';
    sendRegistrationMail(email, name, verifyUrl, locale);

    log().info({ userId: id }, 'User signed up');
    recordAuthEvent('signup');
    // The verification mail is fired off above without awaiting a result, so this counts the send
    // being attempted — the funnel step it measures is "we asked them to verify".
    recordAuthEvent('verification_email_sent');

    const token = jwt.sign({ sub: id, email, name, role: 'user' }, config.get('jwt.secret'), { expiresIn: '30d' });

    return res.json({ token, user: { id, name, email, role: 'user', lang: validLang } });
});

authRouter.post('/auth/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const msg = authMessages[getLocale(req.headers['accept-language'])];

    if (!email || !password) {
        return res.status(400).json({ message: msg.emailPasswordRequired });
    }

    const user = findUserByEmail(email);

    if (!user) {
        recordAuthEvent('login', 'invalid_credentials');
        return res.status(401).json({ message: msg.invalidCredentials });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        recordAuthEvent('login', 'invalid_credentials');
        return res.status(401).json({ message: msg.invalidCredentials });
    }

    if (user.banned) {
        const reason = user.ban_reason ?? msg.accountBanned;
        log().warn({ userId: user.id }, 'Banned user attempted login');
        recordAuthEvent('login', 'banned');
        return res.status(403).json({ message: reason, banned: true });
    }

    log().info({ userId: user.id }, 'User logged in');
    recordAuthEvent('login');

    const settings = getUserSettings(user.id);

    const token = jwt.sign(
        { sub: user.id, email: user.email, name: user.name, role: user.role },
        config.get('jwt.secret'),
        {
            expiresIn: '30d',
        },
    );

    return res.json({
        token,
        user: { id: user.id, name: user.name, email: user.email, role: user.role, lang: settings.lang },
    });
});

authRouter.post('/auth/send-verification', authMiddleware, async (req, res) => {
    const user = res.locals.user as AuthUser;
    const msg = authMessages[getLocale(req.headers['accept-language'])];
    const fullUser = findUserByEmail(user.email);

    if (!fullUser) return res.status(404).json({ message: 'User not found' });
    if (fullUser.email_verified) return res.status(400).json({ message: 'Email already verified' });

    const token = uuidv4();

    const settings = getUserSettings(fullUser.id);
    const locale = settings.lang === 'nl-NL' ? 'nl-NL' : 'en-US';
    const verifyUrl = `${baseUrl(req)}/api/auth/verify-email?token=${token}`;

    const result = await sendEmailVerificationMail(
        fullUser.email,
        { name: fullUser.name, verifyUrl, expiresInHours: 24 },
        locale,
    );

    if (result === 'rate_limited') {
        recordAuthEvent('verification_email_sent', 'rate_limited');
        return res.status(429).json({ message: msg.emailRateLimited });
    }
    if (result === 'smtp_unavailable') {
        recordAuthEvent('verification_email_sent', 'unavailable');
        return res.status(503).json({ message: msg.emailUnavailable });
    }

    setEmailVerificationToken(fullUser.id, token);

    log().info({ userId: fullUser.id }, 'Email verification sent');
    recordAuthEvent('verification_email_sent');
    return res.json({ ok: true });
});

authRouter.get('/auth/verify-email', (req, res) => {
    const { token } = req.query;

    if (!token || typeof token !== 'string') {
        return res.status(400).send('Missing token');
    }

    const user = findUserByVerificationToken(token);
    if (!user) {
        recordAuthEvent('email_verified', 'invalid_token');
        return res.redirect('/verified/fail');
    }

    setEmailVerified(user.id);
    log().info({ userId: user.id }, 'Email verified');
    recordAuthEvent('email_verified');

    return res.redirect('/verified/success');
});

authRouter.post('/auth/forgot-password', async (req, res) => {
    const { email } = req.body ?? {};
    const msg = authMessages[getLocale(req.headers['accept-language'])];

    if (!email) {
        return res.status(400).json({ message: msg.emailRequired });
    }

    const user = findUserByEmail(email);

    // Always respond 200 to avoid leaking whether an email exists
    if (!user) {
        // Aggregate only, and worth having: a high share here is people typing the wrong address.
        recordAuthEvent('password_reset_requested', 'rejected');
        return res.json({ ok: true });
    }

    const token = uuidv4();

    const settings = getUserSettings(user.id);
    const locale = settings.lang === 'nl-NL' ? 'nl-NL' : 'en-US';
    const resetUrl = `${baseUrl(req)}/reset-password?token=${token}`;

    const result = await sendPasswordResetMail(user.email, user.name, resetUrl, locale);

    if (result === 'rate_limited') {
        recordAuthEvent('password_reset_requested', 'rate_limited');
        return res.status(429).json({ message: msg.emailRateLimited });
    }
    if (result === 'smtp_unavailable') {
        recordAuthEvent('password_reset_requested', 'unavailable');
        return res.status(503).json({ message: msg.emailUnavailable });
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 2 * 60 * 60; // 2 hours
    setPasswordResetToken(user.id, token, expiresAt);

    log().info({ userId: user.id }, 'Password reset email sent');
    recordAuthEvent('password_reset_requested');
    return res.json({ ok: true });
});

authRouter.post('/auth/reset-password', async (req, res) => {
    const { token, password } = req.body ?? {};
    const msg = authMessages[getLocale(req.headers['accept-language'])];

    if (!token || !password) {
        return res.status(400).json({ message: msg.tokenPasswordRequired });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ message: msg.passwordTooShort });
    }

    const user = findUserByPasswordResetToken(token);
    if (!user || !user.password_reset_token_expires_at) {
        recordAuthEvent('password_reset_completed', 'invalid_token');
        return res.status(400).json({ message: msg.invalidOrExpiredToken });
    }

    const now = Math.floor(Date.now() / 1000);
    if (user.password_reset_token_expires_at < now) {
        recordAuthEvent('password_reset_completed', 'invalid_token');
        return res.status(400).json({ message: msg.invalidOrExpiredToken });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    updatePasswordHash(user.id, passwordHash);
    clearPasswordResetToken(user.id);

    log().info({ userId: user.id }, 'Password reset');
    recordAuthEvent('password_reset_completed');
    return res.json({ ok: true });
});

authRouter.post('/auth/change-password', authMiddleware, async (req, res) => {
    const authUser = res.locals.user as AuthUser;
    const { currentPassword, newPassword } = req.body ?? {};
    const msg = authMessages[getLocale(req.headers['accept-language'])];

    if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: msg.currentPasswordRequired });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ message: msg.passwordTooShort });
    }

    const user = findUserById(authUser.sub);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const match = await bcrypt.compare(currentPassword, user.password_hash);
    if (!match) {
        return res.status(400).json({ message: msg.incorrectCurrentPassword });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    updatePasswordHash(user.id, newHash);

    log().info({ userId: user.id }, 'Password changed');
    return res.json({ ok: true });
});
