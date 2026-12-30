'use client';

/**
 * Platform API client.
 *
 * Keeps the fluent `.from().select().eq()...` chains and `.channel()`
 * realtime usage as a convenience shape, but every call goes to the NestJS
 * platform API and its WebSocket gateway.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4105';
const AUTH_URL = process.env.NEXT_PUBLIC_AUTH_URL ?? 'http://127.0.0.1:4100';
const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://127.0.0.1:4105/ws';
const FILES_BASE =
  process.env.NEXT_PUBLIC_FILES_URL ?? 'http://127.0.0.1:19000/pt-task-screenshots';
const FILES_ROOT =
  process.env.NEXT_PUBLIC_FILES_ROOT ?? FILES_BASE.replace(/\/[^/]+$/, '');
const BUCKET_PATHS: Record<string, string> = {
  apks: 'pt-apks',
  avatars: 'pt-avatars',
  'task-screenshots': 'pt-task-screenshots',
  docs: 'pt-task-screenshots',
  assets: 'pt-task-screenshots',
};

export type QueryError = { message: string; code?: string; details?: string; hint?: string };
export type AiRewriteMode = 'improve' | 'rephrase' | 'shorten' | 'fix_grammar';

export interface AiTaskCommand {
  priority: 'low' | 'medium' | 'high' | 'critical' | null;
  type: 'task' | 'bug' | 'story' | 'issue' | null;
  owner: { id: string; full_name: string | null; email: string } | null;
  cc: Array<{ id: string; full_name: string | null; email: string }>;
  ccMode: 'add' | 'replace' | 'remove';
}
/* eslint-disable @typescript-eslint/no-explicit-any -- fluent builder erases row types */
export type QueryResult<T = any> = {
  data: any;
  error: QueryError | null;
  count?: number;
};

type Row = Record<string, unknown>;

// Auth bootstrap must never hang: a stalled request would leave the app
// stuck on the loading skeleton with no redirect to the login page.
const FETCH_TIMEOUT_MS = 10_000;
const timeoutSignal = () => AbortSignal.timeout(FETCH_TIMEOUT_MS);

let tokenCache: { token: string; expiresAt: number } | null = null;
let tokenPending: Promise<string | null> | null = null;

function jwtExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { exp?: number };
    return payload.exp ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

async function getToken(force = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!force && tokenCache && Date.now() < tokenCache.expiresAt) return tokenCache.token;
  if (!force && tokenPending) return tokenPending;

  tokenPending = (async () => {
    try {
      const response = await fetch(`${AUTH_URL}/api/auth/token`, {
        credentials: 'include',
        cache: 'no-store',
        signal: timeoutSignal(),
      });
      if (!response.ok) {
        tokenCache = null;
        return null;
      }
      const data = (await response.json()) as { token?: string };
      if (!data.token) return null;
      const expiry = jwtExpiry(data.token);
      tokenCache = {
        token: data.token,
        expiresAt: expiry > 0 ? Math.min(expiry - 60_000, Date.now() + 5 * 60_000) : Date.now() + 60_000,
      };
      return data.token;
    } catch {
      return null;
    } finally {
      tokenPending = null;
    }
  })();
  return tokenPending;
}

function toError(response: Response, body: unknown): QueryError {
  const payload = body as { error?: { message?: string; code?: string } } | null;
  return {
    message: payload?.error?.message ?? response.statusText ?? 'Request failed',
    code: payload?.error?.code ?? String(response.status),
  };
}

async function apiFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    signal: init.signal ?? timeoutSignal(),
  });
  if (response.status === 401 && retry) {
    const fresh = await getToken(true);
    if (fresh && fresh !== token) return apiFetch(path, init, false);
  }
  return response;
}

const readCache = new Map<string, { at: number; text: string }>();
const READ_CACHE_MS = 1500;

type Filter = { column: string; value: unknown };
type InFilter = { column: string; values: unknown[] };

const RELATION_FK: Record<string, string> = {
  team: 'team_id',
  project: 'project_id',
  version: 'version_id',
  assignee: 'assignee_id',
  reporter: 'reporter_id',
  actor: 'actor_id',
  uploader: 'uploaded_by',
  profile: 'user_id',
  workstream: 'workstream_id',
  milestone: 'milestone_id',
  task_kind: 'task_kind_id',
  template: 'workflow_template_id',
  asset: 'asset_id',
  stakeholder: 'stakeholder_id',
};

