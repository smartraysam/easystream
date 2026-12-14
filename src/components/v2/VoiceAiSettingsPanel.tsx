import React, { useEffect, useState } from "react";
import {
  Mic,
  Sparkles,
  Check,
  KeyRound,
  AlertTriangle,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  broadcastVoiceConfigUpdated,
  VoiceAiPublicConfig,
  VoiceCaptureMode,
  VoiceProvider,
} from "../../hooks/useVoiceScriptureSearch";

export const VoiceAiSettingsPanel: React.FC = () => {
  const apiBase = import.meta.env.VITE_API_URL || "";

  const [config, setConfig] = useState<VoiceAiPublicConfig>({
    activeProvider: "browser",
    captureMode: "hybrid",
    geminiModel: "gemini-2.5-flash",
    openaiTranscribeModel: "gpt-4o-mini-transcribe",
    openaiChatModel: "gpt-4o-mini",
    isGeminiConfigured: false,
    isOpenAIConfigured: false,
    geminiKeyPreview: "",
    openaiKeyPreview: "",
  });

  const [geminiApiKeyInput, setGeminiApiKeyInput] = useState("");
  const [openaiApiKeyInput, setOpenaiApiKeyInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${apiBase}/api/voice/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.config) {
          setConfig(data.config);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiBase]);

  const handleSave = async (extraPayload: Record<string, any> = {}) => {
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const payload: Record<string, any> = {
        activeProvider: config.activeProvider,
        captureMode: config.captureMode,
        geminiModel: config.geminiModel,
        openaiTranscribeModel: config.openaiTranscribeModel,
        openaiChatModel: config.openaiChatModel,
        ...extraPayload,
      };
      if (geminiApiKeyInput.trim()) {
        payload.geminiApiKey = geminiApiKeyInput.trim();
      }
      if (openaiApiKeyInput.trim()) {
        payload.openaiApiKey = openaiApiKeyInput.trim();
      }

      const res = await fetch(`${apiBase}/api/voice/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          "Backend server returned HTML instead of JSON. Please restart `node server.js` so the new /api/voice/config route is loaded.",
        );
      }
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to save Voice AI settings");
      }
      if (data.config) {
        setConfig(data.config);
        broadcastVoiceConfigUpdated(data.config);
      }
      setGeminiApiKeyInput("");
      setOpenaiApiKeyInput("");
      setSavedMsg("Voice & AI settings saved!");
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save Voice AI settings.");
    } finally {
      setSaving(false);
    }
  };

  const providerCards: Array<{
    id: VoiceProvider;
    title: string;
    subtitle: string;
    accent: string;
    ready: boolean;
  }> = [
    {
      id: "browser",
      title: "Browser Web Speech",
      subtitle: "Free, 0ms local parser + phonetic dictionary (Chrome / Edge)",
      accent: "#38bdf8",
      ready: true,
    },
    {
      id: "gemini",
      title: "Google Gemini",
      subtitle: "Single-step multimodal audio & structured JSON reference extraction",
      accent: "#a78bfa",
      ready: config.isGeminiConfigured,
    },
    {
      id: "openai",
      title: "OpenAI",
      subtitle: "Bible-vocab transcription + strict JSON reference extraction",
      accent: "#34d399",
      ready: config.isOpenAIConfigured,
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* Intro Banner */}
      <div
        style={{
          padding: "14px 16px",
          borderRadius: "12px",
          background: "rgba(56, 189, 248, 0.08)",
          border: "1px solid rgba(56, 189, 248, 0.28)",
          display: "flex",
          alignItems: "flex-start",
          gap: "12px",
        }}
      >
        <Mic size={20} color="#38bdf8" style={{ flexShrink: 0, marginTop: "2px" }} />
        <div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#f8fafc" }}>
            High-Accuracy Voice Bible Search (Gemini + OpenAI + Browser)
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "3px", lineHeight: 1.5 }}>
            Listens for spoken scripture references and triggers a search{" "}
            <strong style={{ color: "#e2e8f0" }}>
              strictly when a valid Book + Chapter + Verse is mentioned
            </strong>
            . Every result is verified against all 66 books&rsquo; exact chapter and verse
            counts so AI models cannot hallucinate invalid verses.
          </div>
        </div>
      </div>

      {/* Active Provider Switcher */}
      <div>
        <div
          style={{
            fontSize: "11px",
            fontWeight: 800,
            color: "#94a3b8",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: "8px",
          }}
        >
          Active Voice Provider
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px" }}>
          {providerCards.map((card) => {
            const active = config.activeProvider === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, activeProvider: card.id }))
                }
                style={{
                  textAlign: "left",
                  padding: "12px",
                  borderRadius: "10px",
                  border: active
                    ? `1.5px solid ${card.accent}`
                    : "1px solid rgba(255, 255, 255, 0.1)",
                  background: active
                    ? "rgba(255, 255, 255, 0.07)"
                    : "rgba(255, 255, 255, 0.02)",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span style={{ fontSize: "13px", fontWeight: 800, color: "#ffffff" }}>
                    {card.title}
                  </span>
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 800,
                      padding: "2px 6px",
                      borderRadius: "4px",
                      background: card.ready
                        ? "rgba(16, 185, 129, 0.16)"
                        : "rgba(245, 158, 11, 0.16)",
                      color: card.ready ? "#34d399" : "#fbbf24",
                    }}
                  >
                    {card.id === "browser" ? "Built-in" : card.ready ? "Configured" : "Add Key"}
                  </span>
                </div>
                <div style={{ fontSize: "11px", color: "#94a3b8", lineHeight: 1.4 }}>
                  {card.subtitle}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Capture Mode (Hybrid vs Direct Audio) */}
      <div>
        <div
          style={{
            fontSize: "11px",
            fontWeight: 800,
            color: "#94a3b8",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: "8px",
          }}
        >
          AI Capture Mode (Applies to Gemini &amp; OpenAI)
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
          {(
            [
              {
                id: "hybrid" as VoiceCaptureMode,
                title: "Hybrid Mode (Fast + Lowest Cost)",
                desc: "Uses free continuous browser speech recognition and only sends ambiguous transcripts or self-corrections to Gemini / OpenAI.",
              },
              {
                id: "audio" as VoiceCaptureMode,
                title: "Direct Audio Mode (VAD-Gated)",
                desc: "Streams short Voice-Activity-Detected speech clips directly to Gemini / OpenAI. Best for accents, sanctuary reverb, and background music.",
              },
            ] as const
          ).map((mode) => {
            const active = config.captureMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, captureMode: mode.id }))
                }
                style={{
                  textAlign: "left",
                  padding: "12px",
                  borderRadius: "10px",
                  border: active
                    ? "1.5px solid #38bdf8"
                    : "1px solid rgba(255, 255, 255, 0.1)",
                  background: active
                    ? "rgba(56, 189, 248, 0.12)"
                    : "rgba(255, 255, 255, 0.02)",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: "12.5px", fontWeight: 800, color: "#f8fafc" }}>
                  {mode.title}
                </div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "4px", lineHeight: 1.4 }}>
                  {mode.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* API Keys & Model Selection */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
        {/* Gemini Card */}
        <div
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "rgba(15, 23, 42, 0.65)",
            border: "1px solid rgba(167, 139, 250, 0.25)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Sparkles size={15} color="#a78bfa" />
              <span style={{ fontSize: "13px", fontWeight: 800, color: "#ede9fe" }}>
                Google Gemini
              </span>
            </div>
            {config.isGeminiConfigured && (
              <span style={{ fontSize: "10.5px", color: "#34d399", fontWeight: 700 }}>
                Key: {config.geminiKeyPreview}
              </span>
            )}
          </div>

          <div>
            <label style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Gemini API Key (or set GEMINI_API_KEY env)
            </label>
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                type="password"
                value={geminiApiKeyInput}
                onChange={(e) => setGeminiApiKeyInput(e.target.value)}
                placeholder={
                  config.isGeminiConfigured
                    ? "Enter new key to replace saved key..."
                    : "AIza..."
                }
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: "7px",
                  background: "rgba(0, 0, 0, 0.45)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  color: "#ffffff",
                  fontSize: "12px",
                  outline: "none",
                }}
              />
              {config.isGeminiConfigured && (
                <button
                  type="button"
                  onClick={() => handleSave({ geminiApiKey: "", clearGeminiKey: true })}
                  title="Remove saved Gemini API key"
                  style={{
                    padding: "0 9px",
                    borderRadius: "7px",
                    background: "rgba(239, 68, 68, 0.14)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    color: "#fca5a5",
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              Gemini Model
            </label>
            <select
              value={config.geminiModel}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, geminiModel: e.target.value }))
              }
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: "7px",
                background: "rgba(0, 0, 0, 0.45)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                color: "#f8fafc",
                fontSize: "12px",
                outline: "none",
              }}
            >
              <option value="gemini-2.5-flash" style={{ background: "#0f172a" }}>
                gemini-2.5-flash (Recommended — Fast &amp; Accurate)
              </option>
              <option value="gemini-2.5-flash-lite" style={{ background: "#0f172a" }}>
                gemini-2.5-flash-lite (Ultra-Low Latency)
              </option>
              <option value="gemini-2.0-flash" style={{ background: "#0f172a" }}>
                gemini-2.0-flash
              </option>
            </select>
          </div>
        </div>

        {/* OpenAI Card */}
        <div
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "rgba(15, 23, 42, 0.65)",
            border: "1px solid rgba(52, 211, 153, 0.25)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <KeyRound size={15} color="#34d399" />
              <span style={{ fontSize: "13px", fontWeight: 800, color: "#d1fae5" }}>
                OpenAI
              </span>
            </div>
            {config.isOpenAIConfigured && (
              <span style={{ fontSize: "10.5px", color: "#34d399", fontWeight: 700 }}>
                Key: {config.openaiKeyPreview}
              </span>
            )}
          </div>

          <div>
            <label style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, display: "block", marginBottom: "4px" }}>
              OpenAI API Key (or set OPENAI_API_KEY env)
            </label>
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                type="password"
                value={openaiApiKeyInput}
                onChange={(e) => setOpenaiApiKeyInput(e.target.value)}
                placeholder={
                  config.isOpenAIConfigured
                    ? "Enter new key to replace saved key..."
                    : "sk-..."
                }
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: "7px",
                  background: "rgba(0, 0, 0, 0.45)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  color: "#ffffff",
                  fontSize: "12px",
                  outline: "none",
                }}
              />
              {config.isOpenAIConfigured && (
                <button
                  type="button"
                  onClick={() => handleSave({ openaiApiKey: "", clearOpenAIKey: true })}
                  title="Remove saved OpenAI API key"
                  style={{
                    padding: "0 9px",
                    borderRadius: "7px",
                    background: "rgba(239, 68, 68, 0.14)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    color: "#fca5a5",
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <div>
              <label style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Audio STT Model
              </label>
              <select
                value={config.openaiTranscribeModel}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    openaiTranscribeModel: e.target.value,
                  }))
                }
                style={{
                  width: "100%",
                  padding: "8px 8px",
                  borderRadius: "7px",
                  background: "rgba(0, 0, 0, 0.45)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  color: "#f8fafc",
                  fontSize: "11.5px",
                  outline: "none",
                }}
              >
                <option value="gpt-4o-mini-transcribe" style={{ background: "#0f172a" }}>
                  gpt-4o-mini-transcribe
                </option>
                <option value="gpt-4o-transcribe" style={{ background: "#0f172a" }}>
                  gpt-4o-transcribe
                </option>
                <option value="whisper-1" style={{ background: "#0f172a" }}>
                  whisper-1
                </option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 700, display: "block", marginBottom: "4px" }}>
                Extraction Model
              </label>
              <select
                value={config.openaiChatModel}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, openaiChatModel: e.target.value }))
                }
                style={{
                  width: "100%",
                  padding: "8px 8px",
                  borderRadius: "7px",
                  background: "rgba(0, 0, 0, 0.45)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  color: "#f8fafc",
                  fontSize: "11.5px",
                  outline: "none",
                }}
              >
                <option value="gpt-4o-mini" style={{ background: "#0f172a" }}>
                  gpt-4o-mini (Fast)
                </option>
                <option value="gpt-4.1-mini" style={{ background: "#0f172a" }}>
                  gpt-4.1-mini
                </option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Save Row & Feedback */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "#94a3b8" }}>
          <ShieldCheck size={14} color="#34d399" />
          <span>API keys are stored locally on your server and never exposed to browsers.</span>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 18px",
            borderRadius: "8px",
            border: "1px solid rgba(56, 189, 248, 0.55)",
            background: "linear-gradient(135deg, #0284c7 0%, #2563eb 100%)",
            color: "#ffffff",
            fontSize: "12.5px",
            fontWeight: 800,
            cursor: saving ? "wait" : "pointer",
            opacity: saving ? 0.7 : 1,
          }}
        >
          <Check size={14} />
          <span>{saving ? "Saving..." : "Save Voice & AI Settings"}</span>
        </button>
      </div>

      {savedMsg && (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: "8px",
            background: "rgba(16, 185, 129, 0.15)",
            border: "1px solid rgba(16, 185, 129, 0.4)",
            color: "#34d399",
            fontSize: "12px",
            fontWeight: 700,
          }}
        >
          {savedMsg}
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: "8px",
            background: "rgba(239, 68, 68, 0.15)",
            border: "1px solid rgba(239, 68, 68, 0.4)",
            color: "#fca5a5",
            fontSize: "12px",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <AlertTriangle size={14} />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
