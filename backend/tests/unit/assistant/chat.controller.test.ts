import { EventEmitter } from 'node:events';
import { ChatController } from '../../../src/modules/assistant/chat/chat.controller.js';

function setup(writableEnded: boolean) {
  let signal!: AbortSignal;
  let finish!: () => void;
  const service = {
    enabled: true,
    prepare: vi.fn().mockResolvedValue({ id: 'turn' }),
    run: vi.fn((_turn: unknown, _send: unknown, s: AbortSignal) => {
      signal = s;
      return new Promise<void>((resolve) => (finish = resolve));
    }),
  };
  const res: any = Object.assign(new EventEmitter(), {
    writableEnded,
    setHeader: vi.fn(),
    writeHead: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn(() => true),
    end: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  });
  const req: any = { body: { message: 'hi' }, user: { id: 'u1', role: 'tenant' } };
  const controller = new ChatController(service as never);
  return { run: () => controller.chat(req, res), res, service, signal: () => signal, finish: () => finish() };
}

describe('ChatController.status', () => {
  it.each([true, false])('responds 200 { chat: %s } from service.enabled', (enabled) => {
    const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const controller: any = new ChatController({ enabled } as never);
    controller.status({} as never, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ chat: enabled });
  });
});

describe('ChatController.chat', () => {
  it('client close aborts the run', async () => {
    const t = setup(false);
    const p = t.run();
    await vi.waitFor(() => expect(t.service.run).toHaveBeenCalled());
    t.res.emit('close');
    expect(t.signal().aborted).toBe(true);
    t.finish();
    await p;
  });

  it('normal end does not abort', async () => {
    const t = setup(true);
    const p = t.run();
    await vi.waitFor(() => expect(t.service.run).toHaveBeenCalled());
    t.res.emit('close');
    expect(t.signal().aborted).toBe(false);
    t.finish();
    await p;
  });
});
