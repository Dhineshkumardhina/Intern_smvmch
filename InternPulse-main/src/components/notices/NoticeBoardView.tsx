import React, { useState, useEffect, useCallback } from 'react';
import {
  Megaphone,
  Send,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { AuthUser } from '../../core/auth/authUser';
import { getNeonClient, isNeonConfigured } from '../../lib/neonClient';
import { canonicalizeInstitutionId } from '../../data/initialData';

export type NoticeAudience = 'all' | 'students' | 'mentors';
export type NoticePriority = 'normal' | 'important' | 'urgent';

export interface NoticeRecord {
  id: string;
  title: string;
  message: string;
  target_audience: NoticeAudience;
  priority: NoticePriority;
  department_code: string;
  created_by_name: string;
  created_at: string;
}

interface NoticeBoardViewProps {
  currentUser: AuthUser;
  canManage?: boolean;
}

const LOCAL_CACHE_KEY = 'internpulse_notices_cache_v1';

const AUDIENCE_LABELS: Record<NoticeAudience, string> = {
  all: 'Students & Mentors',
  students: 'Students Only',
  mentors: 'Mentors Only',
};

export const NoticeBoardView: React.FC<NoticeBoardViewProps> = ({
  currentUser,
  canManage = false,
}) => {
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<NoticeAudience>('all');
  const [priority, setPriority] = useState<NoticePriority>('normal');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filterForRole = useCallback(
    (items: NoticeRecord[]): NoticeRecord[] => {
      if (canManage || currentUser.role === 'hod' || currentUser.role === 'admin') {
        return items;
      }
      if (currentUser.role === 'student') {
        return items.filter((n) => n.target_audience === 'all' || n.target_audience === 'students');
      }
      if (currentUser.role === 'mentor') {
        return items.filter((n) => n.target_audience === 'all' || n.target_audience === 'mentors');
      }
      return items;
    },
    [canManage, currentUser.role]
  );

  const loadNotices = useCallback(async () => {
    setLoading(true);
    try {
      const client = isNeonConfigured ? getNeonClient() : null;
      if (client) {
        const { data, error } = await client
          .from('notices')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data)) {
          const normalized: NoticeRecord[] = data.map((row: any) => ({
            id: String(row.id),
            title: String(row.title || ''),
            message: String(row.message || ''),
            target_audience: (row.target_audience || 'all') as NoticeAudience,
            priority: (row.priority || 'normal') as NoticePriority,
            department_code: String(row.department_code || 'ALLIED'),
            created_by_name: String(row.created_by_name || 'Head of Department'),
            created_at: String(row.created_at || new Date().toISOString()),
          }));
          try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized));
          } catch {
            // ignore cache error
          }
          setNotices(filterForRole(normalized));
          return;
        }
      }

      const cachedRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_CACHE_KEY) : null;
      const cached: NoticeRecord[] = cachedRaw ? JSON.parse(cachedRaw) : [];
      setNotices(filterForRole(Array.isArray(cached) ? cached : []));
    } catch {
      // Keep current list on transient failure
    } finally {
      setLoading(false);
    }
  }, [filterForRole]);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanTitle = title.trim();
    const cleanMsg = message.trim();
    if (!cleanTitle || !cleanMsg) {
      setFeedback({ type: 'error', text: 'Please enter both a notice title and message.' });
      return;
    }

    setSubmitting(true);
    try {
      const client = isNeonConfigured ? getNeonClient() : null;
      const deptCode =
        currentUser.departmentCode && currentUser.departmentCode !== 'ADMIN'
          ? currentUser.departmentCode
          : 'ALLIED';

      if (client) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(currentUser.id || ''));
        const { error } = await client.from('notices').insert({
          institution_id: canonicalizeInstitutionId(currentUser.institutionId),
          department_code: deptCode,
          title: cleanTitle,
          message: cleanMsg,
          target_audience: audience,
          priority,
          ...(isUuid ? { created_by: currentUser.id } : {}),
          created_by_name: currentUser.name || 'Head of Department',
          is_active: true,
        });
        if (error) {
          throw new Error(error.message || 'Failed to publish notice.');
        }
      } else {
        const localNotice: NoticeRecord = {
          id: `local-${Date.now()}`,
          title: cleanTitle,
          message: cleanMsg,
          target_audience: audience,
          priority,
          department_code: deptCode,
          created_by_name: currentUser.name || 'Head of Department',
          created_at: new Date().toISOString(),
        };
        const next = [localNotice, ...notices];
        setNotices(next);
        try {
          localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      }

      setTitle('');
      setMessage('');
      setAudience('all');
      setPriority('normal');
      setFeedback({ type: 'success', text: 'Notice published successfully.' });
      await loadNotices();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to publish notice.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    try {
      const client = isNeonConfigured ? getNeonClient() : null;
      if (client && !id.startsWith('local-')) {
        const { error } = await client.from('notices').delete().eq('id', id);
        if (error) throw new Error(error.message);
      }
      const next = notices.filter((n) => n.id !== id);
      setNotices(next);
      try {
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    } catch (err: any) {
      const msg = String(err?.message || 'Failed to delete notice.');
      setFeedback({
        type: 'error',
        text: msg.includes('UNAUTHORIZED')
          ? 'Your session has expired. Please sign out and log back in to continue.'
          : msg,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Compose Notice Form (HOD / Admin only) */}
      {canManage && (
        <form
          onSubmit={handlePublish}
          className="bg-white rounded-xl border border-neutral-200 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#3A4482] shrink-0" />
            <h3 className="text-sm font-bold text-neutral-900">Post a Notice</h3>
          </div>

          {feedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Notice Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Clinical Rotation Schedule Update"
                maxLength={140}
                required
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-neutral-50/50 focus:bg-white focus:outline-none focus:border-[#3A4482]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Send To
              </label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as NoticeAudience)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
              >
                <option value="all">Students &amp; Mentors</option>
                <option value="students">Students Only</option>
                <option value="mentors">Mentors Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as NoticePriority)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482]"
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Message / Announcement *
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the notice details for students and mentors..."
              required
              className="w-full px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-neutral-50/50 focus:bg-white focus:outline-none focus:border-[#3A4482] resize-y"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#3A4482] hover:bg-[#2D3566] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Publishing...' : 'Publish Notice'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Notice Board Feed */}
      <div className="bg-white rounded-xl border border-neutral-200 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#3A4482] shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-neutral-900">Notice Board</h3>
              <p className="text-[11px] text-neutral-500">
                Official announcements from the Head of Department
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadNotices()}
            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-xs font-medium text-neutral-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loading && notices.length === 0 ? (
          <div className="py-8 text-center text-xs text-neutral-500">Loading notices...</div>
        ) : notices.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <Megaphone className="w-6 h-6 text-neutral-300 mx-auto" />
            <p className="text-xs font-medium text-neutral-600">No notices posted yet</p>
            <p className="text-[11px] text-neutral-400">
              {canManage
                ? 'Use the form above to share announcements with students and mentors.'
                : 'Announcements from your HOD will appear here.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {notices.map((notice) => (
              <div
                key={notice.id}
                className={`p-3.5 sm:p-4 rounded-xl border space-y-2 ${
                  notice.priority === 'urgent'
                    ? 'border-rose-200 bg-rose-50/30'
                    : notice.priority === 'important'
                    ? 'border-amber-200 bg-amber-50/30'
                    : 'border-neutral-200 bg-neutral-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-xs sm:text-sm font-bold text-neutral-900 break-words">
                        {notice.title}
                      </h4>
                      {notice.priority === 'urgent' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                          Urgent
                        </span>
                      )}
                      {notice.priority === 'important' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          Important
                        </span>
                      )}
                      {canManage && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white text-neutral-600 border border-neutral-200 inline-flex items-center gap-1">
                          <Users className="w-2.5 h-2.5" />
                          {AUDIENCE_LABELS[notice.target_audience] || notice.target_audience}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-700 whitespace-pre-wrap leading-relaxed break-words">
                      {notice.message}
                    </p>
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(notice.id)}
                      title="Delete notice"
                      className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-neutral-400">
                  <span>Posted by {notice.created_by_name}</span>
                  <span>
                    {new Date(notice.created_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
