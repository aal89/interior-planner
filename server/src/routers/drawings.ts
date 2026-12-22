import { ok } from 'node:assert';
import express, { Router } from 'express';
import { MAX_DRAWING_BYTES, receiveDrawing } from '../mcp/drawings';

export const drawingsRouter = Router();

const raw = express.raw({ type: () => true, limit: MAX_DRAWING_BYTES + 1024 * 1024 });

// PUT /api/drawings/:token: a drawing (PDF, PNG or JPEG) to lay under a plan, sent from an AI
// assistant's sandbox with the one-time link the MCP tools gave it. The token is the authorisation:
// the sandbox has no login.
drawingsRouter.put('/drawings/:token', raw, async (req, res) => {
    ok(typeof req.params.token === 'string');
    const file: unknown = req.body;
    if (!(file instanceof Uint8Array) || file.byteLength === 0)
        return res.status(400).json({ ok: false, message: 'Send the file as the request body.' });
    const result = await receiveDrawing(req.params.token, file);
    if (!result.ok) return res.status(result.status).json({ ok: false, message: result.message });
    return res.json(result);
});
