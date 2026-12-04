import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { rimworldApi } from './services/rimworldApi';
import { sseService } from './services/sseService';

jest.mock('./features/dashboard/Dashboard', () => ({ __esModule: true,
  default: () => require('react').createElement('div', null, 'Loaded colony dashboard') }));
jest.mock('./components/feedback/ToastContainer', () => ({ ToastContainer: () => null }));
jest.mock('./components/feedback/ToastContext', () => ({ ToastProvider: ({ children }: any) => children }));
jest.mock('./components/context/ImageCacheContext', () => ({ ImageCacheProvider: ({ children }: any) => children }));
jest.mock('./components/context/AutoRefreshContext', () => ({ AutoRefreshProvider: ({ children }: any) => children }));
jest.mock('./services/rimworldApi', () => ({ setApiBaseUrl: jest.fn(), rimworldApi: {
  fetchGameState: jest.fn(), startGame: jest.fn(), loadGame: jest.fn(),
} }));
jest.mock('./services/sseService', () => {
  const listeners: Record<string, ((event: MessageEvent) => void)[]> = {};
  return { sseService: {
    connect: jest.fn(), disconnect: jest.fn(), setApiUrl: jest.fn(),
    addEventListener: (name: string, fn: (event: MessageEvent) => void) => { (listeners[name] ||= []).push(fn); },
    removeEventListener: (name: string, fn: (event: MessageEvent) => void) => { listeners[name] = (listeners[name] || []).filter(f => f !== fn); },
    emit: (name: string) => listeners[name]?.forEach(fn => fn(new MessageEvent(name, { data: '{"event_type":"game_loaded"}' }))),
  } };
});

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  localStorage.setItem('rimworldApiUrl', 'http://localhost:8765/api/v1');
  (rimworldApi.fetchGameState as jest.Mock).mockReset();
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200,
    json: async () => ({ success: true, data: { program_state: 'Playing', map_count: 1 } }),
  });
});

test('waits in the main menu and rechecks REST state when a game-loaded SSE arrives', async () => {
  (rimworldApi.fetchGameState as jest.Mock).mockResolvedValue({ program_state: 'NotInitialized', map_count: 0 });
  render(<App />);
  expect(await screen.findByText('Welcome to RimWorld Dashboard')).toBeInTheDocument();
  expect(screen.queryByText('Loaded colony dashboard')).not.toBeInTheDocument();
  (rimworldApi.fetchGameState as jest.Mock).mockResolvedValue({ program_state: 'Playing', map_count: 1 });
  act(() => { (sseService as any).emit('game_state'); });
  expect(await screen.findByText('Loaded colony dashboard')).toBeInTheDocument();
});

test('retrying the same URL after a failed connection reaches the dashboard', async () => {
  (rimworldApi.fetchGameState as jest.Mock).mockRejectedValueOnce(new Error('Connection refused'));
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection refused');
  (rimworldApi.fetchGameState as jest.Mock).mockResolvedValue({ program_state: 'Playing', map_count: 1 });
  fireEvent.click(screen.getByRole('button', { name: 'Default' }));
  expect(await screen.findByText('Loaded colony dashboard')).toBeInTheDocument();
  expect(sseService.connect).toHaveBeenCalledTimes(2);
});

test('shows a save-loading error instead of leaving a permanent loading screen', async () => {
  (rimworldApi.fetchGameState as jest.Mock).mockResolvedValue({ program_state: 'NotInitialized', map_count: 0 });
  (rimworldApi.loadGame as jest.Mock).mockRejectedValue(new Error('Save file not found'));
  render(<App />);
  await screen.findByText('Welcome to RimWorld Dashboard');
  fireEvent.change(screen.getByPlaceholderText('Enter save name'), { target: { value: 'MissingSave' } });
  fireEvent.click(screen.getByRole('button', { name: /Load Game/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save file not found');
  expect(rimworldApi.loadGame).toHaveBeenCalledWith('MissingSave');
});
