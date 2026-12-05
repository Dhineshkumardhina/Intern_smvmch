/**
 * InternPulse Neon Lakebase Postgres Client Adapter
 * Sri Manakula Vinayagar Medical College & Hospital (SMVMCH)
 *
 * Replaces Supabase browser SDK completely with typed HTTP requests against
 * the Neon-backed Express API (/api/auth, /api/db, /api/storage).
 */

export interface NeonError {
  message: string;
}

export interface NeonSession {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  token_type?: string;
  user: {
    id: string;
    email: string;
    app_metadata?: Record<string, any>;
    user_metadata?: Record<string, any>;
    created_at?: string;
  };
  profile?: DbProfile;
}

export interface NeonQueryResponse<T = any> {
  data: T;
  error: NeonError | null;
  count?: number | null;
}

const SESSION_STORAGE_KEY = 'internpulse_neon_session_v1';

function getEnvVar(key: string, fallback: string = ''): string {
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env && (import.meta as any).env[key] !== undefined) {
      return String((import.meta as any).env[key] ?? fallback);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof process !== 'undefined' && process.env && process.env[key] !== undefined) {
      return String(process.env[key] ?? fallback);
    }
  } catch {
    // ignore
  }
  return fallback;
}

const isVitest = getEnvVar('VITEST') === 'true' || (typeof process !== 'undefined' && Boolean(process.env?.VITEST));
const apiBaseUrl = getEnvVar('VITE_API_BASE_URL', '').replace(/\/+$/, '');
const explicitNeonFlag = getEnvVar('VITE_NEON_ENABLED', 'true');

export const isNeonConfigured: boolean = !isVitest && explicitNeonFlag !== 'false';

type AuthListener = (event: string, session: NeonSession | null) => void | Promise<void>;

interface QueryFilter {
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'is' | 'ilike' | 'like' | 'or';
  column?: string;
  value: unknown;
}

class NeonQueryBuilder<T = any> implements PromiseLike<NeonQueryResponse<T>> {
  private readonly table: string;
  private readonly getToken: () => string | null;
  private readonly refreshToken?: () => Promise<string | null>;
  private readonly baseUrl: string;
  private action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectCols: string = '*';
  private countMode: 'exact' | null = null;
  private headOnly = false;
  private payload: unknown = undefined;
  private onConflictCol: string | undefined = undefined;
  private filters: QueryFilter[] = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | undefined = undefined;
  private offsetCount: number | undefined = undefined;
  private isSingle = false;
  private isMaybeSingle = false;

  constructor(
    table: string,
    baseUrl: string,
    getToken: () => string | null,
    refreshToken?: () => Promise<string | null>
  ) {
    this.table = table;
    this.baseUrl = baseUrl;
    this.getToken = getToken;
    this.refreshToken = refreshToken;
  }

  select(columns = '*', options?: { count?: 'exact'; head?: boolean }): this {
    if (this.action === 'select') {
      this.selectCols = columns;
    } else if (columns && columns !== '*') {
      this.selectCols = columns;
    }
    if (options?.count) this.countMode = options.count;
    if (options?.head) this.headOnly = true;
    return this;
  }

  insert(values: Record<string, any> | Array<Record<string, any>>): this {
    this.action = 'insert';
    this.payload = values;
    return this;
  }

  update(values: Record<string, any>): this {
    this.action = 'update';
    this.payload = values;
    return this;
  }

  upsert(values: Record<string, any> | Array<Record<string, any>>, options?: { onConflict?: string }): this {
    this.action = 'upsert';
    this.payload = values;
    this.onConflictCol = options?.onConflict;
    return this;
  }

