export const chunk = (delta: object, finish_reason: string | null = null): string =>
  `data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}`;

/** Response whose body is lines.join('\n') + '\n', cut into byte chunks at the splitAt offsets. */
export function sseResponse(lines: string[], opts: { status?: number; splitAt?: number[] } = {}): Response {
  const bytes = new TextEncoder().encode(lines.join('\n') + '\n');
  const cuts = [0, ...(opts.splitAt ?? []), bytes.length];
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < cuts.length - 1; i++) c.enqueue(bytes.slice(cuts[i], cuts[i + 1]));
      c.close();
    },
  });
  return new Response(body, { status: opts.status ?? 200 });
}
