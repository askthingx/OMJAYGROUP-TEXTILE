import 'server-only';
import { getAccess, type Access } from '@/lib/access';
import { isUuid } from '@/lib/rules';

/**
 * Shared plumbing for the API routes: sign-in, the permission gate and errors. Every route goes
 * through `route`, so "may this person do this" is answered on the server, never only by hidden buttons.
 */

/** Validation and ordering failures are the caller's mistake: 4xx with a plain message. */
export class ApiError extends Error {
  constructor(message: string, public status: 400 | 403 | 404 | 409 | 503 = 400) {
    super(message);
    this.name = 'ApiError';
  }
}

/** A malformed id in a URL is "not found", not a database error. */
export function assertId(id: unknown, what = 'Record'): asserts id is string {
  if (!isUuid(id)) throw new ApiError(`${what} not found`, 404);
}

/** The constraint a unique violation is about, or null for any other error. */
export function uniqueViolation(error: unknown): string | null {
  const found = [error, (error as { cause?: unknown })?.cause]
    .map((e) => e as { code?: string; constraint?: string } | undefined)
    .find((e) => e?.code === '23505');
  return found ? (found.constraint ?? '') : null;
}

/** A form or script on another site must not be able to change anything. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!URL.canParse(origin)) return false;
  const from = new URL(origin).host;
  // A forwarded port while developing, as in next.config.ts.
  const forwarded = process.env.NODE_ENV === 'development' && from.startsWith('localhost:') && Boolean(host?.endsWith('.devtunnels.ms'));
  return from === host || forwarded;
}

/** For the one-time data import only, which the login screen offers: no sign-in, but still refused from other sites. */
export function openRoute(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      if (request.method !== 'GET' && !sameOrigin(request)) return Response.json({ error: 'Access denied' }, { status: 403 });
      return Response.json((await handler(request)) ?? { success: true }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ error: 'Failed' }, { status: 500 });
    }
  };
}

type Call = { request: Request; access: Access; id: string; query: URLSearchParams; body: () => Promise<Record<string, unknown>> };

export function route(gate: (access: Access) => boolean, handler: (call: Call) => Promise<unknown>, status = 200) {
  return async (request: Request, context: { params: Promise<{ id?: string }> }) => {
    try {
      if (request.method !== 'GET' && !sameOrigin(request)) return Response.json({ error: 'Access denied' }, { status: 403 });
      const access = await getAccess();
      if (!access) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      if (!gate(access)) return Response.json({ error: 'Permission required' }, { status: 403 });
      const result = await handler({
        request,
        access,
        id: (await context.params)?.id ?? '',
        query: new URL(request.url).searchParams,
        body: async () => {
          const body: unknown = await request.json().catch(() => null);
          if (!body || typeof body !== 'object') throw new ApiError('Invalid request');
          return body as Record<string, unknown>;
        },
      });
      if (result instanceof Response) return result;
      return Response.json(result ?? { success: true }, { status, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ error: 'Failed' }, { status: 500 });
    }
  };
}
