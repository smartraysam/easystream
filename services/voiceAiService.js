import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");
const ENV_FILE = path.join(ROOT_DIR, ".env");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, "data");
const CONFIG_FILE = path.join(DATA_DIR, "voice-ai-config.json");

/**
 * Lightweight zero-dependency .env file reader so keys placed in .env
 * (GEMINI_API_KEY, OPENAI_API_KEY, etc.) are picked up automatically.
 */
function readDotEnvVars() {
  const vars = {};
  try {
    if (!fs.existsSync(ENV_FILE)) return vars;
    const content = fs.readFileSync(ENV_FILE, "utf-8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key) vars[key] = val;
    }
  } catch (_) {}
  return vars;
}

const DEFAULT_CONFIG = {
  activeProvider: "browser", // "browser" | "gemini" | "openai"
  captureMode: "hybrid", // "hybrid" | "audio"
  geminiModel: "gemini-2.5-flash",
  openaiTranscribeModel: "gpt-4o-mini-transcribe",
  openaiChatModel: "gpt-4o-mini",
  geminiApiKey: "",
  openaiApiKey: "",
};

const VALID_PROVIDERS = new Set(["browser", "gemini", "openai"]);
const VALID_CAPTURE_MODES = new Set(["hybrid", "audio"]);

const BIBLE_VOCAB_PROMPT =
  "Genesis, Exodus, Leviticus, Numbers, Deuteronomy, Joshua, Judges, Ruth, " +
  "1 Samuel, 2 Samuel, 1 Kings, 2 Kings, 1 Chronicles, 2 Chronicles, Ezra, Nehemiah, Esther, Job, " +
  "Psalms, Proverbs, Ecclesiastes, Song of Solomon, Isaiah, Jeremiah, Lamentations, Ezekiel, Daniel, " +
  "Hosea, Joel, Amos, Obadiah, Jonah, Micah, Nahum, Habakkuk, Zephaniah, Haggai, Zechariah, Malachi, " +
  "Matthew, Mark, Luke, John, Acts, Romans, 1 Corinthians, 2 Corinthians, Galatians, Ephesians, " +
  "Philippians, Colossians, 1 Thessalonians, 2 Thessalonians, 1 Timothy, 2 Timothy, Titus, Philemon, " +
  "Hebrews, James, 1 Peter, 2 Peter, 1 John, 2 John, 3 John, Jude, Revelation. " +
  "Chapter, verse, verses, KJV, NKJV, NIV, ESV, NLT, AMP, NASB, MSG.";

const STRICT_SYSTEM_PROMPT = `You are a precision Bible reference extractor for a live church projection system.
Your job is to inspect spoken speech (audio or transcript) and determine whether the speaker EXPLICITLY mentioned a complete Bible reference containing:
1. A canonical Bible Book (one of the 66 Protestant Bible books, e.g. "Genesis", "Psalms", "Song of Solomon", "1 Corinthians", "Revelation")
2. A Chapter number
3. A Verse number (or verse range: verseStart to verseEnd)

STRICT RULES (CRITICAL):
- Set "hasExplicitChapterAndVerse" to true ONLY when the speaker explicitly mentions a Bible book AND chapter AND verse (e.g. "John 3:16", "Romans chapter 8 verse 28", "First Corinthians 13 verses 4 through 8").
- Exception for single-chapter books (Obadiah, Philemon, 2 John, 3 John, Jude): if the speaker says e.g. "Jude verse 24", set chapter = 1, verseStart = 24, hasExplicitChapterAndVerse = true.
- Set "hasExplicitChapterAndVerse" to false if:
  * Only a book is mentioned ("Turn to Genesis")
  * Only a book and chapter are mentioned WITHOUT a verse ("Psalm 23", "Romans chapter 8")
  * A verse is quoted without stating its book, chapter, and verse
  * Numbers refer to time ("3:15 pm"), money, dates, durations ("2 years 3 months"), or counting ("1, 2, 3")
  * The speaker says everyday phrases like "Mark my words at 3:15" or "a job for 2 or 3 days"
- If the speaker self-corrects (e.g. "Romans 8:28... actually start from 26 to 28"), output the corrected reference (Romans 8:26-28).
- If multiple complete references are spoken, return the MOST RECENT (last) one.
- NEVER guess or hallucinate a chapter or verse that was not spoken.
- Use standard canonical book names ("Psalms" not "Psalm", "Revelation" not "Revelations", "1 Corinthians" not "First Corinthians").
- Return valid JSON matching the exact schema.`;

