import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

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
    apiKey = decryptSecret(conn.apiKeyEnc);
  } catch {
    return { ok: false, error: 'No se pudo descifrar la API Key de Gemini.' };
  }

  const extra =
    conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
      ? (conn.extraConfig as Record<string, unknown>)
      : {};
  const model =
    typeof extra.model === 'string' && extra.model.trim()
      ? extra.model.trim()
      : DEFAULT_GEMINI_MODEL;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(endpoint, {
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
        generationConfig: {
          temperature: params.temperature ?? 0.4,
          maxOutputTokens: 512,
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });

    const json = (await resp.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    } | null;

    if (!resp.ok) {
      return {
        ok: false,
        error: json?.error?.message || `Error HTTP ${resp.status} de Gemini API.`,
      };
    }

    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      return { ok: false, error: 'Gemini no devolvió contenido en la respuesta.' };
    }

    return { ok: true, text, model };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error conectando con Gemini API.',
    };
  }
}
