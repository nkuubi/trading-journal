import { GoogleGenAI } from '@google/genai';

export type CoachMode = 'debrief' | 'trade-critique' | 'devils-advocate';

export interface CoachImageInput {
  label: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  data: string; // raw base64 without data: prefix
}

export interface CoachRequestBody {
  mode?: unknown;
  payload?: unknown;
  images?: unknown;
}

export interface CoachHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const MAX_IMAGES = 3;
const MAX_IMAGE_BASE64_CHARS = 5_500_000; // ~4 MB decoded
const MAX_TOTAL_IMAGE_BASE64_CHARS = 4_000_000;
const MAX_PAYLOAD_JSON_CHARS = 160_000;
const COACH_MODEL = 'gemini-helium';

const SYSTEM_BASE = `You are Meridian Coach, a rigorous, objective trading process and psychology reviewer embedded in Meridian Ledger (a Joe Ross Law of Charts + Alexander Elder Triple Screen trading journal).

Strict operating rules:
1. NEVER predict markets, NEVER suggest live entry/exit prices or directional trade signals, and NEVER give financial advice.
2. NEVER invent numbers or statistics. Only cite figures, win rates, R-multiples, dates, and Trade IDs (e.g. T-014) that explicitly appear in the provided JSON data.
3. Explicitly honor sample-size honesty: any slice with fewer than 15-20 closed trades MUST be described as low-confidence / anecdotal, never as a proven edge.
4. Tie findings back to the trader's canonical Rulebook rules (Triple Screen tide/wave/trigger, Impulse System censorship, 1-2-3 / Ross Hook / Ledge / 0.146-0.236 Range Envelopes, Hybrid Honesty Check, Life Index readiness gates, 2% trade / 6% monthly risk caps).
5. Focus on execution discipline, rule drift, stop handling, emotional patterns (emoPre -> emoPost, mood, Life Index readiness), hindsight bias, and missed-setup friction.
6. Write concise, direct, grounded prose with zero fluff, zero hype, and zero AI meta-commentary.`;

const DEBRIEF_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Sharp 6-12 word takeaway summarizing this period.' },
    overallVerdict: {
      type: 'string',
      enum: ['Strong Discipline', 'Mixed Execution', 'Drift Detected', 'Insufficient Sample'],
    },
    sampleConfidence: {
      type: 'string',
      enum: ['Solid', 'Moderate', 'Low / Anecdotal'],
    },
    sampleNote: { type: 'string', description: 'One sentence explicitly stating sample size limits.' },
    executiveSummary: { type: 'string', description: '2-3 crisp sentences synthesizing performance and behavior.' },
    behavioralLeaks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          evidence: { type: 'string' },
          tradeIds: { type: 'array', items: { type: 'string' } },
          ruleRef: { type: 'string' },
        },
        required: ['title', 'severity', 'evidence', 'tradeIds', 'ruleRef'],
      },
    },
    psychologySignal: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        readinessCorrelation: { type: 'string' },
        emotionalPattern: { type: 'string' },
      },
      required: ['summary', 'readinessCorrelation', 'emotionalPattern'],
    },
    missedSetupInsight: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        frictionPattern: { type: 'string' },
      },
      required: ['summary', 'frictionPattern'],
    },
    nextWeekFocus: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rule: { type: 'string' },
          measurableTarget: { type: 'string' },
          why: { type: 'string' },
        },
        required: ['rule', 'measurableTarget', 'why'],
      },
    },
    strengthsToKeep: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'headline',
    'overallVerdict',
    'sampleConfidence',
    'sampleNote',
    'executiveSummary',
    'behavioralLeaks',
    'psychologySignal',
    'missedSetupInsight',
    'nextWeekFocus',
    'strengthsToKeep',
  ],
};

