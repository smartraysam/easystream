import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Sparkles,
  Settings,
  AlertTriangle,
  Radio,
  CheckCircle2,
  SlidersHorizontal,
  Loader2,
  X,
  Terminal,
} from "lucide-react";
import {
  UseVoiceScriptureSearchReturn,
  VoiceProvider,
} from "../../hooks/useVoiceScriptureSearch";
import { VoiceScriptureConsole } from "./VoiceScriptureConsole";

interface VoiceScriptureControlProps {
  voice: UseVoiceScriptureSearchReturn;
  compact?: boolean;
  onOpenVoiceSettings?: () => void;
  onLoadDetected?: (formattedRef: string, version?: string | null) => void;
  onGoLiveDetected?: (formattedRef: string, version?: string | null) => void;
}

const PROVIDER_META: Record<
  VoiceProvider,
  { label: string; badge: string; color: string; bg: string }
> = {
  browser: {
    label: "Browser",
    badge: "Local",
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.16)",
  },
  gemini: {
    label: "Gemini",
    badge: "AI",
    color: "#a78bfa",
    bg: "rgba(167, 139, 250, 0.18)",
  },
  openai: {
    label: "OpenAI",
    badge: "AI",
    color: "#34d399",
    bg: "rgba(52, 211, 153, 0.18)",
  },
};

