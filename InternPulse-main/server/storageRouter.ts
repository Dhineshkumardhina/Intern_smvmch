import { Router, Request, Response } from 'express';
import { authenticateRequest } from './auth.js';
import { getDbPool } from './db.js';

export function createStorageRouter(): Router {
  const router = Router();

  router.post('/:bucket/upload', async (req: Request, res: Response) => {
    try {
      const caller = await authenticateRequest(req);
      if (!caller) {
        res.status(401).json({ data: null, error: { message: 'Authentication required.' } });
        return;
      }

      const bucket = String(req.params.bucket ?? '').trim();
      const objectPath = String(req.body?.path ?? '').trim();
      const contentType = String(req.body?.contentType ?? 'image/png').trim();
      const contentBase64 = String(req.body?.contentBase64 ?? '').trim();

      if (!bucket || !objectPath || !contentBase64) {
        res.status(400).json({ data: null, error: { message: 'bucket, path, and contentBase64 are required.' } });
        return;
      }

      if (!objectPath.startsWith(`${caller.id}/`) && !['hod', 'admin', 'super_admin'].includes(caller.role)) {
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
      res.status(500).json({ data: null, error: { message: String(err) } });
    }
  });

  router.get('/:bucket/*', async (req: Request, res: Response) => {
    try {
      const bucket = String(req.params.bucket ?? '').trim();
      const objectPath = String(req.params[0] ?? '').trim();
      const pool = getDbPool();
      const { rows } = await pool.query(
        `SELECT content_type, content_base64 FROM public.storage_objects WHERE bucket = $1 AND object_path = $2 LIMIT 1`,
        [bucket, objectPath]
      );
      if (!rows[0]) {
        res.status(404).json({ error: { message: 'Object not found.' } });
        return;
      }
      const buf = Buffer.from(rows[0].content_base64, 'base64');
      res.setHeader('Content-Type', rows[0].content_type);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: { message: String(err) } });
    }
  });

  return router;
}
