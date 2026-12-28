import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import config from '../config';
import { touchLastActive } from '../db/data/users';
import { enrichLogContext } from '../log';
import { plainIp } from '../services/firewall';

export type AuthUser = { sub: string; email: string; name: string; role: string };

export const adminMiddleware = (_req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.user as AuthUser | undefined;
    if (user?.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden' });
    }
    return next();
};

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Missing or invalid Authorization header' });
    }

    const token = header.slice(7);
    try {
        const payload = jwt.verify(token, config.get('jwt.secret')) as AuthUser;
        res.locals.user = payload;

        // Every log line from here on carries the user id. It is the counterpart to the metrics,
        // which are anonymous by design and can never answer "what happened to this person".
        enrichLogContext({ userId: payload.sub });
    } catch {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    const { sub } = res.locals.user as AuthUser;

    touchLastActive(sub, req.ip ? plainIp(req.ip) : null);
    return next();
};
