import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

function normalizeLocalEndpoint(raw?: string): string {
  const trimmed = (raw || 'http://localhost:11434').trim().replace(/\/+$/, '');
  const withoutSuffix = trimmed.replace(/\/(v1|api)$/i, '');
  let parsed: URL;
  try {
    parsed = new URL(withoutSuffix);
  } catch {
    throw new Error(`Invalid local endpoint URL: "${raw}"`);
  }
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);
  if (!['http:', 'https:'].includes(parsed.protocol) || !allowedHosts.has(parsed.hostname)) {
    throw new Error('Local endpoint must be a localhost URL (e.g. http://localhost:11434 or http://localhost:1234).');
  }
  return parsed.origin;
}

async function fetchLocalModels(baseUrl: string): Promise<{ models: { id: string; name: string }[]; backend: string }> {
  const preferOpenAICompat = baseUrl.includes(':1234');

  const tryOllamaTags = async () => {
    const res = await fetch(`${baseUrl}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.models)) return null;
    const models = data.models
      .map((m: { name?: string; model?: string }) => {
        const id = m.name || m.model || '';
        return id ? { id, name: id } : null;
      })
      .filter((m: { id: string; name: string } | null): m is { id: string; name: string } => m !== null);
    return { models, backend: 'Ollama' };
  };

  const tryOpenAIModels = async () => {
    const res = await fetch(`${baseUrl}/v1/models`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.data)) return null;
    const models = data.data
      .map((m: { id?: string; name?: string }) => {
        const id = m.id || '';
        return id ? { id, name: m.name || id } : null;
      })
      .filter((m: { id: string; name: string } | null): m is { id: string; name: string } => m !== null);
    return { models, backend: baseUrl.includes(':1234') ? 'LM Studio' : 'OpenAI-compatible server' };
  };

  const attempts = preferOpenAICompat
    ? [tryOpenAIModels, tryOllamaTags]
    : [tryOllamaTags, tryOpenAIModels];

  let lastError: unknown = null;
  for (const attempt of attempts) {
    try {
      const result = await attempt();
      if (result) return result;
    } catch (err) {
      lastError = err;
    }
  }

  const hint = baseUrl.includes(':1234')
    ? 'Make sure LM Studio Local Server is started on port 1234.'
    : 'Make sure Ollama (port 11434) or LM Studio (port 1234) is running.';
  throw new Error(
    `Could not connect to ${baseUrl}. ${hint}${lastError instanceof Error && lastError.name === 'TimeoutError' ? ' (Request timed out)' : ''}`
  );
}

export async function GET() {
  return NextResponse.json({
    configuredProviders: {
      Google: Boolean(process.env.GEMINI_API_KEY),
      OpenAI: Boolean(process.env.OPENAI_API_KEY),
      OpenRouter: Boolean(process.env.OPENROUTER_API_KEY),
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const { action, prompt, model, provider, messages, apiKey: clientApiKey, localEndpoint } = await req.json();

    // Handle Local LLM (Ollama & LM Studio) via server-side localhost fetch to avoid browser CORS issues
    if (provider === 'Local') {
      const baseUrl = normalizeLocalEndpoint(localEndpoint);

      if (action === 'listModels') {
        const { models, backend } = await fetchLocalModels(baseUrl);
        return NextResponse.json({ models, backend });
      }

      // Try OpenAI-compatible /v1/chat/completions first (supported by both Ollama and LM Studio)
      const chatMessages = messages || [{ role: 'user', content: prompt }];
      const chatRes = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model || 'llama3',
          messages: chatMessages,
          stream: false,
        }),
      }).catch(() => null);

      if (chatRes && chatRes.ok) {
        const chatData = await chatRes.json();
        const text = chatData?.choices?.[0]?.message?.content;
        if (typeof text === 'string') {
          return NextResponse.json({ text });
        }
      }

      // Fallback to Ollama's native /api/generate endpoint
      const ollamaRes = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model || 'llama3',
          prompt,
          stream: false,
        }),
      }).catch(() => null);

      if (ollamaRes && ollamaRes.ok) {
        const ollamaData = await ollamaRes.json();
        return NextResponse.json({ text: ollamaData.response || ollamaData.text || '' });
      }

      const errText = chatRes ? await chatRes.text().catch(() => '') : '';
      throw new Error(
        `Local model request failed at ${baseUrl}. Make sure Ollama or LM Studio is running and model "${model}" is loaded.${errText ? ` (${errText.slice(0, 120)})` : ''}`
      );
    }

    // Determine the actual API key to use
    let apiKey = clientApiKey;
    let baseURL: string | undefined = undefined;

    if (provider === 'OpenAI') {
      apiKey = clientApiKey || process.env.OPENAI_API_KEY;
      baseURL = 'https://api.openai.com/v1';
    } else if (provider === 'OpenRouter') {
      apiKey = clientApiKey || process.env.OPENROUTER_API_KEY;
      baseURL = 'https://openrouter.ai/api/v1';
    } else {
      // Default to Gemini
      apiKey = clientApiKey || process.env.GEMINI_API_KEY;
    }

    if (!apiKey) {
      return NextResponse.json({ error: `API Key for ${provider || 'Google'} is missing.` }, { status: 401 });
    }

    if (action === 'listModels' && provider === 'OpenRouter') {
      const keyRes = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      if (!keyRes.ok) {
        const keyErr = await keyRes.json().catch(() => ({}));
        throw new Error(keyErr.error?.message || 'Invalid OpenRouter API key');
      }

      const modelsRes = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` },
      });
      const modelsData = await modelsRes.json();
      if (!modelsRes.ok) {
        throw new Error(modelsData.error?.message || 'Failed to fetch OpenRouter models');
      }

      const sortedModels = (modelsData.data || [])
        .slice()
        .sort((a: { created?: number }, b: { created?: number }) => (b.created ?? 0) - (a.created ?? 0))
        .map((m: { id: string; name?: string; created?: number }) => ({
          id: m.id,
          name: m.name || m.id,
          created: m.created,
        }));

      return NextResponse.json({ models: sortedModels });
    }

    // Since we support multiple providers, we'll route dynamically.
    // For OpenAI / OpenRouter, we use standard fetch to their chat completions API
    if (provider === 'OpenAI' || provider === 'OpenRouter') {
      const res = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          ...(provider === 'OpenRouter' ? {
            'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
            'X-Title': 'Authion',
          } : {})
        },
        body: JSON.stringify({
          model: model || (provider === 'OpenRouter' ? 'anthropic/claude-3-haiku' : 'gpt-3.5-turbo'),
          messages: messages || [{ role: 'user', content: prompt }],
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to fetch from LLM');
      }

      return NextResponse.json({ text: data.choices[0].message.content });
    }

    // Default: Google Gemini
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: model || 'gemini-2.5-flash',
      contents: prompt,
    });

    return NextResponse.json({ text: response.text });
  } catch (err: any) {
    console.error('AI Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