function maskKey(key) {
  if (!key || typeof key !== "string" || key.length < 8) return "";
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function readRawConfig() {
  let saved = {};
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      saved = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"));
    }
  } catch (_) {
    saved = {};
  }

  const dotEnv = readDotEnvVars();
  const geminiApiKey =
    saved.geminiApiKey || process.env.GEMINI_API_KEY || dotEnv.GEMINI_API_KEY || "";
  const openaiApiKey =
    saved.openaiApiKey || process.env.OPENAI_API_KEY || dotEnv.OPENAI_API_KEY || "";

  return {
    activeProvider: VALID_PROVIDERS.has(saved.activeProvider)
      ? saved.activeProvider
      : DEFAULT_CONFIG.activeProvider,
    captureMode: VALID_CAPTURE_MODES.has(saved.captureMode)
      ? saved.captureMode
      : DEFAULT_CONFIG.captureMode,
    geminiModel:
      saved.geminiModel ||
      process.env.GEMINI_VOICE_MODEL ||
      dotEnv.GEMINI_VOICE_MODEL ||
      DEFAULT_CONFIG.geminiModel,
    openaiTranscribeModel:
      saved.openaiTranscribeModel ||
      process.env.OPENAI_TRANSCRIBE_MODEL ||
      dotEnv.OPENAI_TRANSCRIBE_MODEL ||
      DEFAULT_CONFIG.openaiTranscribeModel,
    openaiChatModel:
      saved.openaiChatModel ||
      process.env.OPENAI_VOICE_CHAT_MODEL ||
      dotEnv.OPENAI_VOICE_CHAT_MODEL ||
      DEFAULT_CONFIG.openaiChatModel,
    geminiApiKey,
    openaiApiKey,
  };
}

/**
 * Returns safe public configuration (never exposes raw API keys).
 */
export function getVoiceAiPublicConfig() {
  const cfg = readRawConfig();
  return {
    activeProvider: cfg.activeProvider,
    captureMode: cfg.captureMode,
    geminiModel: cfg.geminiModel,
    openaiTranscribeModel: cfg.openaiTranscribeModel,
    openaiChatModel: cfg.openaiChatModel,
    isGeminiConfigured: Boolean(cfg.geminiApiKey),
    isOpenAIConfigured: Boolean(cfg.openaiApiKey),
    geminiKeyPreview: maskKey(cfg.geminiApiKey),
    openaiKeyPreview: maskKey(cfg.openaiApiKey),
  };
}

/**
 * Persists Voice AI settings & optional API keys to data/voice-ai-config.json
 */
export function saveVoiceAiConfig(update = {}) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    let existing = {};
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        existing = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"));
      }
    } catch (_) {}

    const next = { ...existing };

    if (update.activeProvider && VALID_PROVIDERS.has(update.activeProvider)) {
      next.activeProvider = update.activeProvider;
    }
    if (update.captureMode && VALID_CAPTURE_MODES.has(update.captureMode)) {
      next.captureMode = update.captureMode;
    }
    if (typeof update.geminiModel === "string" && update.geminiModel.trim()) {
      next.geminiModel = update.geminiModel.trim();
    }
    if (
      typeof update.openaiTranscribeModel === "string" &&
      update.openaiTranscribeModel.trim()
    ) {
      next.openaiTranscribeModel = update.openaiTranscribeModel.trim();
    }
    if (
      typeof update.openaiChatModel === "string" &&
      update.openaiChatModel.trim()
    ) {
      next.openaiChatModel = update.openaiChatModel.trim();
    }
    if (typeof update.geminiApiKey === "string") {
      // Allow explicit clear if empty string is passed with clearGeminiKey, or update if non-empty
      if (update.geminiApiKey.trim()) {
        next.geminiApiKey = update.geminiApiKey.trim();
      } else if (update.clearGeminiKey) {
        delete next.geminiApiKey;
      }
    }
    if (typeof update.openaiApiKey === "string") {
      if (update.openaiApiKey.trim()) {
        next.openaiApiKey = update.openaiApiKey.trim();
      } else if (update.clearOpenAIKey) {
        delete next.openaiApiKey;
      }
    }

    fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), "utf-8");
    return getVoiceAiPublicConfig();
  } catch (err) {
    console.error("[VoiceAiService] Error saving config:", err.message);
    throw err;
  }
}

