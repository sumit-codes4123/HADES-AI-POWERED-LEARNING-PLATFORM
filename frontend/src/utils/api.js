export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body, signal, onFrame } = {}) {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('Could not reach HADES. Check your connection and try again.');
  }

  if (response.status === 204) return null;
  if (response.ok && onFrame && response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const reader=response.body.getReader(), decoder=new TextDecoder();
    let buffer='', result;
    const accept=line=>{if(!line.trim())return;const frame=JSON.parse(line);if(frame.type==='error')throw new ApiError(frame.message);onFrame(frame);if(frame.type==='done')result=frame;};
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        if(buffer.length>1024*1024)throw new ApiError('Reply is too large.');
        let end;while((end=buffer.indexOf('\n'))>=0){accept(buffer.slice(0,end));buffer=buffer.slice(end+1);}
      }
      buffer+=decoder.decode();if(buffer.trim())accept(buffer);
      if(!result)throw new ApiError('Reply interrupted. Please retry.');
      return result;
    } finally { await reader.cancel().catch(()=>{}); }
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const serverMessage = [data?.message, data?.error?.message, data?.error]
      .find((message) => typeof message === 'string' && message.trim());
    const fallback = response.status >= 500
      ? 'The HADES service is unavailable. Try again in a moment.'
      : response.status === 401
        ? 'Sign in again to continue.'
        : `HADES could not complete this request (HTTP ${response.status}).`;
    throw new ApiError(serverMessage || fallback, response.status);
  }
  if (data === null) throw new ApiError('HADES returned an unexpected response. Try again.');
  return data;
}

export function workspaceFrom(response) {
  const workspace = response?.workspace ?? response;
  if (!workspace || typeof workspace !== 'object' || !('progress' in workspace) || !('plan' in workspace)) {
    throw new ApiError('HADES did not return your workspace. Try again.');
  }
  return workspace;
}

export function webUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
