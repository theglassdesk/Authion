"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/lib/store';
import { AIProvider } from '@/lib/types';
import { X, Sparkles, Key, Server, Cpu, CheckCircle2, AlertCircle, ShieldCheck, RefreshCw } from 'lucide-react';

interface AISettingsModalProps {
  onClose: () => void;
}

export function AISettingsModal({ onClose }: { onClose: () => void }) {
  const { aiSettings, setAiSettings } = useAppStore();
  const [provider, setProvider] = useState<AIProvider>(aiSettings.provider || 'Google');
  const [model, setModel] = useState(aiSettings.model || 'gemini-2.5-flash');
  const [apiKey, setApiKey] = useState(aiSettings.apiKey || '');
  const [localEndpoint, setLocalEndpoint] = useState(aiSettings.localEndpoint || 'http://localhost:11434');
  const [testStatus, setTestStatus] = useState<{ loading: boolean; success?: boolean; message?: string }>({ loading: false });
  const [envConfigured, setEnvConfigured] = useState<Partial<Record<AIProvider, boolean>>>({});
  const [isRefreshingLocal, setIsRefreshingLocal] = useState(false);

  useEffect(() => {
    fetch('/api/ai')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.configuredProviders) {
          setEnvConfigured(data.configuredProviders);
        }
      })
      .catch(() => {});
  }, []);
  const [openRouterModels, setOpenRouterModels] = useState<{ id: string; name?: string }[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const cached = localStorage.getItem('authion_openrouter_models');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [localModels, setLocalModels] = useState<{ id: string; name?: string }[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const cached = localStorage.getItem('authion_local_models');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  const providerModels: Record<AIProvider, string[]> = {
    Google: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    OpenAI: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo'],
    OpenRouter:
      openRouterModels.length > 0
        ? openRouterModels.map((m) => m.id)
        : ['anthropic/claude-sonnet-4', 'openai/gpt-4o', 'google/gemini-2.5-flash', 'deepseek/deepseek-r1'],
    Local:
      localModels.length > 0
        ? localModels.map((m) => m.id)
        : ['llama3', 'mistral', 'qwen2.5', 'phi3'],
  };

  const refreshLocalModels = useCallback(
    async (endpointOverride?: string, silent = false) => {
      const targetEndpoint = endpointOverride ?? localEndpoint;
      setIsRefreshingLocal(true);
      if (!silent) {
        setTestStatus({ loading: true });
      }
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'listModels',
            provider: 'Local',
            localEndpoint: targetEndpoint,
          }),
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.models)) {
          setLocalModels(data.models);
          try {
            localStorage.setItem('authion_local_models', JSON.stringify(data.models));
          } catch {
            // Ignore storage quota errors
          }
          if (data.models.length > 0) {
            setModel((currentModel) =>
              data.models.some((m: { id: string }) => m.id === currentModel)
                ? currentModel
                : data.models[0].id
            );
          }
          if (!silent) {
            const backendName = data.backend || 'local LLM server';
            const count = data.models.length;
            setTestStatus({
              loading: false,
              success: true,
              message:
                count > 0
                  ? `Connected to ${backendName}! Loaded ${count} installed ${count === 1 ? 'model' : 'models'}.`
                  : `Connected to ${backendName}, but no models were found. Load or pull a model first.`,
            });
          }
        } else if (!silent) {
          setTestStatus({
            loading: false,
            success: false,
            message: data.error || `Could not reach ${targetEndpoint}.`,
          });
        }
      } catch (err: any) {
        if (!silent) {
          setTestStatus({
            loading: false,
            success: false,
            message: err.message || `Could not reach ${targetEndpoint}.`,
          });
        }
      } finally {
        setIsRefreshingLocal(false);
      }
    },
    [localEndpoint]
  );

  // Auto-discover local models when opening the modal with Local selected
  useEffect(() => {
    if (provider === 'Local') {
      refreshLocalModels(localEndpoint, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  const handleProviderChange = (newProvider: AIProvider) => {
    setProvider(newProvider);
    setModel(providerModels[newProvider][0]);
    setTestStatus({ loading: false });
  };

  const handleSelectLocalPreset = (presetUrl: string) => {
    setLocalEndpoint(presetUrl);
    refreshLocalModels(presetUrl, false);
  };

  const handleSave = () => {
    setAiSettings({
      provider,
      model,
      apiKey,
      localEndpoint,
    });
    onClose();
  };

  const handleTestConnection = async () => {
    if (provider === 'Local') {
      await refreshLocalModels(localEndpoint, false);
      return;
    }

    setTestStatus({ loading: true });
    try {
      if (provider === 'OpenRouter') {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'listModels',
            provider: 'OpenRouter',
            apiKey: apiKey || undefined,
          }),
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.models) && data.models.length > 0) {
          setOpenRouterModels(data.models);
          try {
            localStorage.setItem('authion_openrouter_models', JSON.stringify(data.models));
          } catch {
            // Ignore storage quota errors
          }
          const isCurrentValid = data.models.some((m: { id: string }) => m.id === model);
          if (!isCurrentValid) {
            setModel(data.models[0].id);
          }
          setTestStatus({
            loading: false,
            success: true,
            message: `Connected! Loaded ${data.models.length} OpenRouter models (newest first).`,
          });
        } else {
          setTestStatus({ loading: false, success: false, message: data.error || 'Connection test failed.' });
        }
      } else {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Say "Connection successful" in two words.',
            model,
            provider,
            apiKey: apiKey || undefined,
          }),
        });
        const data = await res.json();
        if (res.ok && data.text) {
          setTestStatus({ loading: false, success: true, message: 'AI Connection verified successfully!' });
        } else {
          setTestStatus({ loading: false, success: false, message: data.error || 'Connection test failed.' });
        }
      }
    } catch (err: any) {
      setTestStatus({ loading: false, success: false, message: err.message || 'Connection failed' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-lg border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">AI Privacy & Engine Settings</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Configure your local or cloud LLM provider</p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto max-h-[70vh]">
          {/* Provider Selector Tabs */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-2">
              Select Provider
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['Google', 'OpenAI', 'OpenRouter', 'Local'] as AIProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all text-center flex flex-col items-center justify-center space-y-1 cursor-pointer ${
                    provider === p
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-500 shadow-2xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
                  }`}
                >
                  {p === 'Local' && <Cpu className="w-4 h-4" />}
                  {p === 'Google' && <Sparkles className="w-4 h-4" />}
                  {p === 'OpenAI' && <Key className="w-4 h-4" />}
                  {p === 'OpenRouter' && <Server className="w-4 h-4" />}
                  <span>{p}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Local Provider Info */}
          {provider === 'Local' ? (
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-300 flex items-start space-x-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong>Local-First & Enhanced Privacy:</strong> Prompts are processed strictly on your computer (via Ollama or LM Studio). No text leaves your machine.
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-xs text-slate-600 dark:text-slate-300">
              Cloud models allow high-intelligence reasoning and outlines with your private API credentials or default environment key.
            </div>
          )}

          {/* Model Selection */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Model Name / Identifier
              </label>
              {provider === 'Local' && (
                <button
                  type="button"
                  onClick={() => refreshLocalModels(localEndpoint, false)}
                  disabled={isRefreshingLocal}
                  className="inline-flex items-center space-x-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 disabled:opacity-50 cursor-pointer"
                  title="Fetch installed models from Ollama or LM Studio"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshingLocal ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingLocal ? 'Refreshing...' : 'Refresh Models'}</span>
                </button>
              )}
            </div>
            <div className="flex space-x-2">
              <select
                value={providerModels[provider].includes(model) ? model : ''}
                onChange={(e) => {
                  if (e.target.value) setModel(e.target.value);
                }}
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-200"
              >
                {!providerModels[provider].includes(model) && model && (
                  <option value="">{model} (custom)</option>
                )}
                {providerModels[provider].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Or custom model..."
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-1/2 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>

          {/* API Key or Endpoint */}
          {provider === 'Local' ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Local Endpoint URL
                </label>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectLocalPreset('http://localhost:11434')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                      localEndpoint.includes('11434')
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:text-slate-400'
                    }`}
                  >
                    Ollama (11434)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectLocalPreset('http://localhost:1234')}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                      localEndpoint.includes('1234')
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:text-slate-400'
                    }`}
                  >
                    LM Studio (1234)
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={localEndpoint}
                onChange={(e) => setLocalEndpoint(e.target.value)}
                placeholder="http://localhost:11434"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 font-mono text-slate-800 dark:text-slate-200"
              />
              <p className="text-[11px] text-slate-400 mt-1">Default Ollama port is 11434; LM Studio is typically 1234. Click Refresh Models after switching.</p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {provider} API Key {envConfigured[provider] && '(Optional, defaults to .env)'}
                </label>
                {envConfigured[provider] && (
                  <span className="inline-flex items-center space-x-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{apiKey ? 'Overriding .env key' : 'Configured via .env'}</span>
                  </span>
                )}
              </div>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  envConfigured[provider]
                    ? `Using server .env key (or enter a custom ${provider} key)`
                    : `Enter your ${provider} API Key`
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 font-mono text-slate-800 dark:text-slate-200"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                {envConfigured[provider] && !apiKey
                  ? 'Leave blank to use your server .env key, or enter a key to override it in browser local storage.'
                  : 'API keys are stored securely in browser local storage and never logged.'}
              </p>
            </div>
          )}

          {/* Test Status feedback */}
          {testStatus.message && (
            <div className={`p-2.5 rounded-lg text-xs flex items-center space-x-2 ${
              testStatus.success 
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}>
              {testStatus.success ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{testStatus.message}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testStatus.loading}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md transition-colors border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            {testStatus.loading ? 'Testing...' : 'Test Connection'}
          </button>
          <div className="flex space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md transition-colors shadow-2xs cursor-pointer"
            >
              Save Configuration
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