function normalizeAiJsonResponse(rawObj, provider, fallbackTranscript = "") {
  if (!rawObj || typeof rawObj !== "object") {
    return {
      provider,
      transcript: fallbackTranscript,
      hasExplicitChapterAndVerse: false,
      reference: null,
    };
  }

  const transcript =
    typeof rawObj.transcript === "string" && rawObj.transcript.trim()
      ? rawObj.transcript.trim()
      : fallbackTranscript;

  const hasRef = Boolean(rawObj.hasExplicitChapterAndVerse);
  if (
    !hasRef ||
    !rawObj.book ||
    !Number.isInteger(Number(rawObj.chapter)) ||
    !Number.isInteger(Number(rawObj.verseStart))
  ) {
    return {
      provider,
      transcript,
      hasExplicitChapterAndVerse: false,
      reference: null,
    };
  }

  return {
    provider,
    transcript,
    hasExplicitChapterAndVerse: true,
    reference: {
      book: String(rawObj.book).trim(),
      chapter: Number(rawObj.chapter),
      verseStart: Number(rawObj.verseStart),
      verseEnd:
        rawObj.verseEnd !== null &&
        rawObj.verseEnd !== undefined &&
        Number.isInteger(Number(rawObj.verseEnd))
          ? Number(rawObj.verseEnd)
          : null,
      version:
        typeof rawObj.version === "string" && rawObj.version.trim()
          ? rawObj.version.trim().toUpperCase()
          : null,
      confidence:
        typeof rawObj.confidence === "number" ? rawObj.confidence : 0.9,
      source: provider,
      matchedText: transcript,
    },
  };
}

/**
 * Google Gemini adapter: single-step multimodal audio OR transcript -> structured JSON
 */
async function analyzeWithGemini(cfg, { audioBase64, mimeType, transcript, alternatives }) {
  if (!cfg.geminiApiKey) {
    throw new Error(
      "Gemini API key is not configured. Add it in Settings → Voice & AI or set GEMINI_API_KEY.",
    );
  }

  const parts = [];
  if (audioBase64) {
    parts.push({
      inlineData: {
        mimeType: mimeType || "audio/webm",
        data: audioBase64,
      },
    });
    parts.push({
      text: "Transcribe this spoken audio accurately and extract any explicit Bible Book + Chapter + Verse reference according to the system rules.",
    });
  } else {
    const altList =
      Array.isArray(alternatives) && alternatives.length > 0
        ? `\nAlternative STT hypotheses:\n${alternatives.map((a, idx) => `${idx + 1}. "${a}"`).join("\n")}`
        : "";
    parts.push({
      text: `Spoken transcript: "${transcript || ""}"${altList}\nExtract any explicit Bible Book + Chapter + Verse reference according to the system rules.`,
    });
  }

  const responseSchema = {
    type: "OBJECT",
    properties: {
      transcript: { type: "STRING" },
      hasExplicitChapterAndVerse: { type: "BOOLEAN" },
      book: { type: "STRING", nullable: true },
      chapter: { type: "INTEGER", nullable: true },
      verseStart: { type: "INTEGER", nullable: true },
      verseEnd: { type: "INTEGER", nullable: true },
      version: { type: "STRING", nullable: true },
      confidence: { type: "NUMBER" },
    },
    required: ["transcript", "hasExplicitChapterAndVerse", "confidence"],
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.geminiModel,
  )}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: STRICT_SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  let parsed = {};
  try {
    parsed = JSON.parse(rawText);
  } catch (_) {
    parsed = {};
  }

  return normalizeAiJsonResponse(parsed, "gemini", transcript || "");
}

