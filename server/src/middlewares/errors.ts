import { AssertionError } from 'node:assert';
import { NextFunction, Request, Response } from 'express';
import { log } from '../log';

export const errorHandlerMiddleware = (error: Error, req: Request, res: Response, _: NextFunction) => {
    // A failed ok() on a path param is a malformed request, not a server fault.
    if (error instanceof AssertionError) {
        return res.status(400).json({ ok: false, message: 'Bad request' });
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