export const VoiceScriptureControl: React.FC<VoiceScriptureControlProps> = ({
  voice,
  compact = false,
  onOpenVoiceSettings,
  onLoadDetected,
  onGoLiveDetected,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const prevListeningRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Automatically open the live transcription console when listening starts
  useEffect(() => {
    if (voice.isListening && !prevListeningRef.current) {
      setConsoleOpen(true);
    }
    prevListeningRef.current = voice.isListening;
  }, [voice.isListening]);

  const detectionCount = voice.consoleLogs.filter(
    (entry) => entry.kind === "detection",
  ).length;

  // Close popover on outside click
  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [popoverOpen]);

  // Keyboard shortcut: Alt+M toggles voice listening
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        voice.toggleListening();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [voice]);

  const activeMeta = PROVIDER_META[voice.provider];

  const isProviderConfigured = (p: VoiceProvider) => {
    if (p === "browser") return voice.isSpeechApiSupported;
    if (p === "gemini") return voice.config.isGeminiConfigured;
    if (p === "openai") return voice.config.isOpenAIConfigured;
    return false;
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        flexShrink: 0,
      }}
    >
      {/* Main Mic Toggle Button */}
      <button
        type="button"
        onClick={voice.toggleListening}
        title={
          voice.isListening
            ? `Stop Voice Bible Search (${activeMeta.label}) — Alt+M`
            : `Start Voice Bible Search (${activeMeta.label}) — Triggers only on Chapter + Verse — Alt+M`
        }
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
          height: compact ? "28px" : "34px",
          padding: compact ? "0 8px" : "0 11px",
          borderRadius: "7px",
          border: voice.isListening
            ? "1.5px solid #ef4444"
            : `1px solid ${activeMeta.color}55`,
          background: voice.isListening
            ? "rgba(239, 68, 68, 0.22)"
            : activeMeta.bg,
          color: voice.isListening ? "#fca5a5" : activeMeta.color,
          fontSize: compact ? "11px" : "12px",
          fontWeight: 800,
          cursor: "pointer",
          transition: "all 0.15s ease",
          boxShadow: voice.isListening
            ? "0 0 14px rgba(239, 68, 68, 0.35)"
            : "none",
          whiteSpace: "nowrap",
        }}
      >
        {voice.isAnalyzingAI ? (
          <Loader2
            size={compact ? 13 : 14}
            style={{ animation: "spin 1s linear infinite" }}
          />
        ) : voice.isListening ? (
          <Mic size={compact ? 13 : 14} color="#f87171" />
        ) : (
          <MicOff size={compact ? 13 : 14} />
        )}
        <span>
          {voice.isListening
            ? voice.isAnalyzingAI
              ? "Analyzing..."
              : compact
              ? "Live"
              : `Listening (${activeMeta.label})`
            : compact
            ? "Voice"
            : `Voice • ${activeMeta.label}`}
        </span>
      </button>

      {/* Live Transcription & Detection Console Toggle */}
      <button
        type="button"
        onClick={() => setConsoleOpen((prev) => !prev)}
        title={
          consoleOpen
            ? "Hide Voice Transcription & Verse Detection Console"
            : "Show Voice Transcription & Verse Detection Console"
        }
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: compact ? "26px" : "30px",
          height: compact ? "28px" : "34px",
          borderRadius: "7px",
          border: consoleOpen
            ? "1px solid #38bdf8"
            : detectionCount > 0
            ? "1px solid rgba(52, 211, 153, 0.45)"
            : "1px solid rgba(255, 255, 255, 0.12)",
          background: consoleOpen
            ? "rgba(56, 189, 248, 0.2)"
            : detectionCount > 0
            ? "rgba(16, 185, 129, 0.14)"
            : "rgba(255, 255, 255, 0.05)",
          color: consoleOpen
            ? "#38bdf8"
            : detectionCount > 0
            ? "#34d399"
            : "#94a3b8",
          cursor: "pointer",
          padding: 0,
        }}
      >
        <Terminal size={13} />
        {detectionCount > 0 && !consoleOpen && (
          <span
            style={{
              position: "absolute",
              top: "-4px",
              right: "-4px",
              minWidth: "14px",
              height: "14px",
              padding: "0 3px",
              borderRadius: "999px",
              background: "#10b981",
              color: "#022c22",
              fontSize: "9px",
              fontWeight: 900,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
            }}
          >
            {detectionCount > 99 ? "99+" : detectionCount}
          </span>
        )}
      </button>

      {/* Provider & Options Popover Trigger */}
      <button
        type="button"
        onClick={() => setPopoverOpen((prev) => !prev)}
        title="Voice Provider (Browser / Gemini / OpenAI) & Options"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: compact ? "26px" : "30px",
          height: compact ? "28px" : "34px",
          borderRadius: "7px",
          border: popoverOpen
            ? "1px solid #38bdf8"
            : "1px solid rgba(255, 255, 255, 0.12)",
          background: popoverOpen
            ? "rgba(56, 189, 248, 0.2)"
            : "rgba(255, 255, 255, 0.05)",
          color: popoverOpen ? "#38bdf8" : "#94a3b8",
          cursor: "pointer",
          padding: 0,
        }}
      >
        <SlidersHorizontal size={13} />
      </button>

      {/* Floating Status / Switcher Popover */}
      {(popoverOpen || voice.error) && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "310px",
            background: "#0f172a",
            border: "1.5px solid rgba(56, 189, 248, 0.35)",
            borderRadius: "10px",
            padding: "12px",
            boxShadow:
              "0 20px 44px rgba(0, 0, 0, 0.85), 0 0 20px rgba(56, 189, 248, 0.15)",
            zIndex: 140,
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Sparkles size={13} color="#38bdf8" />
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 800,
                  color: "#f8fafc",
                }}
              >
                Voice Bible Search
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                voice.clearError();
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "#94a3b8",
                cursor: "pointer",
                padding: "2px",
                display: "flex",
              }}
            >
              <X size={13} />
            </button>
          </div>

          <div
            style={{
              fontSize: "10.5px",
              color: "#94a3b8",
              lineHeight: 1.4,
            }}
          >
            Strictly triggers only when a valid <strong>Book + Chapter + Verse</strong>{" "}
            is spoken (e.g. &ldquo;Romans chapter 8 verse 28&rdquo;).
          </div>

          {/* 1-Click Provider Switcher */}
          <div>
            <div
              style={{
                fontSize: "10px",
                fontWeight: 800,
                color: "#64748b",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: "5px",
              }}
            >
              Recognition Engine
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "5px" }}>
              {(["browser", "gemini", "openai"] as VoiceProvider[]).map((p) => {
                const meta = PROVIDER_META[p];
                const isSelected = voice.provider === p;
                const configured = isProviderConfigured(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => voice.setProvider(p)}
                    style={{
                      padding: "6px 6px",
                      borderRadius: "7px",
                      border: isSelected
                        ? `1.5px solid ${meta.color}`
                        : "1px solid rgba(255, 255, 255, 0.1)",
                      background: isSelected
                        ? meta.bg
                        : "rgba(255, 255, 255, 0.03)",
                      color: isSelected ? "#ffffff" : "#94a3b8",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "2px",
                    }}
                  >
                    <span>{meta.label}</span>
                    <span
                      style={{
                        fontSize: "9px",
                        color: configured ? "#34d399" : "#f59e0b",
                        fontWeight: 700,
                      }}
                    >
                      {p === "browser"
                        ? configured
                          ? "Free"
                          : "Unsupported"
                        : configured
                        ? "Ready"
                        : "Needs Key"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Capture Mode Switcher (for Gemini & OpenAI) */}
          {voice.provider !== "browser" && (
            <div>
              <div
                style={{
                  fontSize: "10px",
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  marginBottom: "5px",
                }}
              >
                AI Capture Mode
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px" }}>
                <button
                  type="button"
                  onClick={() => voice.setCaptureMode("hybrid")}
                  style={{
                    padding: "6px 8px",
                    borderRadius: "6px",
                    border:
                      voice.captureMode === "hybrid"
                        ? "1px solid #38bdf8"
                        : "1px solid rgba(255, 255, 255, 0.1)",
                    background:
                      voice.captureMode === "hybrid"
                        ? "rgba(56, 189, 248, 0.16)"
                        : "rgba(255, 255, 255, 0.03)",
                    color: voice.captureMode === "hybrid" ? "#e0f2fe" : "#94a3b8",
                    fontSize: "10.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>Hybrid (Fast)</div>
                  <div style={{ fontSize: "9px", opacity: 0.75, fontWeight: 500 }}>
                    Local + AI on hard cases
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => voice.setCaptureMode("audio")}
                  style={{
                    padding: "6px 8px",
                    borderRadius: "6px",
                    border:
                      voice.captureMode === "audio"
                        ? "1px solid #a78bfa"
                        : "1px solid rgba(255, 255, 255, 0.1)",
                    background:
                      voice.captureMode === "audio"
                        ? "rgba(167, 139, 250, 0.16)"
                        : "rgba(255, 255, 255, 0.03)",
                    color: voice.captureMode === "audio" ? "#ede9fe" : "#94a3b8",
                    fontSize: "10.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>Direct Audio</div>
                  <div style={{ fontSize: "9px", opacity: 0.75, fontWeight: 500 }}>
                    Best for accents &amp; noise
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Auto-Go-Live Safety Toggle */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "7px 9px",
              borderRadius: "7px",
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              cursor: "pointer",
            }}
          >
            <div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#e2e8f0" }}>
                Auto Go Live on Detection
              </div>
              <div style={{ fontSize: "9.5px", color: "#94a3b8" }}>
                {voice.autoGoLive
                  ? "Hands-free: sends verse directly to Live"
                  : "Safe mode: loads into Preview/Table only"}
              </div>
            </div>
            <input
              type="checkbox"
              checked={voice.autoGoLive}
              onChange={(e) => voice.setAutoGoLive(e.target.checked)}
              style={{ accentColor: "#38bdf8", width: "15px", height: "15px" }}
            />
          </label>

          {/* Error Banner */}
          {voice.error && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "6px",
                padding: "7px 9px",
                borderRadius: "7px",
                background: "rgba(239, 68, 68, 0.14)",
                border: "1px solid rgba(239, 68, 68, 0.4)",
                color: "#fca5a5",
                fontSize: "11px",
                lineHeight: 1.35,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: "1px" }} />
              <span>{voice.error}</span>
            </div>
          )}

          {/* Live Transcript & Last Detected Reference */}
          {(voice.isListening || voice.lastDetectedRef) && (
            <div
              style={{
                padding: "8px 9px",
                borderRadius: "7px",
                background: "rgba(2, 6, 23, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              {voice.isListening && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "10.5px",
                    color: "#94a3b8",
                  }}
                >
                  <Radio size={12} color="#ef4444" />
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1,
                    }}
                  >
                    {voice.liveTranscript || "Listening for Book + Chapter + Verse..."}
                  </span>
                </div>
              )}

              {voice.lastDetectedRef && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    paddingTop: voice.isListening ? "5px" : 0,
                    borderTop: voice.isListening
                      ? "1px solid rgba(255, 255, 255, 0.06)"
                      : "none",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "11.5px",
                      fontWeight: 800,
                      color: "#34d399",
                    }}
                  >
                    <CheckCircle2 size={13} />
                    <span>{voice.lastDetectedRef.formatted}</span>
                    <span
                      style={{
                        fontSize: "9px",
                        padding: "1px 5px",
                        borderRadius: "4px",
                        background: "rgba(52, 211, 153, 0.15)",
                        color: "#6ee7b7",
                        textTransform: "uppercase",
                      }}
                    >
                      {voice.lastDetectedRef.source}
                    </span>
                  </div>
                  {!voice.autoGoLive && onGoLiveDetected && (
                    <button
                      type="button"
                      onClick={() =>
                        onGoLiveDetected(
                          voice.lastDetectedRef!.formatted,
                          voice.lastDetectedRef!.version,
                        )
                      }
                      style={{
                        padding: "3px 7px",
                        borderRadius: "5px",
                        border: "1px solid rgba(56, 189, 248, 0.5)",
                        background: "rgba(56, 189, 248, 0.2)",
                        color: "#38bdf8",
                        fontSize: "10px",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      Go Live
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer Action: Open Console + Configure API Keys */}
          <button
            type="button"
            onClick={() => {
              setPopoverOpen(false);
              setConsoleOpen(true);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "7px 10px",
              borderRadius: "7px",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              background: "rgba(56, 189, 248, 0.12)",
              color: "#7dd3fc",
              fontSize: "11px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Terminal size={13} color="#38bdf8" />
            <span>Open Live Transcription Console</span>
          </button>

          {onOpenVoiceSettings && (
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                onOpenVoiceSettings();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "7px 10px",
                borderRadius: "7px",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(255, 255, 255, 0.05)",
                color: "#cbd5e1",
                fontSize: "11px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Settings size={13} color="#38bdf8" />
              <span>Configure Gemini &amp; OpenAI Keys</span>
            </button>
          )}
        </div>
      )}

      {/* Docked Live Transcription & Scripture Detection Console */}
      <VoiceScriptureConsole
        voice={voice}
        isOpen={consoleOpen}
        onClose={() => setConsoleOpen(false)}
        onLoadDetected={onLoadDetected}
        onGoLiveDetected={onGoLiveDetected}
      />
    </div>
  );
};
