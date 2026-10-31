import { NextFunction, Request, Response } from 'express';
import { log } from '../log';

export const errorHandlerMiddleware = (error: Error, req: Request, res: Response, _: NextFunction) => {
    log().error(
        { err: error, path: req.url, method: req.method, body: req.body },
        `Caught by error handler middleware`,
    );

    return res.status(500).send({
        message: 'Internal server error',
        correlationId: res.locals.correlationId,
    });
};
