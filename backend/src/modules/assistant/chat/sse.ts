import type { Response } from 'express';

/** Opens a server-sent-event stream on `res`; a ping comment every 15 s keeps proxies from closing it. */
export function openSse(res: Response): { send(event: string, data: object): void; close(): void } {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
  return {
    send: (event, data) => void res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
    close: () => clearInterval(ping),
  };
}
