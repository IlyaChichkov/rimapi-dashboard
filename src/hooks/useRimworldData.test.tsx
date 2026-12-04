import { renderHook, waitFor } from '@testing-library/react';
import { useRimWorldData } from './useRimworldData';
import { fetchRimWorldData } from '../services/rimworldApi';

jest.mock('../services/rimworldApi', () => ({ fetchRimWorldData: jest.fn(), setApiBaseUrl: jest.fn() }));

test('keeps resources and other colony data when there are no colonists', async () => {
  const stateChanged = jest.fn();
  (fetchRimWorldData as jest.Mock).mockResolvedValue({
    gameState: { program_state: 'Playing', map_count: 1 }, colonists: [], resources: { total_items: 123 },
  });
  const { result } = renderHook(() => useRimWorldData('http://localhost:8765/api/v1', stateChanged, false, 0));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.data?.resources?.total_items).toBe(123);
  expect(result.current.data?.colonists).toEqual([]);
  expect(stateChanged).not.toHaveBeenCalled();
});
