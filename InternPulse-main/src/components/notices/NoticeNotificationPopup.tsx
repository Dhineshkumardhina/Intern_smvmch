import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Megaphone, X, ArrowRight, BellRing } from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { getNeonClient, isNeonConfigured } from '../../lib/neonClient';
import { NoticeAudience, NoticePriority, NoticeRecord } from './NoticeBoardView';

interface NoticeNotificationPopupProps {
  currentUser: AuthUser;
  onOpenNoticeBoard: () => void;
}

const SEEN_STORAGE_PREFIX = 'internpulse_seen_notices_v1_';
const POLL_INTERVAL_MS = 15000;

function readSeenIds(userId: string): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(`${SEEN_STORAGE_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function persistSeenIds(userId: string, ids: Set<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Keep at most the most recent 200 IDs
    const arr = Array.from(ids).slice(-200);
    localStorage.setItem(`${SEEN_STORAGE_PREFIX}${userId}`, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

export const NoticeNotificationPopup: React.FC<NoticeNotificationPopupProps> = ({
  currentUser,
  onOpenNoticeBoard,
}) => {
  const [unseenNotices, setUnseenNotices] = useState<NoticeRecord[]>([]);
  const browserNotifiedRef = useRef<Set<string>>(new Set());

  const isTargetRole = currentUser.role === 'student' || currentUser.role === 'mentor';

  const matchesAudience = useCallback(
    (audience: NoticeAudience): boolean => {
      if (currentUser.role === 'student') {
        return audience === 'all' || audience === 'students';
      }
      if (currentUser.role === 'mentor') {
        return audience === 'all' || audience === 'mentors';
      }
      return false;
    },
    [currentUser.role]
  );

  const checkForNewNotices = useCallback(async () => {
    if (!isTargetRole || !isNeonConfigured) return;
    const client = getNeonClient();
    if (!client) return;

    try {
      const { data, error } = await client
        .from('notices')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error || !Array.isArray(data)) return;

      const seen = readSeenIds(currentUser.id);
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

      const fresh: NoticeRecord[] = data
        .map((row: any) => ({
          id: String(row.id),
          title: String(row.title || 'New Notice'),
          message: String(row.message || ''),
          target_audience: (row.target_audience || 'all') as NoticeAudience,
          priority: (row.priority || 'normal') as NoticePriority,
          department_code: String(row.department_code || 'ALLIED'),
          created_by_name: String(row.created_by_name || 'Head of Department'),
          created_at: String(row.created_at || new Date().toISOString()),
        }))
        .filter((n) => {
          if (!matchesAudience(n.target_audience)) return false;
          if (seen.has(n.id)) return false;
          const ts = new Date(n.created_at).getTime();
          return isNaN(ts) || ts >= sevenDaysAgo;
        });

      setUnseenNotices(fresh);

      // Also fire a browser desktop notification once per unseen notice if permission is granted
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        for (const notice of fresh) {
          if (!browserNotifiedRef.current.has(notice.id)) {
            browserNotifiedRef.current.add(notice.id);
            try {
              const prefix =
                notice.priority === 'urgent'
                  ? '[URGENT] '
                  : notice.priority === 'important'
                  ? '[Important] '
                  : '';
              const n = new Notification(`${prefix}HOD Notice: ${notice.title}`, {
                body: notice.message.slice(0, 140),
                tag: `hod-notice-${notice.id}`,
              });
              n.onclick = () => {
                window.focus();
                onOpenNoticeBoard();
              };
            } catch {
              // ignore browser notification errors
            }
          }
        }
      }
    } catch {
      // ignore transient network failures
    }
  }, [isTargetRole, currentUser.id, matchesAudience, onOpenNoticeBoard]);

  useEffect(() => {
    if (!isTargetRole) return;
    void checkForNewNotices();

    const timer = setInterval(() => void checkForNewNotices(), POLL_INTERVAL_MS);
    const onFocus = () => void checkForNewNotices();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void checkForNewNotices();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      clearInterval(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [isTargetRole, checkForNewNotices]);

  if (!isTargetRole || unseenNotices.length === 0) {
    return null;
  }

  const activeNotice = unseenNotices[0];

  const markDismissed = (noticeId: string) => {
    const seen = readSeenIds(currentUser.id);
    seen.add(noticeId);
    persistSeenIds(currentUser.id, seen);
    setUnseenNotices((prev) => prev.filter((n) => n.id !== noticeId));
  };

  const handleOpenBoard = () => {
    const seen = readSeenIds(currentUser.id);
    unseenNotices.forEach((n) => seen.add(n.id));
    persistSeenIds(currentUser.id, seen);
    setUnseenNotices([]);
    onOpenNoticeBoard();
  };

  const priorityAccent =
    activeNotice.priority === 'urgent'
      ? 'border-rose-300 bg-white'
      : activeNotice.priority === 'important'
      ? 'border-amber-300 bg-white'
      : 'border-[#3A4482]/30 bg-white';

  const headerBadge =
    activeNotice.priority === 'urgent'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : activeNotice.priority === 'important'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-[#3A4482]/10 text-[#3A4482] border-[#3A4482]/20';

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed left-3 right-3 sm:left-auto sm:right-4 z-[60] sm:w-full sm:max-w-sm animate-in fade-in slide-in-from-top-3 duration-200"
      style={{ top: 'calc(4.5rem + env(safe-area-inset-top))' }}
    >
      <div className={`rounded-2xl border-2 shadow-xl overflow-hidden ${priorityAccent}`}>
        <div className="px-4 py-3 bg-neutral-50/90 border-b border-neutral-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#3A4482] text-white flex items-center justify-center shrink-0">
              {activeNotice.priority === 'urgent' ? (
                <BellRing className="w-3.5 h-3.5" />
              ) : (
                <Megaphone className="w-3.5 h-3.5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-neutral-900 truncate">New HOD Notice</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${headerBadge}`}>
                  {activeNotice.priority}
                </span>
              </div>
              <div className="text-[10px] text-neutral-500 truncate">
                From {activeNotice.created_by_name}
                {unseenNotices.length > 1 ? ` • +${unseenNotices.length - 1} more` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => markDismissed(activeNotice.id)}
            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-200/60 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-neutral-900 leading-snug">
            {activeNotice.title}
          </h4>
          <p className="text-xs text-neutral-600 leading-relaxed line-clamp-4 whitespace-pre-line">
            {activeNotice.message}
          </p>
          <div className="text-[10px] text-neutral-400">
            {new Date(activeNotice.created_at).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-neutral-50 border-t border-neutral-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => markDismissed(activeNotice.id)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-600 hover:bg-neutral-200/60 transition-colors"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={handleOpenBoard}
            className="px-3 py-1.5 rounded-lg bg-[#3A4482] hover:bg-[#2D3566] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
          >
            <span>Open Notice Board</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
