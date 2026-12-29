/* One function for every call to the backend.
   Signing in sets a cookie that JavaScript cannot read, so there is no token
   here and nothing about signing in is ever kept in the browser's storage. */

const trimmed = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

/** Where the backend answers, such as http://localhost:8000. */
export const API_URL = trimmed;

/** Without a backend address the site runs on its own sample company. */
export const SAMPLE = trimmed === '';

export interface FieldError {
  field: string;
  message: string;
}

/** What the backend adds to a refusal. Only `code` is always there. */
export interface Refusal {
  code: string;
  field?: string | null;
  requestId?: string;
  errors?: FieldError[];
  retryAfterSeconds?: number;
  difference?: number;
  problems?: unknown[];
  invoices?: unknown[];
  warnings?: unknown[];
}

/** A refusal. `message` is a finished sentence that can be shown as it is. */
export class ActionError extends Error {
  constructor(
    message: string,
    public status = 409,
    public code = 'conflict',
    public field: string | null = null,
    public data: Refusal = { code }
  ) {
    super(message);
    this.name = 'ActionError';
  }
}

export interface Answer<T> {
  data: T;
  message: string;
}

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** The three refusals that move the whole app somewhere else. */
export type AuthProblem = 'not_signed_in' | 'second_step_needed' | 'second_step_setup_needed';
const AUTH_PROBLEMS: readonly string[] = ['not_signed_in', 'second_step_needed', 'second_step_setup_needed'];

const listeners = new Set<(problem: AuthProblem) => void>();
export const onAuthProblem = (listener: (problem: AuthProblem) => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const refuse = (message: string, status: number, data: Partial<Refusal> | null | undefined): never => {
  const code = data?.code ?? 'server_error';
  if (AUTH_PROBLEMS.includes(code)) listeners.forEach((listener) => listener(code as AuthProblem));
  throw new ActionError(message, status, code, data?.field ?? null, { ...data, code });
};

const once = async <T,>(method: Method, path: string, body: unknown, headers: Record<string, string>): Promise<Answer<T>> => {
  const isForm = body instanceof FormData;
  let answer: Response;
  try {
    answer = await fetch(`${API_URL}/api/v1${path}`, {
      method,
      credentials: 'include',
      headers: { ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ActionError('We could not reach Onboad. Check your connection and try again.', 0, 'offline');
  }
  // A proxy in front of the backend can answer with a web page instead of JSON.
  const text = await answer.text();
  let parsed: { message?: string; data?: unknown } = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    if (answer.ok) throw new ActionError('Onboad sent an answer we could not read. Please try again.', answer.status, 'server_error');
  }
  if (!answer.ok) {
    return refuse(parsed.message ?? 'Something went wrong on our side. Please try again.', answer.status, (parsed.data as Refusal) ?? { code: answer.status === 503 || answer.status === 502 ? 'unavailable' : 'server_error' });
  }
  return { data: parsed.data as T, message: parsed.message ?? '' };
};

/** The answer with its sentence, for when the sentence is shown. */
export const call = async <T,>(method: Method, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> => {
  if (SAMPLE) {
    const { answer } = await import('../../demo/server');
    try {
      return (await answer(method, path, body, headers)) as Answer<T>;
    } catch (error) {
      if (error instanceof ActionError) return refuse(error.message, error.status, { ...error.data, code: error.code, field: error.field });
      throw error;
    }
  }
  // The database sleeps when nobody uses it. Reading again is always safe, so
  // the first page of the day waits for it instead of showing an error.
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await once<T>(method, path, body, headers);
    } catch (error) {
      const asleep = error instanceof ActionError && error.code === 'unavailable';
      if (method !== 'GET' || !asleep || attempt >= 3) throw error;
      await wait(1500 * (attempt + 1));
    }
  }
};

/** Only the useful part of the answer. */
export const send = async <T,>(method: Method, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> =>
  (await call<T>(method, path, body, headers)).data;

/** PDFs and CSV files are ordinary links: the cookie goes with them. */
export const fileUrl = (path: string): string => `${API_URL}/api/v1${path}`;

/** "?a=1&b=2" from the values that are set. */
export const query = (values: Record<string, string | number | null | undefined>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
};

/** Only the fields that differ, so a PATCH sends what changed and nothing else. */
export const changed = <T extends object>(before: Partial<T>, after: Partial<T>): Partial<T> =>
  Object.fromEntries(Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof T]))) as Partial<T>;
