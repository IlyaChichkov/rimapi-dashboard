class FakeEventSource {
  static CLOSED = 2;
  static OPEN = 1;
  static CONNECTING = 0;
  static instances: FakeEventSource[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  listeners = new Map<string, EventListener>();
  constructor(public url: string) { FakeEventSource.instances.push(this); }
  close() { this.readyState = 2; }
  addEventListener = jest.fn((name: string, handler: EventListener) => this.listeners.set(name, handler));
  removeEventListener = jest.fn((name: string) => this.listeners.delete(name));
}

beforeEach(() => {
  jest.resetModules();
  jest.useFakeTimers();
  FakeEventSource.instances = [];
  Object.defineProperty(window, 'EventSource', { configurable: true, writable: true, value: FakeEventSource });
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

test('delivers events subscribed while connecting, without duplicate handlers', () => {
  const { sseService } = require('./sseService');
  const listener = jest.fn();
  sseService.connect();
  const source = FakeEventSource.instances[0];
  sseService.addEventListener('message_received', listener);
  source.readyState = 1;
  source.onopen?.();
  source.listeners.get('message_received')?.(new MessageEvent('message_received', { data: '{}' }));
  expect(listener).toHaveBeenCalledTimes(1);
  expect(source.addEventListener).toHaveBeenCalledTimes(1);
  sseService.removeEventListener('message_received', listener);
  expect(source.removeEventListener).toHaveBeenCalledTimes(1);
  sseService.disconnect();
});

test('does not reconnect after an explicit disconnect', () => {
  const { sseService } = require('./sseService');
  sseService.connect();
  FakeEventSource.instances[0].onerror?.();
  sseService.disconnect();
  jest.advanceTimersByTime(6000);
  expect(FakeEventSource.instances).toHaveLength(1);
});

test('reconnects after an error and ignores stale callbacks from the old source', () => {
  const { sseService } = require('./sseService');
  const listener = jest.fn();
  sseService.addEventListener('game_state', listener);
  sseService.connect();
  const old = FakeEventSource.instances[0];
  old.onerror?.();
  jest.advanceTimersByTime(5000);
  const current = FakeEventSource.instances[1];
  old.onerror?.();
  expect(sseService.getReadyState()).toBe(0);
  current.listeners.get('game_state')?.(new MessageEvent('game_state', { data: '{}' }));
  expect(listener).toHaveBeenCalledTimes(1);
  sseService.disconnect();
});

export {};

test('an event counter observer cannot prevent delivery of an SSE event', () => {
  const { sseService } = require('./sseService');
  const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
  const listener = jest.fn();
  sseService.addEventCountListener((count: number) => { if (count > 0) throw new Error('Observer failed'); });
  sseService.addEventListener('game_state', listener);
  sseService.connect();
  FakeEventSource.instances[0].listeners.get('game_state')?.(new MessageEvent('game_state', { data: '{}' }));
  expect(listener).toHaveBeenCalledTimes(1);
  expect(errorLog).toHaveBeenCalledTimes(1);
  sseService.disconnect();
  errorLog.mockRestore();
});