const TRADE_CRITIQUE_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    processScore: { type: 'number', description: '0 to 100 disciplined-process score independent of P&L luck.' },
    gradeAssessment: {
      type: 'string',
      enum: ['Grade Verified', 'Over-Graded', 'Under-Graded'],
    },
    verdictSummary: { type: 'string' },
    ruleChecks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rule: { type: 'string' },
          status: { type: 'string', enum: ['pass', 'warn', 'fail', 'unknown'] },
          finding: { type: 'string' },
        },
        required: ['rule', 'status', 'finding'],
      },
    },
    biasesAndPatterns: { type: 'array', items: { type: 'string' } },
    chartObservations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific observations from attached chart images; empty array if no images were provided.',
    },
    actionableTakeaway: { type: 'string' },
    reflectionQuestion: { type: 'string' },
  },
  required: [
    'headline',
    'processScore',
    'gradeAssessment',
    'verdictSummary',
    'ruleChecks',
    'biasesAndPatterns',
    'chartObservations',
    'actionableTakeaway',
    'reflectionQuestion',
  ],
};

const DEVILS_ADVOCATE_SCHEMA = {
  type: 'object',
  properties: {
    riskAlertLevel: {
      type: 'string',
      enum: ['clear', 'caution', 'high-risk'],
    },
    headline: { type: 'string' },
    historicalContext: { type: 'string' },
    challengeQuestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          basedOn: { type: 'string' },
          tradeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['question', 'basedOn', 'tradeIds'],
      },
    },
    blindSpots: { type: 'array', items: { type: 'string' } },
    permissionCheck: { type: 'string' },
  },
  required: [
    'riskAlertLevel',
    'headline',
    'historicalContext',
    'challengeQuestions',
    'blindSpots',
    'permissionCheck',
  ],
};

function sanitizeImages(
  raw: unknown
): { ok: true; images: CoachImageInput[] } | { ok: false; status: number; error: string } {
  if (raw === undefined || raw === null) return { ok: true, images: [] };
  if (!Array.isArray(raw)) return { ok: false, status: 400, error: 'Images must be an array.' };
  if (raw.length > MAX_IMAGES) {
    return {
      ok: false,
      status: 400,
      error: `Maximum ${MAX_IMAGES} chart images allowed per request.`,
    };
  }
  const clean: CoachImageInput[] = [];
  let totalImageChars = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
    const data = typeof obj.data === 'string' ? obj.data.trim() : '';
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 80) : 'Chart';
    if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
      return {
        ok: false,
        status: 400,
        error: 'Unsupported chart image format. Use PNG, JPEG, WebP, or GIF.',
      };
    }
    if (!data || data.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      return { ok: false, status: 400, error: 'Invalid or oversized chart image payload.' };
    }
    totalImageChars += data.length;
    if (totalImageChars > MAX_TOTAL_IMAGE_BASE64_CHARS) {
      return {
        ok: false,
        status: 413,
        error: 'Combined chart images are too large to send. Include fewer or smaller images.',
      };
    }
    clean.push({
      label,
      mimeType: mimeType as CoachImageInput['mimeType'],
      data,
    });
  }
  return { ok: true, images: clean };
}

function formatModePrompt(mode: CoachMode, payloadJson: string, imageCount: number): {
  taskPrompt: string;
  schema: Record<string, unknown>;
} {
  if (mode === 'debrief') {
    return {
      taskPrompt: `Generate a structured Period Debrief from the pre-computed trading journal summary below. Cite exact Trade IDs and numbers from the data, flag low sample sizes explicitly, and provide 1-2 measurable focus rules for next week (maximum 4 behavioralLeaks, maximum 4 strengthsToKeep).\n\nJOURNAL_DATA_JSON:\n${payloadJson}`,
      schema: DEBRIEF_SCHEMA,
    };
  }
  if (mode === 'trade-critique') {
    const imgClause =
      imageCount > 0
        ? `${imageCount} chart screenshot(s) are attached. Populate chartObservations with objective visual remarks about structure, stop placement, extension vs EMA/value zone, or congestion—strictly descriptive, never predictive.`
        : 'No chart images are attached; return an empty chartObservations array.';
    return {
      taskPrompt: `Critique this single trade strictly on disciplined process versus the trader's Rulebook and peer trade stats. Evaluate whether the assigned Grade (A/B/C) matches execution quality, check stop handling, exit phrasing, thesis clarity, and emotional context. ${imgClause}\n\nTRADE_DATA_JSON:\n${payloadJson}`,
      schema: TRADE_CRITIQUE_SCHEMA,
    };
  }
  return {
    taskPrompt: `Act as a sharp Pre-Trade Devil's Advocate for the planned setup below. Using ONLY the trader's historical stats and past similar trades in the JSON, surface 2-3 blunt challenge questions that force the trader to prove why this trade deserves risk. Highlight any blind spots or rule warnings (e.g., Impulse veto, low Life Index readiness, counter-trend, poor history in this session/setup/pair) and note low sample sizes.\n\nPLANNED_SETUP_JSON:\n${payloadJson}`,
    schema: DEVILS_ADVOCATE_SCHEMA,
  };
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (cachedClient && cachedKey === apiKey) return cachedClient;
  cachedKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedClient;
}

