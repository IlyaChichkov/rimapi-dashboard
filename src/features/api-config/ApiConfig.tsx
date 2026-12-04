// src/components/ApiConfig.tsx
import React, { useState, useEffect } from 'react';
import './ApiConfig.css';

const TESTED_MOD_VERSION = "1.12.0";


interface ApiConfigProps {
  onApiUrlChange: (url: string) => void;
  currentUrl: string;
  onResetConfig?: () => void;
  error?: string | null;
}

const ApiConfig: React.FC<ApiConfigProps> = ({ onApiUrlChange, currentUrl, onResetConfig, error }) => {
  const [inputUrl, setInputUrl] = useState(currentUrl);
  const [connectionError, setConnectionError] = useState<string | null>(error || null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => { setInputUrl(currentUrl); }, [currentUrl]);
  useEffect(() => { setConnectionError(error || null); }, [error]);

  const connect = async (input: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    setIsTesting(true);
    setConnectionError(null);
    try {
      const cleanUrl = input.trim().replace(/\/+$/, '');
      const url = new URL(cleanUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('Use an HTTP or HTTPS API URL');
      }
      const response = await fetch(`${cleanUrl}/game/state`, { cache: 'no-cache', signal: controller.signal });
      const result = await response.json();
      if (!response.ok || !result.success || typeof result.data?.program_state !== 'string') {
        throw new Error(result.errors?.join(', ') || `Invalid API response (HTTP ${response.status})`);
      }
      onApiUrlChange(cleanUrl);
    } catch (error) {
      setConnectionError(error instanceof Error && error.name === 'AbortError'
        ? 'Connection timed out. Check that RimWorld is running with RIMAPI.'
        : error instanceof Error ? error.message : 'Unable to connect to the API');
    } finally {
      clearTimeout(timeout);
      setIsTesting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await connect(inputUrl);
  };

  const handleUseDefault = async () => {
    const defaultUrl = 'http://localhost:8765/api/v1';
    setInputUrl(defaultUrl);
    await connect(defaultUrl);
  };

  const handleQuickConnect = (url: string) => {
    setInputUrl(url);
  };

  return (
    <div className="api-config-screen">
      <div className="ac-content">

        {/* Header Section */}
        <div className="ac-header">
          <div className="ac-icon">📡</div>
          <h1 className="ac-title">RimWorld Dashboard</h1>
          <p className="ac-subtitle">Connect to your local colony</p>
        </div>

        <form onSubmit={handleSubmit} className="ac-form">

          {/* URL Input */}
          <div className="ac-input-group">
            <label htmlFor="api-url" className="ac-label">Server URL</label>
            <input
              id="api-url"
              type="text"
              value={inputUrl}
              onChange={(e) => {
                setInputUrl(e.target.value);
                setConnectionError(null);
              }}
              placeholder="http://localhost:8765/api/v1"
              className={`ac-input ${connectionError ? 'ac-input-error' : ''}`}
              disabled={isTesting}
            />
            {connectionError && (
              <div role="alert" className="ac-error-message">
                {connectionError}
              </div>
            )}
          </div>

          {/* Version Info (Read-Only) */}
          <div className="ac-info-row">
            <span className="ac-info-label">Dashboard Compatibility:</span>
            <span className="ac-version-badge">Tested with RimAPI v{TESTED_MOD_VERSION}</span>
          </div>

          {/* Quick Connect Buttons */}
          <div className="ac-quick-connect">
            <span className="ac-quick-label">Presets:</span>
            <div className="ac-quick-buttons">
              <button type="button" onClick={() => handleQuickConnect('http://localhost:8765/api/v1')} className="ac-quick-btn">
                Localhost
              </button>
              <button type="button" onClick={() => handleQuickConnect('http://127.0.0.1:8765/api/v1')} className="ac-quick-btn">
                127.0.0.1
              </button>
            </div>
          </div>

          {/* Main Actions */}
          <div className="ac-action-buttons">
            <button type="submit" className="ac-btn ac-btn-primary" disabled={isTesting}>
              {isTesting ? 'Connecting...' : 'Connect'}
            </button>
            <button type="button" onClick={handleUseDefault} className="ac-btn ac-btn-secondary" disabled={isTesting}>
              Default
            </button>
          </div>
        </form>

        {/* Setup Guide with Link */}
        <div className="ac-setup-guide">
          <h3 className="ac-guide-title">Setup Instructions</h3>
          <div className="ac-guide-steps">
            <div className="ac-step">
              <span className="ac-step-num">1</span>
              <div className="ac-step-content">
                <p>Download <strong>RIMAPI</strong> mod from GitHub.</p>
                <a
                  href="https://github.com/IlyaChichkov/RIMAPI/tags"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ac-mod-link"
                >
                  📦 View Latest Releases
                </a>
              </div>
            </div>
            <div className="ac-step">
              <span className="ac-step-num">2</span>
              <p>Enable mod in RimWorld & Start a save.</p>
            </div>
            <div className="ac-step">
              <span className="ac-step-num">3</span>
              <p>Enter the URL above (default is usually correct).</p>
            </div>
          </div>
        </div>

        <div className="ac-footer">
          <span className="ac-footer-text">Need help or want to chat?</span>
          <a
            href="https://discord.gg/Css9b9BgnM"
            target="_blank"
            rel="noopener noreferrer"
            className="ac-discord-link"
          >
            <span className="discord-icon">👾</span> Join our Discord
          </a>
        </div>
      </div>
    </div>
  );
};

export default ApiConfig;