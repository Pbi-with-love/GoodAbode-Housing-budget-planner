import express, { type Request, type RequestHandler } from 'express';
import { AppError } from '../shared/errors.js';
import { MAX_IMAGE_BYTES } from '../modules/media/index.js';

// shortcut: whole body buffered in memory (capped at ~11 MiB), upgrade to streaming if limits grow.
const raw = express.raw({ type: 'multipart/form-data', limit: MAX_IMAGE_BYTES + 1024 * 1024 });

export const multipartBody: RequestHandler = (req, res, next) => {
  raw(req, res, (err?: unknown) => {
    if ((err as { type?: string } | undefined)?.type === 'entity.too.large') {
      next(AppError.payloadTooLarge('Image is too large.', 'image_too_large'));
    } else {
      next(err);
    }
  });
};

export async function readFormFile(req: Request, field: string): Promise<Buffer | undefined> {
  if (!Buffer.isBuffer(req.body)) return undefined;
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(req.body), { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData();
  } catch {
    throw AppError.badRequest('Invalid multipart body.', 'invalid_multipart');
  }
  const value = form.get(field);
  return value instanceof Blob ? Buffer.from(await value.arrayBuffer()) : undefined;
}