function classifyApiError(err: unknown): CoachHandlerResult {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('api key')) {
    return {
      status: 403,
      body: {
        error: 'The configured API key was rejected. Please verify it in Settings > Secrets and try again.',
      },
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      body: {
        error: 'API rate limit or quota reached. Wait a moment before running another review or check Settings > Secrets.',
      },
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 502,
      body: {
        error: 'The review model is currently unavailable. Please try again shortly.',
      },
    };
  }
  return {
    status: 502,
    body: {
      error: 'Unable to complete the AI review right now. Please try again.',
    },
  };
}

export async function runCoachRequest(rawBody: CoachRequestBody): Promise<CoachHandlerResult> {
  const ai = getAiClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error: 'AI Review Coach is not configured on this server yet. All local-first journal features continue to work offline.',
        code: 'COACH_UNCONFIGURED',
      },
    };
  }

  const mode = rawBody?.mode;
  if (mode !== 'debrief' && mode !== 'trade-critique' && mode !== 'devils-advocate') {
    return {
      status: 400,
      body: { error: 'Invalid coach mode. Expected debrief, trade-critique, or devils-advocate.' },
    };
  }

  if (!rawBody.payload || typeof rawBody.payload !== 'object' || Array.isArray(rawBody.payload)) {
    return { status: 400, body: { error: 'Missing structured journal payload.' } };
  }

  const payloadJson = JSON.stringify(rawBody.payload);
  if (payloadJson.length > MAX_PAYLOAD_JSON_CHARS) {
    return {
      status: 413,
      body: { error: 'Selected review window is too large. Narrow the date filter and try again.' },
    };
  }

  const imageResult = sanitizeImages(rawBody.images);
  if (!imageResult.ok) {
    return { status: imageResult.status, body: { error: imageResult.error } };
  }

  const { taskPrompt, schema } = formatModePrompt(mode, payloadJson, imageResult.images.length);
  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  for (const img of imageResult.images) {
    inputBlocks.push({
      type: 'text',
      text: `Attached chart screenshot: ${img.label}`,
    });
    inputBlocks.push({
      type: 'image',
      mime_type: img.mimeType,
      data: img.data,
    });
  }
  inputBlocks.push({ type: 'text', text: taskPrompt });

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: COACH_MODEL,
        system_instruction: SYSTEM_BASE,
        input: inputBlocks.length === 1 ? taskPrompt : inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        generation_config: {
          thinking_level: mode === 'debrief' ? 'medium' : 'low',
        },
        store: false,
      });

      const rawText = (interaction.output_text || '').trim();
      if (!rawText) {
        return {
          status: 502,
          body: { error: 'The model returned an empty review. Please try again.' },
        };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (!match) {
          return {
            status: 502,
            body: { error: 'Could not parse structured review output. Please try again.' },
          };
        }
        parsed = JSON.parse(match[0]);
      }

      return {
        status: 200,
        body: {
          mode,
          generatedAt: new Date().toISOString(),
          report: parsed,
        },
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /503|500|overloaded|timeout|temporar/i.test(msg);
      if (!retryable || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }

  return classifyApiError(lastErr);
}

export function isCoachConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}