type RelationSpec = { alias: string; table: string; fk: string };

function parseRelations(spec?: string): RelationSpec[] {
  if (!spec) return [];
  const relations: RelationSpec[] = [];
  const pattern = /(\w+):(\w+)(?:!(\w+))?\(/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(spec))) {
    const alias = match[1]!;
    const table = match[2]!;
    const fk = match[3] ?? RELATION_FK[alias];
    if (fk) relations.push({ alias, table, fk });
  }
  return relations;
}

const relationCache = new Map<string, { at: number; promise: Promise<Map<string, Row>> }>();

async function loadRelation(table: string): Promise<Map<string, Row>> {
  const now = Date.now();
  const cached = relationCache.get(table);
  if (cached && now - cached.at < 5000) return cached.promise;

  const promise = (async () => {
    const response = await apiFetch(`/api/pt/data/${table}?limit=1000`);
    if (!response.ok) return new Map<string, Row>();
    const rows = (await response.json().catch(() => [])) as Row[];
    return new Map(rows.map((row) => [String(row.id), row]));
  })();
  relationCache.set(table, { at: now, promise });
  void promise.catch(() => relationCache.delete(table));
  return promise;
}

async function hydrateRelations(table: string, data: unknown, spec?: string): Promise<unknown> {
  void table;
  const relations = parseRelations(spec);
  if (relations.length === 0 || !data) return data;
  const rows = (Array.isArray(data) ? data : [data]) as Row[];
  const maps = await Promise.all(relations.map((relation) => loadRelation(relation.table)));
  for (const row of rows) {
    for (let index = 0; index < relations.length; index += 1) {
      const relation = relations[index]!;
      const foreignKey = row[relation.fk];
      row[relation.alias] =
        foreignKey === null || foreignKey === undefined ? null : maps[index]!.get(String(foreignKey)) ?? null;
    }
  }
  return data;
}

class QueryBuilder<T = any> implements PromiseLike<QueryResult<T>> {
  declare readonly __rowType?: T;
  private eqs: Filter[] = [];
  private neqs: Filter[] = [];
  private ins: InFilter[] = [];
  private ilikes: Array<{ column: string; pattern: string }> = [];
  private orderBy?: { column: string; ascending: boolean };
  private limitCount?: number;
  private singleMode?: 'true' | 'maybe';
  private countMode = false;
  private headMode = false;
  private selectSpec?: string;
  private action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private payload?: unknown;
  private rangeFrom?: number;
  private rangeTo?: number;
  private offsetCount?: number;

  constructor(private readonly table: string) {}

  select(columns?: string, options?: { count?: string; head?: boolean }) {
    if (columns) this.selectSpec = columns;
    if (options?.count === 'exact') this.countMode = true;
    if (options?.head) this.headMode = true;
    return this;
  }

  ilike(column: string, pattern: string) {
    this.ilikes.push({ column, pattern: pattern.replace(/%/g, '') });
    return this;
  }

  /** Supports one or more comma-separated `column.ilike.pattern` expressions. */
  or(expression: string) {
    for (const part of expression.split(',')) {
      const match = part.trim().match(/^([\w.]+)\.ilike\.(.+)$/);
      if (match) this.ilikes.push({ column: match[1]!, pattern: match[2]!.replace(/%/g, '') });
    }
    return this;
  }

