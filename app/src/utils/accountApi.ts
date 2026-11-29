export async function accountRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/accounts/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Local account database is unavailable. Restart the local ERP server.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Account request failed (${response.status})`);
  return data as T;
}
