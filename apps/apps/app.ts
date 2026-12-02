import type { Answer, Result, Sources, Store } from './app.contract.d.ts';

const site = import.meta.env.CONVEX_SITE_ORIGIN ?? 'https://sandbox-v2-without-sol.disposabl.xyz';
const workspaceKey = 'sandbox.cloud.workspace';
export const grants = 'net.fetch ' + site + '\nsecret.keep ' + workspaceKey;

function workspace(store: Store): string {
  const existing = store.get(workspaceKey);
  if (existing) return existing;
  const token = crypto.randomUUID();
  store.set(workspaceKey, token);
  return token;
}

async function request(operation: string, store: Store, fields: object = {}) {
  return fetch(new URL('/api/sandboxes', site).href, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Exact-Auth': '1' },
    credentials: 'omit',
    redirect: 'error',
    exactTimeout: 8000,
    body: JSON.stringify({ workspace: workspace(store), operation, ...fields }),
  });
}

function isMachine(value: unknown): value is Result<'loadMachines'>[number] {
  if (!value || typeof value !== 'object') return false;
  const { id, name, size, status } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string' &&
    (size === 2 || size === 4 || size === 8) && (status === 'running' || status === 'stopped');
}

const sources: Sources = {
  loadMachines: async (_args, store) => {
    const response = await request('list', store);
    if (!response.ok) throw new Error('Could not load sandboxes');
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || !rows.every(isMachine)) throw new Error('Invalid list response');
    return rows.map(({ id, name, size, status }) => ({ id, name, size, status }));
  },
  changeMachine: async ([operation, id, name, size], store) => {
    const response = await request(operation, store, { id, name, size });
    if (response.status >= 500) throw new Error('Sandbox service unavailable');
    const result = await response.json() as { error: unknown };
    if (response.ok && result.error === '') return { ok: true, error: '' };
    const error = result.error;
    if (error === 'missing' || error === 'duplicate' || error === 'invalid' || error === 'limit') {
      return { ok: false, error };
    }
    throw new Error('Could not update sandbox');
  },
};

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);