  delete(): this {
    this.action = 'delete';
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ op: 'eq', column, value });
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push({ op: 'neq', column, value });
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filters.push({ op: 'gt', column, value });
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filters.push({ op: 'gte', column, value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ op: 'lt', column, value });
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filters.push({ op: 'lte', column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ op: 'in', column, value: values });
    return this;
  }

  is(column: string, value: null | boolean): this {
    this.filters.push({ op: 'is', column, value });
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filters.push({ op: 'ilike', column, value: pattern });
    return this;
  }

  like(column: string, pattern: string): this {
    this.filters.push({ op: 'like', column, value: pattern });
    return this;
  }

  or(expr: string): this {
    this.filters.push({ op: 'or', value: expr });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number): this {
    this.offsetCount = from;
    this.limitCount = Math.max(1, to - from + 1);
    return this;
  }

  single(): this {
    this.isSingle = true;
    return this;
  }

  maybeSingle(): this {
    this.isMaybeSingle = true;
    return this;
  }

  private async sendQuery(token: string | null): Promise<{ status: number; json: NeonQueryResponse<T> }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${this.baseUrl}/api/db/query`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        table: this.table,
        action: this.action,
        select: this.selectCols,
        count: this.countMode,
        head: this.headOnly,
        data: this.payload,
        onConflict: this.onConflictCol,
        filters: this.filters,
        order: this.orders,
        limit: this.limitCount,
        offset: this.offsetCount,
        single: this.isSingle,
        maybeSingle: this.isMaybeSingle,
      }),
    });

    const json = (await res.json()) as NeonQueryResponse<T>;
    return { status: res.status, json };
  }

  private async execute(): Promise<NeonQueryResponse<T>> {
    try {
      const initialToken = this.getToken();
      let { status, json } = await this.sendQuery(initialToken);
      const isAuthErr =
        status === 401 ||
        Boolean(json?.error?.message && json.error.message.includes('UNAUTHORIZED'));

      if (isAuthErr && this.refreshToken) {
        const refreshed = await this.refreshToken();
        if (refreshed && refreshed !== initialToken) {
          ({ json } = await this.sendQuery(refreshed));
        }
      }
      return json;
    } catch (err) {
      return {
        data: null as T,
        error: { message: err instanceof Error ? err.message : String(err) },
      };
    }
  }

  then<TResult1 = NeonQueryResponse<T>, TResult2 = never>(
    onfulfilled?: ((value: NeonQueryResponse<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export class NeonClient {
  private readonly baseUrl: string;
  private readonly persistSession: boolean;
  private readonly listeners = new Set<AuthListener>();
  private inMemorySession: NeonSession | null = null;
  private fixedAccessToken: string | null = null;
  private pendingRefresh: Promise<string | null> | null = null;

  constructor(options?: { baseUrl?: string; persistSession?: boolean; accessToken?: string | null }) {
    this.baseUrl = (options?.baseUrl ?? apiBaseUrl).replace(/\/+$/, '');
    this.persistSession = options?.persistSession ?? true;
    this.fixedAccessToken = options?.accessToken ?? null;
    if (this.persistSession) {
      this.inMemorySession = this.readStoredSession();
    }
  }

  private readStoredSession(): NeonSession | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as NeonSession) : null;
    } catch {
      return null;
    }
  }

  private writeStoredSession(session: NeonSession | null): void {
    this.inMemorySession = session;
    if (!this.persistSession) return;
    try {
      if (typeof localStorage === 'undefined') return;
      if (session) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }

  public getAccessToken(): string | null {
    if (this.fixedAccessToken) return this.fixedAccessToken;
    const sess = this.inMemorySession ?? (this.persistSession ? this.readStoredSession() : null);
    return sess?.access_token ?? null;
  }

  private async emitAuth(event: string, session: NeonSession | null): Promise<void> {
    for (const cb of this.listeners) {
      try {
        await cb(event, session);
      } catch {
        // ignore listener failure
      }
    }
  }

  public readonly auth = {
    getSession: async (): Promise<{ data: { session: NeonSession | null }; error: NeonError | null }> => {
      const current = this.inMemorySession ?? (this.persistSession ? this.readStoredSession() : null);
      if (!current?.access_token) {
        return { data: { session: null }, error: null };
      }
      try {
        const res = await fetch(`${this.baseUrl}/api/auth/session`, {
          headers: { Authorization: `Bearer ${current.access_token}` },
        });
        const json = await res.json();
        if (json?.data?.session) {
          const updated: NeonSession = {
            ...current,
            ...json.data.session,
            profile: json.data.profile ?? current.profile,
          };
          this.writeStoredSession(updated);
          return { data: { session: updated }, error: null };
        }
        // Try refresh token if access token expired
        if (current.refresh_token) {
          const refreshRes = await fetch(`${this.baseUrl}/api/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: current.refresh_token }),
          });
          const refreshJson = await refreshRes.json();
          if (refreshJson?.data?.session) {
            this.writeStoredSession(refreshJson.data.session);
            return { data: { session: refreshJson.data.session }, error: null };
          }
        }
        this.writeStoredSession(null);
        return { data: { session: null }, error: null };
      } catch (err) {
        return { data: { session: current }, error: { message: String(err) } };
      }
    },

    getUser: async (): Promise<{ data: { user: NeonSession['user'] | null }; error: NeonError | null }> => {
      const token = this.getAccessToken();
      if (!token) {
        return { data: { user: null }, error: { message: 'Not authenticated' } };
      }
      const res = await fetch(`${this.baseUrl}/api/auth/user`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },

    signInWithPassword: async (creds: {
      email: string;
      password: string;
    }): Promise<{ data: { user: NeonSession['user'] | null; session: NeonSession | null }; error: NeonError | null }> => {
      try {
        const res = await fetch(`${this.baseUrl}/api/auth/signin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(creds),
        });
        const json = await res.json();
        if (!json.error && json.data?.session) {
          this.writeStoredSession(json.data.session);
          await this.emitAuth('SIGNED_IN', json.data.session);
        }
        return json;
      } catch (err) {
        return {
          data: { user: null, session: null },
          error: { message: err instanceof Error ? err.message : String(err) },
        };
      }
    },

    signUp: async (payload: {
      email: string;
      password: string;
      options?: { data?: Record<string, any> };
    }): Promise<{ data: { user: NeonSession['user'] | null; session: NeonSession | null }; error: NeonError | null }> => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const token = this.getAccessToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`${this.baseUrl}/api/auth/signup`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.error && json.data?.session && this.persistSession) {
          this.writeStoredSession(json.data.session);
          await this.emitAuth('SIGNED_IN', json.data.session);
        }
        return json;
      } catch (err) {
        return {
          data: { user: null, session: null },
          error: { message: err instanceof Error ? err.message : String(err) },
        };
      }
    },

    signOut: async (options?: { scope?: 'local' | 'global' | 'others' }): Promise<{ error: NeonError | null }> => {
      const current = this.inMemorySession ?? (this.persistSession ? this.readStoredSession() : null);
      const token = this.getAccessToken();
      try {
        await fetch(`${this.baseUrl}/api/auth/signout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            scope: options?.scope ?? 'local',
            refresh_token: current?.refresh_token,
          }),
        });
      } catch {
        // ignore network errors on signout
      }
      if (options?.scope !== 'others') {
        this.writeStoredSession(null);
        await this.emitAuth('SIGNED_OUT', null);
      }
      return { error: null };
    },

    updateUser: async (attributes: {
      password?: string;
      data?: Record<string, any>;
    }): Promise<{ data: { user: NeonSession['user'] | null }; error: NeonError | null }> => {
      const token = this.getAccessToken();
      if (!token) {
        return { data: { user: null }, error: { message: 'Authentication required.' } };
      }
      try {
        const res = await fetch(`${this.baseUrl}/api/auth/user`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(attributes),
        });
        return res.json();
      } catch (err) {
        return { data: { user: null }, error: { message: String(err) } };
      }
    },

    adminUpdateUser: async (payload: {
      email?: string;
      previousEmail?: string;
      password?: string;
      role?: string;
      fullName?: string;
      phone?: string;
      departmentCode?: string;
      studentId?: string;
      mentorId?: string;
      batchName?: string;
    }): Promise<{ data: any; error: NeonError | null }> => {
      const send = async (token: string | null) => {
        const res = await fetch(`${this.baseUrl}/api/auth/admin/user`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        return { status: res.status, json };
      };
      try {
        const initialToken = this.getAccessToken();
        let { status, json } = await send(initialToken);
        if (status === 401 || json?.error?.message?.includes('UNAUTHORIZED')) {
          const refreshed = await this.refreshAccessToken();
          if (refreshed && refreshed !== initialToken) {
            ({ json } = await send(refreshed));
          }
        }
        return json;
      } catch (err) {
        return { data: null, error: { message: String(err) } };
      }
    },

    adminDeleteUser: async (payload: {
      email?: string;
      studentId?: string;
      mentorId?: string;
    }): Promise<{ data: any; error: NeonError | null }> => {
      const send = async (token: string | null) => {
        const res = await fetch(`${this.baseUrl}/api/auth/admin/user`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        return { status: res.status, json };
      };
      try {
        const initialToken = this.getAccessToken();
        let { status, json } = await send(initialToken);
        if (status === 401 || json?.error?.message?.includes('UNAUTHORIZED')) {
          const refreshed = await this.refreshAccessToken();
          if (refreshed && refreshed !== initialToken) {
            ({ json } = await send(refreshed));
          }
        }
        return json;
      } catch (err) {
        return { data: null, error: { message: String(err) } };
      }
    },

    resetPasswordForEmail: async (email: string): Promise<{ data: Record<string, never>; error: NeonError | null }> => {
      try {
        const res = await fetch(`${this.baseUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        return res.json();
      } catch (err) {
        return { data: {}, error: { message: String(err) } };
      }
    },

    onAuthStateChange: (callback: AuthListener): { data: { subscription: { unsubscribe: () => void } } } => {
      this.listeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              this.listeners.delete(callback);
            },
          },
        },
      };
    },
  };

  public readonly storage = {
    from: (bucket: string) => ({
      upload: async (
        objectPath: string,
        fileData: Blob | Uint8Array,
        options?: { contentType?: string; upsert?: boolean }
      ): Promise<{ data: { path: string } | null; error: NeonError | null }> => {
        const token = this.getAccessToken();
        if (!token) {
          return { data: null, error: { message: 'Authentication required for storage upload.' } };
        }
        try {
          const bytes =
            fileData instanceof Uint8Array
              ? fileData
              : new Uint8Array(await fileData.arrayBuffer());
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i += 1) {
            binary += String.fromCharCode(bytes[i]);
          }
          const contentBase64 = btoa(binary);

          const res = await fetch(`${this.baseUrl}/api/storage/${encodeURIComponent(bucket)}/upload`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              path: objectPath,
              contentType: options?.contentType ?? 'image/png',
              contentBase64,
            }),
          });
          return res.json();
        } catch (err) {
          return { data: null, error: { message: String(err) } };
        }
      },

      createSignedUrl: async (
        objectPath: string,
        _expiresInSeconds: number
      ): Promise<{ data: { signedUrl: string } | null; error: NeonError | null }> => {
        const encoded = objectPath.split('/').map(encodeURIComponent).join('/');
        return {
          data: { signedUrl: `${this.baseUrl}/api/storage/${encodeURIComponent(bucket)}/${encoded}` },
          error: null,
        };
      },
    }),
  };

  public async refreshAccessToken(): Promise<string | null> {
    if (this.fixedAccessToken) return this.fixedAccessToken;
    if (this.pendingRefresh) return this.pendingRefresh;

    const current = this.inMemorySession ?? (this.persistSession ? this.readStoredSession() : null);
    if (!current?.refresh_token) return null;

    this.pendingRefresh = (async () => {
      try {
        const refreshRes = await fetch(`${this.baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: current.refresh_token }),
        });
        const refreshJson = await refreshRes.json();
        if (refreshJson?.data?.session?.access_token) {
          const updated: NeonSession = {
            ...current,
            ...refreshJson.data.session,
            profile: refreshJson.data.profile ?? refreshJson.data.session.profile ?? current.profile,
          };
          this.writeStoredSession(updated);
          await this.emitAuth('TOKEN_REFRESHED', updated);
          return updated.access_token;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.pendingRefresh = null;
      }
    })();

    return this.pendingRefresh;
  }

  public from<T = any>(table: string): NeonQueryBuilder<T> {
    return new NeonQueryBuilder<T>(
      table,
      this.baseUrl,
      () => this.getAccessToken(),
      () => this.refreshAccessToken()
    );
  }

  public channel(_name: string) {
    const channelObj = {
      on: (_event: string, _filter: Record<string, unknown>, _cb: () => void) => channelObj,
      subscribe: () => channelObj,
      unsubscribe: () => undefined,
    };
    return channelObj;
  }

  public removeChannel(_channel: unknown): Promise<'ok'> {
    return Promise.resolve('ok');
  }

  public async rpc<T = any>(fn: string, params: Record<string, any> = {}): Promise<NeonQueryResponse<T>> {
    try {
      const invoke = async (token: string | null) => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`${this.baseUrl}/api/db/rpc/${encodeURIComponent(fn)}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(params),
        });
        const json = (await res.json()) as NeonQueryResponse<T>;
        return { status: res.status, json };
      };

      const initialToken = this.getTokenSafe();
      let { status, json } = await invoke(initialToken);
      const isAuthErr =
        status === 401 ||
        Boolean(json?.error?.message && json.error.message.includes('UNAUTHORIZED'));

      if (isAuthErr) {
        const refreshed = await this.refreshAccessToken();
        if (refreshed && refreshed !== initialToken) {
          ({ json } = await invoke(refreshed));
        }
      }
      return json;
    } catch (err) {
      return {
        data: null as T,
        error: { message: err instanceof Error ? err.message : String(err) },
      };
    }
  }

  private getTokenSafe(): string | null {
    return this.getAccessToken();
  }
}

let neonInstance: NeonClient | null = null;
let customNeonInstance: any = null;

export function getNeonClient(): NeonClient | null {
  if (customNeonInstance) {
    return customNeonInstance;
  }
  if (!isNeonConfigured) {
    return null;
  }
  if (!neonInstance) {
    neonInstance = new NeonClient();
  }
  return neonInstance;
}

export function setCustomNeonClient(client: any): void {
  customNeonInstance = client;
}

/**
 * Creates a non-persisting client inheriting the current HOD token for account provisioning.
 */
export function createEphemeralNeonClient(): NeonClient | null {
  if (customNeonInstance) {
    return customNeonInstance;
  }
  if (!isNeonConfigured) {
    return null;
  }
  const activeToken = getNeonClient()?.getAccessToken?.() ?? null;
  return new NeonClient({ persistSession: false, accessToken: activeToken });
}

export const neon = isNeonConfigured ? getNeonClient() : null;

// ==============================================================================
// Database Schema Interfaces (Neon Lakebase Postgres)
// ==============================================================================

export interface DbProfile {
  id: string;
  role: 'hod' | 'mentor' | 'student' | 'admin' | 'super_admin' | 'platform_super_admin';
  full_name: string;
  email: string;
  phone?: string | null;
  institution_id?: string | null;
  department_id?: string | null;
  department_code: string;
  student_id?: string | null;
  mentor_id?: string | null;
  account_status?: string | null;
  is_active: boolean;
  must_change_password?: boolean;
  avatar_url?: string | null;
  address?: string | null;
  designation?: string | null;
  bio?: string | null;
  privacy_settings?: Record<string, any> | null;
  created_at: string;
  updated_at?: string;
}

export interface DbHod {
  id: string;
  institution_id?: string;
  hod_id: string;
  name: string;
  email: string;
  phone?: string | null;
  department_code: string;
  created_at?: string;
}

export interface DbMentor {
  id: string;
  profile_id?: string | null;
  institution_id?: string;
  department_id?: string | null;
  department_code?: string | null;
  mentor_id?: string | null;
  employee_id?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  academic_years?: string[] | null;
  capacity?: number;
  max_capacity?: number;
  status: 'active' | 'on_leave' | 'inactive';
  created_at?: string;
  updated_at?: string;
}

export interface DbStudent {
  id: string;
  profile_id?: string | null;
  institution_id?: string;
  department_id?: string | null;
  department_code?: string | null;
  student_id?: string | null;
  register_number?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  academic_year?: string | null;
  company?: string | null;
  mentor_id?: string | null;
  location_id?: string | null;
  internship_start_date?: string | null;
  internship_end_date?: string | null;
  attendance_rate?: number | null;
  geofence_compliance?: number | null;
  risk_level?: string | null;
  status: string;
  account_status?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface DbInstitution {
  id: string;
  code: string;
  name: string;
  short_name?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  website?: string | null;
  status: 'active' | 'suspended' | 'inactive';
  created_at?: string;
  updated_at?: string;
}

export interface DbDepartment {
  id: string;
  institution_id: string;
  code: string;
  name: string;
  description?: string | null;
  hod_id?: string | null;
  contact_email?: string | null;
  status: 'active' | 'inactive';
  created_at?: string;
  updated_at?: string;
}
