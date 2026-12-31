import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

async function discoverAvailableFlashModels(apiKey: string): Promise<string[]> {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => null)) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    } | null;
    const valid = (json?.models ?? [])
      .filter((m) => m.name && (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m) => m.name!.replace(/^models\//i, ''))
      .filter((name) => /gemini/i.test(name) && !/embedding|imagen|veo|tts|audio|live|aqa/i.test(name));
    // Prefer flash models first
    return [
      ...valid.filter((n) => /flash/i.test(n)),
      ...valid.filter((n) => !/flash/i.test(n)),
    ].slice(0, 6);
  } catch {
    return [];
  }
}

export async function findGeminiConnection() {
  const bySlug = await prisma.apiConnection.findUnique({
    where: { slug: 'gemini-ai' },
  });
  if (bySlug) return bySlug;

  return prisma.apiConnection.findFirst({
    where: { type: 'AI_PROVIDER' },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function getGeminiStatus() {
  const conn = await findGeminiConnection();
  const extra =
    conn?.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
      ? (conn.extraConfig as Record<string, unknown>)
      : {};
  const model =
    typeof extra.model === 'string' && extra.model.trim()
      ? extra.model.trim()
      : DEFAULT_GEMINI_MODEL;

  return {
    configured: Boolean(conn && conn.apiKeyEnc),
    enabled: Boolean(conn && conn.isEnabled && conn.apiKeyEnc),
    model,
    provider: 'gemini',
  };
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  disableThinking: boolean;
}): Promise<
  | { ok: true; text: string; model: string }
  | { ok: false; status: number; error: string }
> {
  const cleanModel = params.model.replace(/^models\//i, '').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature,
    maxOutputTokens: 1024,
  };
  if (params.disableThinking && /^gemini-2\.5/i.test(cleanModel)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  let resp: Response;
  try {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: params.systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: params.userPrompt }],
          },
        ],
        generationConfig,
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    return {
      ok: false,
      status: 408,
      error: err instanceof Error ? err.message : 'Timeout conectando con Gemini API.',
    };
  }

  const json = (await resp.json().catch(() => null)) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    error?: { message?: string; status?: string };
  } | null;

  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      error: json?.error?.message || `Error HTTP ${resp.status} de Gemini API.`,
    };
  }

  const text = json?.candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    return {
      ok: false,
      status: 200,
      error: 'Gemini no devolvió contenido en la respuesta.',
    };
  }

  return { ok: true, text, model: cleanModel };
}

export async function generateGeminiReply(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ ok: true; text: string; model: string } | { ok: false; error: string }> {
  const conn = await findGeminiConnection();
  if (!conn || !conn.apiKeyEnc || !conn.isEnabled) {
    return {
      ok: false,
      error: 'Gemini AI no está configurado o se encuentra deshabilitado en Conexiones API.',
    };
  }

  let apiKey = '';
  try {
    apiKey = decryptSecret(conn.apiKeyEnc).trim();
  } catch {
    return { ok: false, error: 'No se pudo descifrar la API Key de Gemini.' };
  }
  if (!apiKey) {
    return { ok: false, error: 'La API Key de Gemini está vacía.' };
  }

  const extra =
    conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
      ? (conn.extraConfig as Record<string, unknown>)
      : {};
  const primaryModel =
    typeof extra.model === 'string' && extra.model.trim()
      ? extra.model.trim().replace(/^models\//i, '')
      : DEFAULT_GEMINI_MODEL;

  const candidateModels = [...new Set([primaryModel, ...FALLBACK_GEMINI_MODELS])];
  const temperature = params.temperature ?? 0.4;
  let primaryError = '';
  let lastError = 'Error conectando con Gemini API.';

  const tryModelList = async (models: string[]) => {
    for (const model of models) {
      const firstTry = await callGeminiOnce({
        apiKey,
        model,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        temperature,
        disableThinking: true,
      });
      if (firstTry.ok) return firstTry;
      if (!primaryError) primaryError = `[${model}] ${firstTry.error}`;
      lastError = `[${model}] ${firstTry.error}`;

      // Retry same model without thinkingConfig if Gemini rejected that field
      if (firstTry.status === 400 && /thinking/i.test(firstTry.error)) {
        const retryNoThinking = await callGeminiOnce({
          apiKey,
          model,
          systemPrompt: params.systemPrompt,
          userPrompt: params.userPrompt,
          temperature,
          disableThinking: false,
        });
        if (retryNoThinking.ok) return retryNoThinking;
        lastError = `[${model}] ${retryNoThinking.error}`;
      }

      // Stop retrying other models if API key is invalid or unauthorized
      if (
        firstTry.status === 401 ||
        firstTry.status === 403 ||
        /api key not valid|invalid api key/i.test(firstTry.error)
      ) {
        return { ok: false as const, error: primaryError || lastError, stop: true };
      }
    }
    return { ok: false as const, error: primaryError || lastError, stop: false };
  };

  try {
    const firstPass = await tryModelList(candidateModels);
    if (firstPass.ok) return firstPass;
    if (firstPass.stop) return { ok: false, error: firstPass.error };

    // Auto-discover active models from Google ListModels API
    const discovered = (await discoverAvailableFlashModels(apiKey)).filter(
      (m) => !candidateModels.includes(m),
    );
    if (discovered.length > 0) {
      const secondPass = await tryModelList(discovered);
      if (secondPass.ok) return secondPass;
    }

    return { ok: false, error: primaryError || lastError };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error conectando con Gemini API.',
    };
  }
}
