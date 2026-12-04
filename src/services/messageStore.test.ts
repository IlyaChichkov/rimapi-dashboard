import { messageStore } from './messageStore';
import { sseService } from './sseService';

jest.mock('./sseService', () => {
  const listeners: Record<string, (event: MessageEvent) => void> = {};
  return { sseService: {
    addEventListener: (name: string, handler: (event: MessageEvent) => void) => { listeners[name] = handler; },
    emit: (name: string, payload: unknown) => listeners[name]?.(new MessageEvent(name, { data: JSON.stringify(payload) })),
  } };
});

test('accepts regular message payloads and game_state events', () => {
  (sseService as any).emit('message_received', { message: { text: 'Hello', def: 'PositiveEvent' } });
  expect(messageStore.getMessages()[0]).toMatchObject({ text: 'Hello', tags: ['PositiveEvent'] });
  (sseService as any).emit('game_state', { event_type: 'game_loaded', data: { map_count: 1 } });
  expect(messageStore.getMessages()[0]).toMatchObject({ text: 'game loaded' });
});
