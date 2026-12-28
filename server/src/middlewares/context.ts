import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { context, nonCorrelatedLogger } from '../log';
import { recordHttpRequest } from '../metrics';
import { SpanKind, SpanStatusCode, startSpan } from '../trace';
import { routeTemplate } from '../utils/route';

export const correlationIdHeader = 'x-correlation-id';

// What nginx logs when the client hangs up before there is a response. Express would still say 200.
const CLIENT_CLOSED_REQUEST = 499;

export const contextMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    const start = performance.now();
    const correlationId = (req.headers[correlationIdHeader] as string) ?? uuidv4();
    res.set(correlationIdHeader, correlationId);

    const correlatedLogger = nonCorrelatedLogger().child({ [correlationIdHeader]: correlationId });

    res.locals.correlationId = correlationId;

    context.run({ correlationId, logger: correlatedLogger }, () => {
        // The one root span of the request, and the parent of every pg and outbound-call span the
        // handlers open. Bun cannot auto-instrument express (see ../trace), so it is opened here —
        // the earliest point that already owns the correlation id, which is carried as an attribute
        // so a trace leads back to the log lines of the same request and vice versa.
        //
        // The route is only known once express has matched one, so the span is named for the method
        // alone up front and renamed on finish, when routeTemplate() can answer.
        startSpan(
            req.method,
            { correlationId, 'http.request.method': req.method, 'url.path': req.path },
            (span) => {
                // 'close' as well as 'finish', so a connection the client drops mid-response still
                // ends the span rather than leaking it; whichever fires first wins.
                let ended = false;
                const end = () => {
                    if (ended) {
                        return;
                    }
                    ended = true;

                    const route = routeTemplate(req);
                    const status = res.headersSent ? res.statusCode : CLIENT_CLOSED_REQUEST;

                    recordHttpRequest(req.method, route, status, performance.now() - start);

                    span.updateName(`${req.method} ${route}`);
                    span.setAttributes({ 'http.route': route, 'http.response.status_code': status });

                    if (status >= 500) {
                        span.setStatus({ code: SpanStatusCode.ERROR });
                    }

                    span.end();
                };

                res.on('finish', end);
                res.on('close', end);

                next();
            },
            SpanKind.SERVER,
        );
    });
};