/**
 * OpenAI adapter:
 * - Audio mode: /v1/audio/transcriptions (Bible vocab prompt) -> /v1/chat/completions (strict JSON schema)
 * - Hybrid text mode: /v1/chat/completions directly
 */
async function analyzeWithOpenAI(cfg, { audioBase64, mimeType, transcript, alternatives }) {
  if (!cfg.openaiApiKey) {
    throw new Error(
      "OpenAI API key is not configured. Add it in Settings → Voice & AI or set OPENAI_API_KEY.",
    );
  }

  let effectiveTranscript = (transcript || "").trim();

  // Step 1: Transcribe audio if audioBase64 is provided
  if (audioBase64) {
    const buffer = Buffer.from(audioBase64, "base64");
    const cleanMime = (mimeType || "audio/webm").split(";")[0];
    const ext = cleanMime.includes("mp4")
      ? "m4a"
      : cleanMime.includes("ogg")
      ? "ogg"
      : cleanMime.includes("wav")
      ? "wav"
      : "webm";

    const formData = new FormData();
    formData.append(
      "file",
      new Blob([buffer], { type: cleanMime }),
      `speech.${ext}`,
    );
    formData.append("model", cfg.openaiTranscribeModel);
    formData.append("language", "en");
    formData.append("prompt", BIBLE_VOCAB_PROMPT);

    const sttRes = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.openaiApiKey}`,
      },
      body: formData,
    });

    if (!sttRes.ok) {
      const errText = await sttRes.text().catch(() => "");
      throw new Error(
        `OpenAI transcription error (${sttRes.status}): ${errText.slice(0, 220)}`,
      );
    }

    const sttData = await sttRes.json();
    effectiveTranscript = (sttData?.text || "").trim();

    if (!effectiveTranscript) {
      return {
        provider: "openai",
        transcript: "",
        hasExplicitChapterAndVerse: false,
        reference: null,
      };
    }
  }

  // Step 2: Strict structured JSON extraction via Chat Completions
  const altList =
    Array.isArray(alternatives) && alternatives.length > 0
      ? `\nAlternative STT hypotheses:\n${alternatives.map((a, idx) => `${idx + 1}. "${a}"`).join("\n")}`
      : "";

  const chatRes = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: cfg.openaiChatModel,
      temperature: 0,
      messages: [
        { role: "system", content: STRICT_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Spoken transcript: "${effectiveTranscript}"${altList}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "bible_reference_extraction",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              transcript: { type: "string" },
              hasExplicitChapterAndVerse: { type: "boolean" },
              book: { type: ["string", "null"] },
              chapter: { type: ["integer", "null"] },
              verseStart: { type: ["integer", "null"] },
              verseEnd: { type: ["integer", "null"] },
              version: { type: ["string", "null"] },
              confidence: { type: "number" },
            },
            required: [
              "transcript",
              "hasExplicitChapterAndVerse",
              "book",
              "chapter",
              "verseStart",
              "verseEnd",
              "version",
              "confidence",
            ],
          },
        },
      },
    }),
  });

  if (!chatRes.ok) {
    const errText = await chatRes.text().catch(() => "");
    throw new Error(
      `OpenAI chat error (${chatRes.status}): ${errText.slice(0, 220)}`,
    );
  }

  const chatData = await chatRes.json();
  const content = chatData?.choices?.[0]?.message?.content || "{}";
  let parsed = {};
  try {
    parsed = JSON.parse(content);
  } catch (_) {
    parsed = {};
  }

  return normalizeAiJsonResponse(parsed, "openai", effectiveTranscript);
}

/**
 * Unified entry point for /api/voice/analyze
 */
export async function analyzeVoiceScripture(payload = {}) {
  const cfg = readRawConfig();
  const provider =
    payload.provider && VALID_PROVIDERS.has(payload.provider)
      ? payload.provider
      : cfg.activeProvider;

  if (provider === "gemini") {
    return await analyzeWithGemini(cfg, payload);
  }

  if (provider === "openai") {
    return await analyzeWithOpenAI(cfg, payload);
  }

  return {
    provider: "browser",
    transcript: payload.transcript || "",
    hasExplicitChapterAndVerse: false,
    reference: null,
  };
}
