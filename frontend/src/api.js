export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('We could not reach the server. Check your connection and try again.');
  }
  let data;
  try { data = await response.json(); } catch { /* Handle a temporarily unavailable proxy. */ }
  if (!response.ok) {
    const error = new Error(data?.error?.message || 'The server is temporarily unavailable. Please try again.');
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}
