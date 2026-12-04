import React, { useState, useEffect, useCallback, useRef } from 'react';
import RimWorldDashboard from './features/dashboard/Dashboard';
import ApiConfig from './features/api-config/ApiConfig';
import StartGameScreen from './features/api-config/StartGameScreen';
import LoadingScreen from './components/common/LoadingScreen';
import './App.css';
import { ToastContainer } from './components/feedback/ToastContainer';
import { ToastProvider } from './components/feedback/ToastContext';
import { ImageCacheProvider } from './components/context/ImageCacheContext';
import { sseService } from './services/sseService';
import { rimworldApi, setApiBaseUrl } from './services/rimworldApi';
import { AutoRefreshProvider } from './components/context/AutoRefreshContext';

type GameStatus = 'checking' | 'menu' | 'playing' | 'loading' | 'api_error';
const DEFAULT_URL = 'http://localhost:8765/api/v1';

function App() {
  const [apiUrl, setApiUrl] = useState(() => localStorage.getItem('rimworldApiUrl') || DEFAULT_URL);
  const [isConfigured, setIsConfigured] = useState(() => Boolean(localStorage.getItem('rimworldApiUrl')));
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [gameStatus, setGameStatus] = useState<GameStatus>('checking');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const stateRequest = useRef(0);
  const connectionGeneration = useRef(0);
  const loadStartedAt = useRef<number | null>(null);
  const invalidateConnection = useCallback(() => {
    ++stateRequest.current;
    ++connectionGeneration.current;
  }, []);

  const checkGameState = useCallback(async () => {
    const requestId = ++stateRequest.current;
    try {
      const state = await rimworldApi.fetchGameState();
      if (requestId !== stateRequest.current) return;
      if (!state || typeof state.program_state !== 'string') {
        throw new Error('API returned an invalid game state');
      }
      setConnectionError(null);
      if (state.program_state === 'Playing' && state.map_count > 0) {
        loadStartedAt.current = null;
        setActionError(null);
        setGameStatus('playing');
      } else if (loadStartedAt.current !== null && Date.now() - loadStartedAt.current < 120_000) {
        setGameStatus('loading');
      } else {
        if (loadStartedAt.current !== null) {
          loadStartedAt.current = null;
          setActionError('The colony did not finish loading. Check the game for an error or dialog.');
        }
        setGameStatus('menu');
      }
    } catch (error) {
      if (requestId !== stateRequest.current) return;
      setConnectionError(error instanceof Error ? error.message : 'Unable to reach the RimWorld API');
      setGameStatus('api_error');
    }
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    ++connectionGeneration.current;
    setApiBaseUrl(apiUrl);
    sseService.setApiUrl(apiUrl);
    const handleGameStateEvent = () => { void checkGameState(); };
    // Hooks publish game_state; the initial SSE snapshot is named gameState.
    sseService.addEventListener('game_state', handleGameStateEvent);
    sseService.addEventListener('gameState', handleGameStateEvent);
    void checkGameState();
    sseService.connect();
    // Polling also recovers from missed SSE events and temporary API failures.
    const interval = setInterval(() => { void checkGameState(); }, 3000);
    return () => {
      invalidateConnection();
      clearInterval(interval);
      sseService.removeEventListener('game_state', handleGameStateEvent);
      sseService.removeEventListener('gameState', handleGameStateEvent);
      sseService.disconnect();
    };
  }, [apiUrl, isConfigured, connectionAttempt, checkGameState, invalidateConnection]);

  const handleApiUrlChange = (url: string) => {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    invalidateConnection();
    localStorage.setItem('rimworldApiUrl', cleanUrl);
    setApiUrl(cleanUrl);
    setConnectionError(null);
    setActionError(null);
    loadStartedAt.current = null;
    setGameStatus('checking');
    setIsConfigured(true);
    // An explicit retry must reconnect even when the URL has not changed.
    setConnectionAttempt(attempt => attempt + 1);
  };

  const handleResetConfig = () => {
    invalidateConnection();
    loadStartedAt.current = null;
    localStorage.removeItem('rimworldApiUrl');
    sseService.disconnect();
    setIsConfigured(false);
    setConnectionError(null);
  };

  const runGameAction = async (action: () => Promise<void>) => {
    const generation = connectionGeneration.current;
    loadStartedAt.current = Date.now();
    setActionError(null);
    setGameStatus('loading');
    try {
      await action();
      if (generation !== connectionGeneration.current) return;
      void checkGameState();
    } catch (error) {
      // Do not show an old server's action error after a configuration change.
      if (generation !== connectionGeneration.current) return;
      loadStartedAt.current = null;
      setActionError(error instanceof Error ? error.message : 'Unable to load the colony');
      setGameStatus('menu');
    }
  };

  const renderContent = () => {
    if (!isConfigured || gameStatus === 'api_error') {
      return <ApiConfig onApiUrlChange={handleApiUrlChange} currentUrl={apiUrl}
        onResetConfig={handleResetConfig} error={connectionError} />;
    }
    if (gameStatus === 'checking' || gameStatus === 'loading') {
      return <LoadingScreen message={gameStatus === 'loading' ? 'Loading colony...' : 'Connecting to RimWorld...'} />;
    }
    if (gameStatus === 'menu') {
      return <StartGameScreen
        onStartQuickGame={() => { void runGameAction(() => rimworldApi.startGame()); }}
        onLoadGame={name => { if (name.trim()) void runGameAction(() => rimworldApi.loadGame(name.trim())); }}
        onConfigureApi={handleResetConfig} error={actionError} />;
    }
    return (
      <ToastProvider>
        <AutoRefreshProvider>
          <RimWorldDashboard apiUrl={apiUrl} onResetConfig={handleResetConfig} onGameStateChange={checkGameState} />
        </AutoRefreshProvider>
        <ToastContainer />
      </ToastProvider>
    );
  };

  return <ImageCacheProvider><div className="App">{renderContent()}</div></ImageCacheProvider>;
}

export default App;
