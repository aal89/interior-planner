import { Router } from 'express';
import { adminRouter } from './routers/admin';
import { authRouter } from './routers/auth';
import { cronRouter } from './routers/cron';
import { oauthRouter } from './routers/oauth';
import { projectsRouter } from './routers/projects';
import { publicRouter } from './routers/public';
import { settingsRouter } from './routers/settings';
import { sharingRouter } from './routers/sharing';
import { drawingsRouter } from './routers/drawings';
import { studioRouter } from './routers/studio';
import { supportRouter } from './routers/support';
import { telemetryRouter } from './routers/telemetry';

const notFoundRouter = Router();
notFoundRouter.use((_req, res) => res.status(404).json({ ok: false, message: 'Not found' }));

// Every router is mounted under /api in app.ts. Add yours here; notFoundRouter must stay last.
export const routes = [
    authRouter,
    adminRouter,
    cronRouter,
    settingsRouter,
    projectsRouter,
    sharingRouter,
    drawingsRouter,
    studioRouter,
    supportRouter,
    oauthRouter,
    publicRouter,
    telemetryRouter,
    notFoundRouter,
];
