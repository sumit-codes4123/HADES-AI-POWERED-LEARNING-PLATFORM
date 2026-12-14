// NDJSON is shared by the Ollama and internal streaming transports.
export async function* frames(response) {
  if (!response.ok) throw new Error(`Streaming service returned HTTP ${response.status}`);
  const decoder = new TextDecoder();
  let pending = '';
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if(total>8*1024*1024)throw new Error('Streaming response exceeds total size limit');
    pending += decoder.decode(chunk, { stream:true });
    if (pending.length > 1024 * 1024) throw new Error('Streaming response too large');
    let end;
    while ((end = pending.indexOf('\n')) >= 0) {
      const line = pending.slice(0,end).trim(); pending = pending.slice(end+1);
      if (line) yield JSON.parse(line);
    }
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending);
}

export function sendFrame(res, value) {
  if (res.destroyed) return;
  if (!res.headersSent) {
    res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
    res.setHeader('X-Accel-Buffering','no');
    res.flushHeaders();
  }
  res.write(JSON.stringify(value)+'\n');
}
