import { DbUserContext, withDbContext } from './db.js';

const SYSTEM_SCHEDULER_CTX: DbUserContext = {
  id: '00000000-0000-0000-0000-000000000000',
  email: 'scheduler@smvmch.internal',
  role: 'system',
  institutionId: 'a0000000-0000-0000-0000-000000000001',
  departmentCode: 'ALLIED',
};

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let sweepInFlight = false;

/**
 * Executes a single server-side sweep to open due random checks, dispatch student
 * verification prompts, and mark expired open windows MISSED.
 */
export async function runDueVerificationSweep(): Promise<{
  opened_count: number;
  missed_count: number;
}> {
  if (sweepInFlight) {
    return { opened_count: 0, missed_count: 0 };
  }
  sweepInFlight = true;
  try {
    return await withDbContext(SYSTEM_SCHEDULER_CTX, async (client) => {
      const res = await client.query(
        `SELECT public.process_due_verification_checks(NULL) AS result`
      );
      const result = res.rows[0]?.result ?? { opened_count: 0, missed_count: 0 };
      return {
        opened_count: Number(result.opened_count ?? 0),
        missed_count: Number(result.missed_count ?? 0),
      };
    });
  } finally {
    sweepInFlight = false;
  }
}

/**
 * Starts the authoritative backend 3-check verification scheduler loop.
 */
export function startSessionScheduler(intervalMs = 20000): void {
  if (schedulerTimer || process.env.VITEST || process.env.NODE_ENV === 'test') {
    return;
  }
  // Perform initial sweep shortly after server boot, then periodically
  void runDueVerificationSweep().catch((err) => {
    console.warn('[SessionScheduler] Initial sweep note:', err instanceof Error ? err.message : err);
  });

  schedulerTimer = setInterval(() => {
    void runDueVerificationSweep().catch((err) => {
      console.warn('[SessionScheduler] Periodic sweep note:', err instanceof Error ? err.message : err);
    });
  }, intervalMs);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function stopSessionScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