  eq(column: string, value: unknown) {
    this.eqs.push({ column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.neqs.push({ column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.ins.push({ column, values });
    return this;
  }

  is(column: string, value: unknown) {
    if (value === null) this.eqs.push({ column, value: null });
    return this;
  }

  not(column: string, operator: string, value: unknown) {
    if (operator === 'is' && value === null) this.neqs.push({ column, value: null });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderBy = { column, ascending: options?.ascending ?? true };
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    this.offsetCount = from;
    this.limitCount = to - from + 1;
    return this;
  }

  single() {
    this.singleMode = 'true';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybe';
    return this;
  }

  insert(value: unknown) {
    this.action = 'insert';
    this.payload = value;
    return this;
  }

  upsert(value: unknown, _options?: { onConflict?: string }) {
    this.action = 'upsert';
    this.payload = value;
    return this;
  }

  update(value: unknown) {
    this.action = 'update';
    this.payload = value;
    return this;
  }

  delete() {
    this.action = 'delete';
    return this;
  }

  private queryString(): string {
    const params = new URLSearchParams();
    const eqs: string[] = [];
    for (const filter of this.eqs) {
      if (filter.value === null) eqs.push(`${filter.column}:`);
      else eqs.push(`${filter.column}:${String(filter.value)}`);
    }
    if (eqs.length) params.set('eq', eqs.join(','));
    if (this.neqs.length) {
      params.set('neq', this.neqs.map((filter) => `${filter.column}:${String(filter.value)}`).join(','));
    }
    if (this.ins.length) {
      params.set('in', this.ins.map((filter) => `${filter.column}:${filter.values.map(String).join('|')}`).join(','));
    }
    if (this.ilikes.length) {
      params.set('ilike', this.ilikes.map((filter) => `${filter.column}:${filter.pattern}`).join(','));
    }
    if (this.orderBy) params.set('order', `${this.orderBy.column}:${this.orderBy.ascending ? 'asc' : 'desc'}`);
    if (this.limitCount) params.set('limit', String(this.limitCount));
    if (this.offsetCount) params.set('offset', String(this.offsetCount));
    if (this.singleMode) params.set('single', this.singleMode);
    if (this.countMode) params.set('count', 'true');
    if (this.headMode) params.set('head', 'true');
    return params.toString();
  }

  async execute(): Promise<QueryResult<T>> {
    try {
      const query = this.queryString();
      const withQuery = query ? `?${query}` : '';

      if (this.action === 'select') {
        const cacheKey = `${this.table}${withQuery}`;
        const now = Date.now();
        const cached = readCache.get(cacheKey);
        const isCount = this.countMode && this.headMode;
        if (!isCount && cached && now - cached.at < READ_CACHE_MS) {
          const body = JSON.parse(cached.text) as unknown;
          if (this.countMode && this.headMode) {
            return { data: null, error: null, count: Number(body) };
          }
          const hydrated = await hydrateRelations(this.table, body, this.selectSpec);
          return { data: hydrated as T, error: null };
        }
        const response = await apiFetch(`/api/pt/data/${this.table}${withQuery}`);
        const text = await response.text().catch(() => '');
        const body = text ? JSON.parse(text) : null;
        if (!response.ok) return { data: null, error: toError(response, body) };
        readCache.set(cacheKey, { at: now, text });
        if (this.countMode && this.headMode) {
          return { data: null, error: null, count: Number(body) };
        }
        const hydrated = await hydrateRelations(this.table, body, this.selectSpec);
        return { data: hydrated as T, error: null };
      }

      readCache.clear();
      if (this.action === 'insert') {
        const response = await apiFetch(`/api/pt/data/${this.table}`, {
          method: 'POST',
          body: JSON.stringify(this.payload),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) return { data: null, error: toError(response, body) };
        return { data: body as T, error: null };
      }

      readCache.clear();
      if (this.action === 'upsert') {
        const response = await apiFetch(`/api/pt/data/${this.table}/upsert`, {
          method: 'POST',
          body: JSON.stringify({ value: this.payload }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) return { data: null, error: toError(response, body) };
        return { data: body as T, error: null };
      }

      readCache.clear();
      if (this.action === 'update') {
        const response = await apiFetch(`/api/pt/data/${this.table}${withQuery}`, {
          method: 'PATCH',
          body: JSON.stringify(this.payload),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) return { data: null, error: toError(response, body) };
        return { data: body as T, error: null };
      }

      readCache.clear();
      const response = await apiFetch(`/api/pt/data/${this.table}${withQuery}`, { method: 'DELETE' });
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return { data: body as T, error: null };
    } catch (error) {
      return { data: null, error: { message: error instanceof Error ? error.message : 'Network error' } };
    }
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

type RealtimeHandler = (payload: { new: Row; old: Row; eventType: string }) => void;

type ChannelSubscription = {
  kind: 'postgres_changes';
  table: string;
  event: string;
  filter?: string;
  handler: RealtimeHandler;
};

class Channel {
  private subscriptions: ChannelSubscription[] = [];
  private socket: WebSocket | null = null;
  private topics = new Set<string>();
  private closed = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly name: string) {}

  on(
    kind: 'postgres_changes',
    options: { event: string; schema?: string; table: string; filter?: string },
    handler: RealtimeHandler,
  ) {
    this.subscriptions.push({ kind, table: options.table, event: options.event, filter: options.filter, handler });
    return this;
  }

  subscribe(): this {
    void this.connect();
    return this;
  }

  private topicFor(subscription: ChannelSubscription): string | null {
    if (subscription.table === 'comment_reactions') {
      return `reactions:${this.name.split(':')[1] ?? ''}`;
    }
    if (subscription.table === 'comments') {
      return this.name.startsWith('comments:') ? this.name : null;
    }
    if (subscription.table === 'notifications') {
      const filter = subscription.filter ?? '';
      const match = filter.match(/^user_id=eq\.(.+)$/);
      if (match?.[1]) return `notifications:${match[1]}`;
      return this.name.startsWith('notifications:') ? this.name : null;
    }
    return null;
  }

  private async connect(): Promise<void> {
    if (this.closed) return;
    const token = await getToken();
    if (!token) {
      this.retry = setTimeout(() => void this.connect(), 3000);
      return;
    }

    const socket = new WebSocket(WS_URL);
    this.socket = socket;

    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'auth', token }));
    });

    socket.addEventListener('message', (event) => {
      let message: Row;
      try {
        message = JSON.parse(String(event.data)) as Row;
      } catch {
        return;
      }
      if (message.type === 'ready') {
        const topics = [...new Set(this.subscriptions.map((sub) => this.topicFor(sub)).filter(Boolean))] as string[];
        for (const topic of topics) {
          this.topics.add(topic);
          socket.send(JSON.stringify({ type: 'subscribe', topics: [topic] }));
        }
        return;
      }
      this.dispatch(message);
    });

    socket.addEventListener('close', () => {
      if (this.closed) return;
      this.retry = setTimeout(() => void this.connect(), 2500);
    });
  }

  private dispatch(message: Row): void {
    const topic = String(message.topic ?? '');
    for (const subscription of this.subscriptions) {
      if (this.topicFor(subscription) !== topic) continue;
      if (message.type === 'comment.created' && subscription.event === 'INSERT') {
        subscription.handler({ new: message.comment as Row, old: {}, eventType: 'INSERT' });
      }
      if (message.type === 'comment.deleted' && subscription.event === 'DELETE') {
        subscription.handler({ new: {}, old: { id: message.commentId } as Row, eventType: 'DELETE' });
      }
      if (message.type === 'reaction.added' && subscription.event === 'INSERT') {
        subscription.handler({ new: message.reaction as Row, old: {}, eventType: 'INSERT' });
      }
      if (message.type === 'reaction.removed' && subscription.event === 'DELETE') {
        subscription.handler({
          new: {},
          old: { id: message.reactionId, comment_id: message.commentId, user_id: message.userId, emoji: message.emoji } as Row,
          eventType: 'DELETE',
        });
      }
      if (message.type === 'notification.created' && subscription.event === 'INSERT') {
        subscription.handler({ new: message.notification as Row, old: {}, eventType: 'INSERT' });
      }
      if (message.type === 'notification.updated' && subscription.event === 'UPDATE') {
        subscription.handler({ new: message.notification as Row, old: {}, eventType: 'UPDATE' });
      }
      if (message.type === 'notification.deleted' && subscription.event === 'DELETE') {
        subscription.handler({ new: {}, old: message.notification as Row, eventType: 'DELETE' });
      }
    }
  }

  unsubscribe(): this {
    this.close();
    return this;
  }

  close(): void {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    this.socket?.close();
    this.socket = null;
  }
}

const channels = new Set<Channel>();

type SessionUser = {
  id: string;
  email: string;
  user_metadata: Record<string, unknown>;
  app_metadata: { role: string };
  aud: string;
  role: string;
  created_at: string;
  image: unknown;
  name: string;
};

type SessionValue = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: SessionUser;
};

let sessionCache: { at: number; value: SessionValue | null } | null = null;
const SESSION_CACHE_MS = 3000;

async function fetchSession(force = false): Promise<SessionValue | null> {
  if (!force && sessionCache && Date.now() - sessionCache.at < SESSION_CACHE_MS) {
    return sessionCache.value;
  }
  try {
    const response = await fetch(`${AUTH_URL}/api/auth/get-session`, {
      credentials: 'include',
      cache: 'no-store',
      signal: timeoutSignal(),
    });
    if (!response.ok) {
      sessionCache = { at: Date.now(), value: null };
      return null;
    }
    const body = (await response.json()) as { session?: Row; user?: Row } | null;
    if (!body?.session || !body.user) {
      sessionCache = { at: Date.now(), value: null };
      return null;
    }

    const token = (await getToken()) ?? '';
    const user: SessionUser = {
      id: String(body.user.id),
      email: String(body.user.email ?? ''),
      user_metadata: {
        full_name: body.user.name,
        name: body.user.name,
        avatar_url: body.user.image,
        picture: body.user.image,
      },
      app_metadata: { role: (body.user as { role?: string }).role ?? 'user' },
      aud: 'authenticated',
      role: String((body.user as { role?: string }).role ?? 'authenticated'),
      created_at: String(body.user.createdAt ?? new Date().toISOString()),
      image: body.user.image ?? null,
      name: String(body.user.name ?? ''),
    };
    const value: SessionValue = {
      access_token: token,
      refresh_token: '',
      expires_at: new Date(String(body.session.expiresAt ?? Date.now())).getTime() / 1000,
      user,
    };
    sessionCache = { at: Date.now(), value };
    return value;
  } catch {
    sessionCache = { at: Date.now(), value: null };
    return null;
  }
}

type AuthListener = (event: string, session: SessionValue | null) => void;
const listeners = new Set<AuthListener>();

function notify(event: string, session: SessionValue | null) {
  sessionCache = null;
  if (event === 'SIGNED_OUT') tokenCache = null;
  for (const listener of listeners) listener(event, session);
}

export const platform = {
  from<T = Row>(table: string): QueryBuilder<T> {
    return new QueryBuilder<T>(table);
  },

  permissions: {
    async forScope(input: {
      scope: 'platform' | 'team' | 'project' | 'workstream';
      id?: string;
    }): Promise<{ data: string[]; error: QueryError | null }> {
      const params = new URLSearchParams({ scope: input.scope });
      if (input.id) params.set('id', input.id);
      const response = await apiFetch(`/api/pt/me/permissions?${params.toString()}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: [], error: toError(response, body) };
      return {
        data: (body as { permissions?: string[] } | null)?.permissions ?? [],
        error: null,
      };
    },
  },

  commentAuthors: {
    async forTask(taskId: string): Promise<{
      data: Array<{ id: string; full_name: string | null; avatar_url: string | null }>;
      error: QueryError | null;
    }> {
      const response = await apiFetch(
        `/api/pt/tasks/${encodeURIComponent(taskId)}/comment-authors`
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: [], error: toError(response, body) };
      return {
        data:
          (body as {
            authors?: Array<{ id: string; full_name: string | null; avatar_url: string | null }>;
          } | null)?.authors ?? [],
        error: null,
      };
    },
  },

  tasks: {
    async moveProject(
      taskId: string,
      projectId: string
    ): Promise<{ data: { movedCount?: number; targetProject?: { id: string; name: string } } | null; error: QueryError | null }> {
      const response = await apiFetch(
        `/api/pt/tasks/${encodeURIComponent(taskId)}/move-project`,
        {
          method: 'POST',
          body: JSON.stringify({ projectId }),
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return {
        data: body as {
          movedCount?: number;
          targetProject?: { id: string; name: string };
        },
        error: null,
      };
    },
  },

  comments: {
    async moveThread(
      commentId: string,
      input: {
        targetTaskId: string;
        removeOriginal: boolean;
        rootMessage?: string;
        rootImagePath?: string | null;
        rootFileType?: string | null;
        rootFileName?: string | null;
      }
    ): Promise<{
      data: { rootCommentId?: string; movedCount?: number } | null;
      error: QueryError | null;
    }> {
      const response = await apiFetch(
        `/api/pt/comments/${encodeURIComponent(commentId)}/move-to-subtask`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return { data: body as { rootCommentId?: string; movedCount?: number }, error: null };
    },
  },

  ai: {
    async rewrite(input: {
      text: string;
      mode: AiRewriteMode;
      taskId?: string;
      projectId?: string;
    }): Promise<{ data: { text: string } | null; error: QueryError | null }> {
      const response = await apiFetch('/api/pt/ai/rewrite', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(25_000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return { data: body as { text: string }, error: null };
    },

    async parseTaskCommand(input: {
      text: string;
      taskId: string;
    }): Promise<{ data: AiTaskCommand | null; error: QueryError | null }> {
      const response = await apiFetch('/api/pt/ai/task-command', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(25_000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return { data: body as AiTaskCommand, error: null };
    },

    async transcribe(
      audio: Blob,
      options?: { language?: string }
    ): Promise<{ data: { text: string } | null; error: QueryError | null }> {
      const headers: Record<string, string> = {
        'content-type': audio.type || 'audio/webm',
      };
      if (options?.language) headers['x-audio-language'] = options.language;
      const response = await apiFetch('/api/pt/ai/transcribe', {
        method: 'POST',
        headers,
        body: audio,
        signal: AbortSignal.timeout(45_000),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) return { data: null, error: toError(response, body) };
      return { data: body as { text: string }, error: null };
    },
  },

  channel(name: string): Channel {
    const channel = new Channel(name);
    channels.add(channel);
    return channel;
  },

  removeChannel(channel: Channel): void {
    channel.close();
    channels.delete(channel);
  },

  auth: {
    async getUser(_jwt?: string) {
      const session = await fetchSession();
      return { data: { user: session?.user ?? null }, error: null };
    },

    async getSession(): Promise<{ data: { session: Awaited<ReturnType<typeof fetchSession>> }; error: QueryError | null }> {
      const session = await fetchSession();
      return { data: { session }, error: null };
    },

    onAuthStateChange(handler: AuthListener) {
      listeners.add(handler);
      void fetchSession().then((session) => handler(session ? 'SIGNED_IN' : 'SIGNED_OUT', session));
      return { data: { subscription: { unsubscribe: () => listeners.delete(handler) } } };
    },

    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const response = await fetch(`${AUTH_URL}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        return { data: { user: null, session: null }, error: { message: body?.message ?? 'Invalid credentials' } };
      }
      tokenCache = null;
      const session = await fetchSession();
      notify('SIGNED_IN', session);
      return { data: { user: session?.user ?? null, session }, error: null };
    },

    async signUp({ email, password, options }: { email: string; password: string; options?: { data?: Record<string, unknown> } }) {
      const name = String(options?.data?.full_name ?? options?.data?.name ?? email.split('@')[0]);
      const response = await fetch(`${AUTH_URL}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password, name }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        return { data: { user: null, session: null }, error: { message: body?.message ?? 'Could not sign up' } };
      }
      tokenCache = null;
      const session = await fetchSession();
      notify('SIGNED_IN', session);
      return { data: { user: session?.user ?? null, session }, error: null };
    },

    async signInWithOAuth({ provider, options }: { provider: string; options?: { redirectTo?: string } }) {
      const callbackURL = options?.redirectTo ?? `${window.location.origin}/auth/callback`;
      const errorCallbackURL = `${window.location.origin}/login?error=auth`;
      const response = await fetch(`${AUTH_URL}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ provider, callbackURL, errorCallbackURL }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        return { data: null, error: { message: body?.message ?? 'OAuth unavailable' } };
      }
      const data = (await response.json()) as { url?: string };
      if (data.url) window.location.href = data.url;
      return { data: null, error: null };
    },

    async signInWithIdToken(idToken: string) {
      const response = await fetch(`${AUTH_URL}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ provider: 'google', idToken: { token: idToken } }),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        return { data: null, error: { message: body?.message ?? 'Google sign-in failed' } };
      }
      tokenCache = null;
      const session = await fetchSession();
      notify('SIGNED_IN', session);
      return { data: { session, user: session?.user ?? null }, error: null };
    },

    async signOut() {
      await fetch(`${AUTH_URL}/api/auth/sign-out`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      }).catch(() => undefined);
      tokenCache = null;
      notify('SIGNED_OUT', null);
      return { error: null };
    },

    async resetPasswordForEmail(email: string, options?: { redirectTo?: string }) {
      const response = await fetch(`${AUTH_URL}/api/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, redirectTo: options?.redirectTo }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
        const message =
          body?.code === 'RESET_PASSWORD_DISABLED'
            ? 'Password reset is not available right now. Please contact an administrator.'
            : body?.message ?? 'Could not send reset email';
        return { data: null, error: { message } };
      }
      return { data: {}, error: null };
    },

    async resetPassword({ token, newPassword }: { token: string; newPassword: string }) {
      const response = await fetch(`${AUTH_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ token, newPassword }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
        const message =
          body?.code === 'INVALID_TOKEN'
            ? 'This reset link is invalid or has expired. Please request a new one.'
            : body?.message ?? 'Could not reset password';
        return { data: null, error: { message } };
      }
      return { data: {}, error: null };
    },

    admin: {
      async createUser(input: { email: string; password?: string; email_confirm?: boolean; user_metadata?: Record<string, unknown> }) {
        const token = await getToken();
        const response = await fetch(`${AUTH_URL}/admin/users`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            email: input.email,
            password: input.password,
            name: String(input.user_metadata?.full_name ?? input.email.split('@')[0]),
          }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) return { data: { user: null }, error: toError(response, body) };
        return { data: body, error: null };
      },
      async listUsers() {
        const token = await getToken();
        const response = await fetch(`${AUTH_URL}/admin/users`, {
          headers: token ? { authorization: `Bearer ${token}` } : {},
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) return { data: { users: [] }, error: toError(response, body) };
        return { data: body, error: null };
      },
    },
  },

  storage: {
    from(bucket: string) {
      return {
        getPublicUrl(objectPath: string) {
          const bucketPath = BUCKET_PATHS[bucket] ?? bucket;
          return {
            data: {
              publicUrl: `${FILES_ROOT}/${bucketPath}/${objectPath.replace(/^\/+/, '')}`,
            },
          };
        },
        async upload(objectPath: string, file: File | Blob | Buffer, options?: { contentType?: string; upsert?: boolean; cacheControl?: string }) {
          const token = await getToken();
          if (!token) return { data: null, error: { message: 'Not signed in' } };
          const contentType = options?.contentType ?? (file as File).type ?? 'application/octet-stream';
          const presignRes = await fetch(`${API_URL}/api/pt/uploads/presign`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
            body: JSON.stringify({
              bucket,
              objectPath,
              fileName: objectPath.split('/').pop() ?? 'file',
              contentType,
            }),
          });
          if (!presignRes.ok) return { data: null, error: { message: 'Could not prepare upload' } };
          const presign = (await presignRes.json()) as { uploadUrl: string; objectKey: string; headers: Record<string, string> };
          const put = await fetch(presign.uploadUrl, {
            method: 'PUT',
            headers: { ...presign.headers, 'content-type': contentType },
            body: file,
          });
          if (!put.ok) return { data: null, error: { message: 'Upload failed' } };
          return { data: { path: presign.objectKey }, error: null };
        },
        async remove(paths: string[]) {
          const token = await getToken();
          if (!token) return { data: null, error: { message: 'Not signed in' } };
          for (const objectKey of paths) {
            await fetch(`${API_URL}/api/pt/uploads/remove`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
              body: JSON.stringify({ bucket, objectKey }),
            }).catch(() => undefined);
          }
          return { data: {}, error: null };
        },
        async list(prefix?: string) {
          const token = await getToken();
          if (!token) return { data: [], error: null };
          const params = new URLSearchParams({ bucket });
          if (prefix) params.set('prefix', prefix);
          const response = await fetch(`${API_URL}/api/pt/uploads/list?${params.toString()}`, {
            headers: { authorization: `Bearer ${token}` },
          });
          if (!response.ok) return { data: [], error: null };
          const body = (await response.json()) as { files?: Array<{ name: string; size: number }> };
          return { data: body.files ?? [], error: null };
        },
        async download(objectPath: string) {
          const token = await getToken();
          if (!token) return { data: null, error: { message: 'Not signed in' } };
          const response = await fetch(`${API_URL}/api/uploads/object?key=${encodeURIComponent(objectPath)}`, {
            headers: { authorization: `Bearer ${token}` },
          });
          if (!response.ok) return { data: null, error: { message: 'Not found' } };
          const { url } = (await response.json()) as { url: string };
          const file = await fetch(url);
          return { data: await file.blob(), error: null };
        },
      };
    },
  },

  removeAllChannels(): void {
    for (const channel of channels) channel.close();
    channels.clear();
  },
};

export type PlatformClient = typeof platform;
export type User = NonNullable<Awaited<ReturnType<typeof fetchSession>>>['user'];
export type Session = NonNullable<Awaited<ReturnType<typeof fetchSession>>>;
