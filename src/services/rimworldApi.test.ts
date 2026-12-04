import { fetchRimWorldData, resolveMapId, rimworldApi, setApiBaseUrl } from './rimworldApi';

const reply = (data: unknown, status = 200, errors: string[] = []) => ({
  ok: status < 400, status, statusText: status === 200 ? 'OK' : 'Bad Request',
  text: async () => JSON.stringify({ success: status < 400, data, errors }),
} as Response);

beforeEach(() => {
  setApiBaseUrl('http://localhost:8765/api/v1');
  global.fetch = jest.fn();
});

test('loads saves with a JSON file_name and propagates validation failures', async () => {
  (fetch as jest.Mock).mockResolvedValueOnce(reply(null, 400, ['file_name is required']));
  await expect(rimworldApi.loadGame('My Colony')).rejects.toThrow('file_name is required');
  expect(fetch).toHaveBeenCalledWith('http://localhost:8765/api/v1/game/load', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ file_name: 'My Colony' }),
    headers: { 'Content-Type': 'application/json' },
  }));
});

test('does not request colony endpoints while the game is in the menu', async () => {
  (fetch as jest.Mock).mockResolvedValue(reply({ program_state: 'NotInitialized', map_count: 0 }));
  const data = await fetchRimWorldData();
  expect(data.gameState?.program_state).toBe('NotInitialized');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('loads all data using a real map ID and the list endpoints', async () => {
  (fetch as jest.Mock).mockImplementation(async (url: string) => {
    if (url.endsWith('/game/state')) return reply({ program_state: 'Playing', map_count: 1 });
    if (url.endsWith('/maps')) return reply([{ id: 7, index: 0, is_player_home: true }]);
    if (url.endsWith('/colonists')) return reply([{ id: 10, name: 'Test' }]);
    if (url.endsWith('/colonists/detailed') || url.endsWith('/mods/list')) return reply([]);
    return reply({});
  });
  const data = await fetchRimWorldData();
  expect(data.colonists).toHaveLength(1);
  expect(data.gameState?.map_count).toBe(1);
  const urls = (fetch as jest.Mock).mock.calls.map(([url]) => url as string);
  expect(urls).toContain('http://localhost:8765/api/v1/mods/list');
  expect(urls.filter(url => url.includes('map_id='))).toHaveLength(4);
  expect(urls.filter(url => url.includes('map_id=')).every(url => url.endsWith('map_id=7'))).toBe(true);
  expect(urls.some(url => url.includes('fields=') || url.includes('/mods/info'))).toBe(false);
});

test('resolves map zero correctly and fails clearly when no map exists', async () => {
  expect(await resolveMapId(0)).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
  (fetch as jest.Mock).mockResolvedValue(reply([]));
  await expect(resolveMapId()).rejects.toThrow('No colony map is loaded');
});

test('map widgets resolve map IDs instead of assuming zero', async () => {
  (fetch as jest.Mock).mockImplementation(async (url: string) => reply(url.endsWith('/maps')
    ? [{ id: 9, is_player_home: true }] : {}));
  await rimworldApi.getMapOres();
  await rimworldApi.getFogGrid();
  await rimworldApi.getResourcesStored();
  const urls = (fetch as jest.Mock).mock.calls.map(([url]) => url as string);
  expect(urls.filter(url => url.includes('map_id=')).every(url => url.endsWith('map_id=9'))).toBe(true);
});

test('uses the dev route for stuff colors and surfaces API-level failures', async () => {
  (fetch as jest.Mock).mockResolvedValue(reply(null));
  await rimworldApi.setStuffColor('Steel', '#ffffff');
  expect((fetch as jest.Mock).mock.calls[0][0]).toBe('http://localhost:8765/api/v1/dev/stuff/color');
  (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify({ success: false, errors: ['Rejected'] }) });
  await expect(rimworldApi.setGameSpeed(1)).rejects.toThrow('Rejected');
});
