import { AssertionError } from 'node:assert';
import { NextFunction, Request, Response } from 'express';
import { log } from '../log';

export const errorHandlerMiddleware = (error: Error, req: Request, res: Response, _: NextFunction) => {
    // A failed ok() on a path param is a malformed request, not a server fault.
    if (error instanceof AssertionError) {
        return res.status(400).json({ ok: false, message: 'Bad request' });
    }

    // Body parsers say what was wrong with a request (too large, malformed JSON) with a 4xx status.
    const status = (error as { status?: unknown; type?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
        const tooLarge = (error as { type?: unknown }).type === 'entity.too.large';
        return res.status(status).json({ ok: false, message: tooLarge ? 'The request is too large.' : error.message });
    }

    log().error(
        { err: error, path: req.url, method: req.method, body: req.body },
        `Caught by error handler middleware`,
    );

    return res.status(500).send({
        message: 'Internal server error',
        correlationId: res.locals.correlationId,
    });
};
