import { Router, Request, Response } from 'express';
import { authenticateRequest } from './auth.js';
import { getDbPool } from './db.js';

const ALLOWED_BUCKETS = new Set([
  'profile-avatars',
  'attendance-proofs',
  'avatars',
  'profiles',
  'logos',
  'documents',
]);
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

function isSafeObjectPath(objectPath: string): boolean {
  if (!objectPath || objectPath.length > 255) return false;
  if (objectPath.startsWith('/') || objectPath.includes('..') || objectPath.includes('\\')) return false;
  return /^[a-zA-Z0-9._/\-]+$/.test(objectPath);
}

export function createStorageRouter(): Router {
  const router = Router();

  router.post('/:bucket/upload', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      if (!caller) {
        res.status(401).json({ data: null, error: { message: 'Authentication required.' } });
        return;
      }

      const bucket = String(req.params.bucket ?? '').trim().toLowerCase();
      const objectPath = String(req.body?.path ?? '').trim();
      const contentType = String(req.body?.contentType ?? 'image/png').trim().toLowerCase();
      const contentBase64 = String(req.body?.contentBase64 ?? '').trim();

      if (!ALLOWED_BUCKETS.has(bucket)) {
        res.status(400).json({ data: null, error: { message: 'Invalid storage bucket.' } });
        return;
      }

      if (!isSafeObjectPath(objectPath) || !contentBase64) {
        res.status(400).json({ data: null, error: { message: 'Valid path and contentBase64 are required.' } });
        return;
      }

      if (!ALLOWED_MIME_TYPES.has(contentType)) {
        res.status(415).json({
          data: null,
          error: { message: 'Unsupported file type. Allowed: PNG, JPEG, WEBP, GIF, PDF.' },
        });
        return;
      }

      if (!objectPath.startsWith(`${caller.id}/`) && !['hod', 'admin', 'super_admin', 'platform_super_admin'].includes(caller.role)) {
        res.status(403).json({ data: null, error: { message: 'Cannot upload outside your owner prefix.' } });
        return;
      }

      const sizeBytes = Buffer.from(contentBase64, 'base64').byteLength;
      if (sizeBytes > 5 * 1024 * 1024) {
        res.status(413).json({ data: null, error: { message: 'File exceeds 5 MB upload limit.' } });
        return;
      }

      const pool = getDbPool();
      await pool.query(
        `INSERT INTO public.storage_objects (bucket, object_path, owner_id, content_type, content_base64, size_bytes, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (bucket, object_path) DO UPDATE SET
           content_type = EXCLUDED.content_type,
           content_base64 = EXCLUDED.content_base64,
           size_bytes = EXCLUDED.size_bytes,
           updated_at = NOW()`,
        [bucket, objectPath, caller.id, contentType, contentBase64, sizeBytes]
      );

      res.json({ data: { path: objectPath }, error: null });
    } catch (err) {
      console.error('[Storage /upload] Unexpected error:', err);
      res.status(500).json({ data: null, error: { message: 'File upload failed. Please try again.' } });
    }
  });

  router.get('/:bucket/*', async (req: Request, res: Response) => {
    try {
      const bucket = String(req.params.bucket ?? '').trim().toLowerCase();
      const objectPath = String(req.params[0] ?? '').trim();
      if (!ALLOWED_BUCKETS.has(bucket) || !isSafeObjectPath(objectPath)) {
        res.status(400).json({ error: { message: 'Invalid storage path.' } });
        return;
      }

      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT content_type, content_base64 FROM public.storage_objects WHERE bucket = $1 AND object_path = $2 LIMIT 1`,
        [bucket, objectPath]
      );
      if (!rows[0]) {
        res.status(404).json({ error: { message: 'Object not found.' } });
        return;
      }

      const safeType = ALLOWED_MIME_TYPES.has(String(rows[0].content_type || '').toLowerCase())
        ? String(rows[0].content_type).toLowerCase()
        : 'application/octet-stream';
      const buf = Buffer.from(rows[0].content_base64, 'base64');
      res.setHeader('Content-Type', safeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', 'sandbox');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buf);
    } catch (err) {
      console.error('[Storage /get] Unexpected error:', err);
      res.status(500).json({ error: { message: 'Unable to retrieve file.' } });
    }
  });

  return router;
}
