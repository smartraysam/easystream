import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Terminal,
  Mic,
  MicOff,
  Trash2,
  X,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  CheckCircle2,
  Sparkles,
  AlertTriangle,
  Radio,
  Loader2,
  Play,
  Eye,
  ArrowDown,
  GripHorizontal,
} from "lucide-react";
import {
  UseVoiceScriptureSearchReturn,
  VoiceConsoleEntry,
  VoiceProvider,
} from "../../hooks/useVoiceScriptureSearch";

export interface VoiceScriptureConsoleProps {
  voice: UseVoiceScriptureSearchReturn;
  isOpen: boolean;
  onClose: () => void;
  onLoadDetected?: (formattedRef: string, version?: string | null) => void;
  onGoLiveDetected?: (formattedRef: string, version?: string | null) => void;
}

type ConsoleFilter = "all" | "transcript" | "detection";

const PROVIDER_COLORS: Record<VoiceProvider, { color: string; bg: string; label: string }> = {
  browser: {
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.16)",
    label: "BROWSER",
  },
  gemini: {
    color: "#a78bfa",
    bg: "rgba(167, 139, 250, 0.18)",
    label: "GEMINI",
  },
  openai: {
    color: "#34d399",
    bg: "rgba(52, 211, 153, 0.18)",
    label: "OPENAI",
  },
};

function formatConsoleTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const VoiceScriptureConsole: React.FC<VoiceScriptureConsoleProps> = ({
  voice,
  isOpen,
  onClose,
  onLoadDetected,
  onGoLiveDetected,
}) => {
  const [filter, setFilter] = useState<ConsoleFilter>("all");
  const [isMinimized, setIsMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const clampPosition = (x: number, y: number) => {
    const el = panelRef.current;
    const width = el?.offsetWidth || 580;
    const height = el?.offsetHeight || 310;
    const pad = 8;
    const maxX = Math.max(pad, window.innerWidth - width - pad);
    const maxY = Math.max(pad, window.innerHeight - height - pad);
    return {
      x: Math.min(Math.max(pad, x), maxX),
      y: Math.min(Math.max(pad, y), maxY),
    };
  };

  // Dragging via header pointer events
  useEffect(() => {
    if (!isDragging) return;
    const handlePointerMove = (e: PointerEvent) => {
      const next = clampPosition(
        e.clientX - dragOffsetRef.current.x,
        e.clientY - dragOffsetRef.current.y,
      );
      setPosition(next);
    };
    const handlePointerUp = () => {
      setIsDragging(false);
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isDragging]);

  // Keep custom position inside viewport on window resize or size toggle
  useEffect(() => {
    if (!position) return;
    const keepInBounds = () => {
      setPosition((prev) => (prev ? clampPosition(prev.x, prev.y) : null));
    };
    keepInBounds();
    window.addEventListener("resize", keepInBounds);
    return () => window.removeEventListener("resize", keepInBounds);
  }, [isExpanded, isMinimized, Boolean(position)]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragOffsetRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    setPosition({ x: rect.left, y: rect.top });
    setIsDragging(true);
    e.preventDefault();
  };

  const detectionCount = useMemo(
    () => voice.consoleLogs.filter((l) => l.kind === "detection").length,
    [voice.consoleLogs],
  );

  const transcriptCount = useMemo(
    () => voice.consoleLogs.filter((l) => l.kind === "transcript").length,
    [voice.consoleLogs],
  );

  const filteredLogs = useMemo(() => {
    if (filter === "all") return voice.consoleLogs;
    if (filter === "transcript") {
      return voice.consoleLogs.filter(
        (l) => l.kind === "transcript" || l.kind === "ai",
      );
    }
    return voice.consoleLogs.filter((l) => l.kind === "detection");
  }, [filter, voice.consoleLogs]);

  // Auto-scroll to newest entry when pinned to bottom
  useEffect(() => {
    if (!isOpen || isMinimized || !autoScroll) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [filteredLogs.length, voice.interimTranscript, isOpen, isMinimized, autoScroll]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAutoScroll(distanceFromBottom < 36);
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setAutoScroll(true);
  };

  if (!isOpen || typeof document === "undefined") return null;

  const provMeta = PROVIDER_COLORS[voice.provider];

  const renderBadge = (entry: VoiceConsoleEntry) => {
    switch (entry.kind) {
      case "detection":
        return (
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "4px",
              background: "rgba(16, 185, 129, 0.22)",
              border: "1px solid rgba(52, 211, 153, 0.45)",
              color: "#34d399",
              letterSpacing: "0.04em",
              flexShrink: 0,
            }}
          >
            VERSE
          </span>
        );
      case "transcript":
        return (
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "4px",
              background: "rgba(56, 189, 248, 0.16)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              color: "#38bdf8",
              letterSpacing: "0.04em",
              flexShrink: 0,
            }}
          >
            WORDS
          </span>
        );
      case "ai":
        return (
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "4px",
              background: "rgba(167, 139, 250, 0.2)",
              border: "1px solid rgba(167, 139, 250, 0.4)",
              color: "#c4b5fd",
              letterSpacing: "0.04em",
              flexShrink: 0,
            }}
          >
            AI
          </span>
        );
      case "error":
        return (
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "4px",
              background: "rgba(239, 68, 68, 0.2)",
              border: "1px solid rgba(239, 68, 68, 0.45)",
              color: "#fca5a5",
              letterSpacing: "0.04em",
              flexShrink: 0,
            }}
          >
            ERR
          </span>
        );
      default:
        return (
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "4px",
              background: "rgba(148, 163, 184, 0.14)",
              border: "1px solid rgba(148, 163, 184, 0.25)",
              color: "#94a3b8",
              letterSpacing: "0.04em",
              flexShrink: 0,
            }}
          >
            SYS
          </span>
        );
    }
  };

  const panelWidth = isMinimized ? "520px" : isExpanded ? "780px" : "580px";
  const panelHeight = isMinimized ? "auto" : isExpanded ? "440px" : "310px";

  const consoleNode = (
    <div
      ref={panelRef}
      style={{
        position: "fixed",
        ...(position
          ? { left: `${position.x}px`, top: `${position.y}px` }
          : { right: "16px", bottom: "16px" }),
        width: `min(${panelWidth}, calc(100vw - 32px))`,
        height: panelHeight,
        maxHeight: "calc(100vh - 80px)",
        background: "rgba(9, 13, 22, 0.97)",
        border: voice.isListening
          ? "1.5px solid rgba(56, 189, 248, 0.55)"
          : "1.5px solid rgba(148, 163, 184, 0.28)",
        borderRadius: "12px",
        boxShadow: isDragging
          ? "0 28px 70px rgba(0, 0, 0, 0.9), 0 0 28px rgba(56, 189, 248, 0.25)"
          : "0 24px 60px rgba(0, 0, 0, 0.82), 0 0 24px rgba(14, 165, 233, 0.14)",
        backdropFilter: "blur(12px)",
        zIndex: 220,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        color: "#e2e8f0",
        userSelect: isDragging ? "none" : "auto",
        fontFamily:
          'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* Header Bar (Drag Handle) */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          setPosition(null);
        }}
        title="Drag to move • Double-click to reset position"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          padding: "8px 12px",
          background: "rgba(15, 23, 42, 0.96)",
          borderBottom: isMinimized
            ? "none"
            : "1px solid rgba(255, 255, 255, 0.08)",
          flexShrink: 0,
          cursor: isDragging ? "grabbing" : "grab",
          touchAction: "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
          <GripHorizontal size={14} color="#64748b" style={{ flexShrink: 0 }} />
          <Terminal size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
          <span
            style={{
              fontSize: "12px",
              fontWeight: 800,
              color: "#f8fafc",
              letterSpacing: "0.01em",
              whiteSpace: "nowrap",
            }}
          >
            Voice Scripture Console
          </span>

          {/* Live Status Pill */}
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "2px 7px",
              borderRadius: "999px",
              fontSize: "10px",
              fontWeight: 800,
              background: voice.isAnalyzingAI
                ? "rgba(167, 139, 250, 0.2)"
                : voice.isListening
                ? "rgba(239, 68, 68, 0.2)"
                : "rgba(148, 163, 184, 0.12)",
              border: voice.isAnalyzingAI
                ? "1px solid rgba(167, 139, 250, 0.45)"
                : voice.isListening
                ? "1px solid rgba(239, 68, 68, 0.5)"
                : "1px solid rgba(148, 163, 184, 0.2)",
              color: voice.isAnalyzingAI
                ? "#c4b5fd"
                : voice.isListening
                ? "#fca5a5"
                : "#94a3b8",
              whiteSpace: "nowrap",
            }}
          >
            {voice.isAnalyzingAI ? (
              <Loader2 size={10} style={{ animation: "spin 1s linear infinite" }} />
            ) : (
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  background: voice.isListening ? "#ef4444" : "#64748b",
                  boxShadow: voice.isListening ? "0 0 8px #ef4444" : "none",
                }}
              />
            )}
            {voice.isAnalyzingAI
              ? "ANALYZING"
              : voice.isListening
              ? "LISTENING"
              : "STANDBY"}
          </span>

          {/* Provider Badge */}
          <span
            style={{
              fontSize: "9.5px",
              fontWeight: 800,
              padding: "2px 6px",
              borderRadius: "5px",
              background: provMeta.bg,
              color: provMeta.color,
              whiteSpace: "nowrap",
            }}
          >
            {provMeta.label}
          </span>

          {/* Audio Level Meter (Direct Audio VAD) */}
          {voice.isListening && voice.audioLevel > 0 && (
            <div
              title="Microphone input level"
              style={{
                width: "36px",
                height: "6px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.08)",
                overflow: "hidden",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: `${Math.round(Math.min(1, voice.audioLevel) * 100)}%`,
                  height: "100%",
                  background: "linear-gradient(90deg, #38bdf8, #34d399)",
                  transition: "width 80ms linear",
                }}
              />
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          <button
            type="button"
            onClick={voice.toggleListening}
            title={voice.isListening ? "Stop Listening (Alt+M)" : "Start Listening (Alt+M)"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 8px",
              borderRadius: "6px",
              border: voice.isListening
                ? "1px solid rgba(239, 68, 68, 0.55)"
                : "1px solid rgba(56, 189, 248, 0.45)",
              background: voice.isListening
                ? "rgba(239, 68, 68, 0.18)"
                : "rgba(56, 189, 248, 0.16)",
              color: voice.isListening ? "#fca5a5" : "#38bdf8",
              fontSize: "10.5px",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {voice.isListening ? <MicOff size={11} /> : <Mic size={11} />}
            <span>{voice.isListening ? "Stop" : "Listen"}</span>
          </button>

          {!isMinimized && (
            <>
              <button
                type="button"
                onClick={voice.clearConsoleLogs}
                title="Clear console output"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "24px",
                  height: "24px",
                  borderRadius: "6px",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  background: "rgba(255, 255, 255, 0.04)",
                  color: "#94a3b8",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                <Trash2 size={12} />
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                title={isExpanded ? "Compact size" : "Expand console"}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "24px",
                  height: "24px",
                  borderRadius: "6px",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  background: "rgba(255, 255, 255, 0.04)",
                  color: "#94a3b8",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {isExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsMinimized((prev) => !prev)}
            title={isMinimized ? "Expand console" : "Minimize to ticker"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "24px",
              height: "24px",
              borderRadius: "6px",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              background: "rgba(255, 255, 255, 0.04)",
              color: "#94a3b8",
              cursor: "pointer",
              padding: 0,
            }}
          >
            {isMinimized ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close console (mic continues if active)"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "24px",
              height: "24px",
              borderRadius: "6px",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              background: "rgba(255, 255, 255, 0.04)",
              color: "#94a3b8",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Minimized Ticker Strip */}
      {isMinimized ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            padding: "6px 12px",
            borderTop: "1px solid rgba(255, 255, 255, 0.06)",
            background: "rgba(2, 6, 23, 0.9)",
            fontSize: "11.5px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              minWidth: 0,
              flex: 1,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              color: voice.interimTranscript ? "#f8fafc" : "#94a3b8",
            }}
          >
            <Radio
              size={12}
              color={voice.isListening ? "#38bdf8" : "#64748b"}
              style={{ flexShrink: 0 }}
            />
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {voice.interimTranscript ||
                voice.liveTranscript ||
                "Waiting for spoken words..."}
            </span>
          </div>

          {voice.lastDetectedRef && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "2px 7px",
                  borderRadius: "5px",
                  background: "rgba(16, 185, 129, 0.18)",
                  border: "1px solid rgba(52, 211, 153, 0.45)",
                  color: "#34d399",
                  fontSize: "11px",
                  fontWeight: 800,
                }}
              >
                <CheckCircle2 size={11} />
                {voice.lastDetectedRef.formatted}
              </span>
              {onGoLiveDetected && (
                <button
                  type="button"
                  onClick={() =>
                    onGoLiveDetected(
                      voice.lastDetectedRef!.formatted,
                      voice.lastDetectedRef!.version,
                    )
                  }
                  style={{
                    padding: "2px 7px",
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
      ) : (
        <>
          {/* Live Transcribed Words + Latest Detection Banner */}
          <div
            style={{
              padding: "8px 12px",
              background: "rgba(2, 6, 23, 0.92)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              flexShrink: 0,
            }}
          >
            {/* Current Live Speech Line */}
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
              }}
            >
              <span
                style={{
                  fontSize: "9.5px",
                  fontWeight: 800,
                  padding: "2px 6px",
                  borderRadius: "4px",
                  background: voice.interimTranscript
                    ? "rgba(56, 189, 248, 0.22)"
                    : "rgba(148, 163, 184, 0.12)",
                  color: voice.interimTranscript ? "#38bdf8" : "#94a3b8",
                  letterSpacing: "0.05em",
                  whiteSpace: "nowrap",
                  marginTop: "1px",
                }}
              >
                {voice.interimTranscript ? "LIVE WORDS" : "TRANSCRIPT"}
              </span>

              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: "12.5px",
                  lineHeight: 1.4,
                  fontFamily:
                    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  color: voice.interimTranscript
                    ? "#f8fafc"
                    : voice.liveTranscript
                    ? "#cbd5e1"
                    : "#64748b",
                  wordBreak: "break-word",
                }}
              >
                {voice.interimTranscript ? (
                  <>
                    <span>{voice.interimTranscript}</span>
                    <span
                      style={{
                        display: "inline-block",
                        width: "7px",
                        height: "13px",
                        marginLeft: "4px",
                        background: "#38bdf8",
                        verticalAlign: "middle",
                        opacity: 0.85,
                      }}
                    />
                  </>
                ) : voice.liveTranscript ? (
                  <span>&ldquo;{voice.liveTranscript}&rdquo;</span>
                ) : (
                  <span>
                    {voice.isListening
                      ? "Listening for spoken words (e.g. \"Romans chapter 8 verse 28\")..."
                      : "Press Listen (Alt+M) to transcribe speech and detect Bible verses."}
                  </span>
                )}
              </div>
            </div>

            {/* Pending Debounce Candidate OR Last Detected Verse */}
            {(voice.pendingCandidate || voice.lastDetectedRef) && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  paddingTop: "5px",
                  borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                  {voice.pendingCandidate ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        fontSize: "11px",
                        fontWeight: 800,
                        color: "#fbbf24",
                      }}
                    >
                      <Sparkles size={12} />
                      Confirming: {voice.pendingCandidate.formatted}
                      {voice.pendingCandidate.version
                        ? ` (${voice.pendingCandidate.version})`
                        : ""}
                      ...
                    </span>
                  ) : voice.lastDetectedRef ? (
                    <>
                      <span
                        style={{
                          fontSize: "9.5px",
                          fontWeight: 800,
                          color: "#64748b",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                        }}
                      >
                        Last Detected:
                      </span>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "12px",
                          fontWeight: 800,
                          color: "#34d399",
                        }}
                      >
                        <CheckCircle2 size={13} />
                        {voice.lastDetectedRef.formatted}
                        {voice.lastDetectedRef.version
                          ? ` (${voice.lastDetectedRef.version})`
                          : ""}
                      </span>
                      <span
                        style={{
                          fontSize: "9.5px",
                          padding: "1px 5px",
                          borderRadius: "4px",
                          background: "rgba(52, 211, 153, 0.14)",
                          color: "#6ee7b7",
                          fontWeight: 700,
                          textTransform: "uppercase",
                        }}
                      >
                        {voice.lastDetectedRef.source} •{" "}
                        {Math.round(voice.lastDetectedRef.confidence * 100)}%
                      </span>
                    </>
                  ) : null}
                </div>

                {voice.lastDetectedRef && !voice.pendingCandidate && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                    {onLoadDetected && (
                      <button
                        type="button"
                        onClick={() =>
                          onLoadDetected(
                            voice.lastDetectedRef!.formatted,
                            voice.lastDetectedRef!.version,
                          )
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "3px 7px",
                          borderRadius: "5px",
                          border: "1px solid rgba(148, 163, 184, 0.35)",
                          background: "rgba(148, 163, 184, 0.12)",
                          color: "#e2e8f0",
                          fontSize: "10px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        <Eye size={10} />
                        Preview
                      </button>
                    )}
                    {onGoLiveDetected && (
                      <button
                        type="button"
                        onClick={() =>
                          onGoLiveDetected(
                            voice.lastDetectedRef!.formatted,
                            voice.lastDetectedRef!.version,
                          )
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "3px 8px",
                          borderRadius: "5px",
                          border: "1px solid rgba(56, 189, 248, 0.55)",
                          background: "rgba(56, 189, 248, 0.22)",
                          color: "#38bdf8",
                          fontSize: "10px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        <Play size={10} />
                        Go Live
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Filter Toolbar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "5px 12px",
              background: "rgba(15, 23, 42, 0.65)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
              {(
                [
                  { id: "all", label: `All (${voice.consoleLogs.length})` },
                  { id: "transcript", label: `Words (${transcriptCount})` },
                  { id: "detection", label: `Verses (${detectionCount})` },
                ] as { id: ConsoleFilter; label: string }[]
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    style={{
                      padding: "2px 8px",
                      borderRadius: "5px",
                      border: active
                        ? "1px solid rgba(56, 189, 248, 0.5)"
                        : "1px solid transparent",
                      background: active
                        ? "rgba(56, 189, 248, 0.18)"
                        : "rgba(255, 255, 255, 0.03)",
                      color: active ? "#38bdf8" : "#94a3b8",
                      fontSize: "10.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: "10px", color: "#64748b", fontWeight: 600 }}>
              Mode:{" "}
              <span style={{ color: voice.autoGoLive ? "#34d399" : "#cbd5e1" }}>
                {voice.autoGoLive ? "Auto Go Live" : "Safe Preview"}
              </span>
            </div>
          </div>

          {/* Scrollable Console Feed */}
          <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex" }}>
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "8px 10px",
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: "11.5px",
              }}
            >
              {filteredLogs.length === 0 ? (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                    color: "#64748b",
                    padding: "20px",
                    textAlign: "center",
                    fontFamily:
                      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
                  }}
                >
                  <Terminal size={20} color="#475569" />
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#94a3b8" }}>
                    {filter === "detection"
                      ? "No scripture verses detected yet"
                      : filter === "transcript"
                      ? "No transcribed words yet"
                      : "Console ready for live transcription"}
                  </div>
                  <div style={{ fontSize: "11px", color: "#64748b", maxWidth: "360px" }}>
                    Spoken words appear here in real time, and detected{" "}
                    <strong>Book + Chapter + Verse</strong> references are highlighted
                    with 1-click Preview &amp; Go Live actions.
                  </div>
                </div>
              ) : (
                filteredLogs.map((entry) => {
                  const isDetection = entry.kind === "detection" && entry.reference;
                  const isError = entry.kind === "error";

                  return (
                    <div
                      key={entry.id}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "8px",
                        padding: isDetection ? "7px 8px" : "4px 6px",
                        borderRadius: "6px",
                        background: isDetection
                          ? "rgba(16, 185, 129, 0.1)"
                          : isError
                          ? "rgba(239, 68, 68, 0.1)"
                          : "rgba(255, 255, 255, 0.02)",
                        border: isDetection
                          ? "1px solid rgba(52, 211, 153, 0.32)"
                          : isError
                          ? "1px solid rgba(239, 68, 68, 0.3)"
                          : "1px solid rgba(255, 255, 255, 0.04)",
                      }}
                    >
                      <span
                        style={{
                          color: "#64748b",
                          fontSize: "10.5px",
                          flexShrink: 0,
                          marginTop: "1px",
                        }}
                      >
                        {formatConsoleTime(entry.timestamp)}
                      </span>

                      {renderBadge(entry)}

                      <div style={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>
                        {isDetection && entry.reference ? (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "4px",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "8px",
                                flexWrap: "wrap",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  flexWrap: "wrap",
                                }}
                              >
                                <span
                                  style={{
                                    color: "#34d399",
                                    fontWeight: 800,
                                    fontSize: "12.5px",
                                  }}
                                >
                                  {entry.reference.formatted}
                                  {entry.reference.version
                                    ? ` (${entry.reference.version})`
                                    : ""}
                                </span>
                                <span
                                  style={{
                                    fontSize: "9.5px",
                                    padding: "1px 5px",
                                    borderRadius: "4px",
                                    background: entry.autoWentLive
                                      ? "rgba(239, 68, 68, 0.2)"
                                      : "rgba(56, 189, 248, 0.16)",
                                    color: entry.autoWentLive ? "#fca5a5" : "#7dd3fc",
                                    fontWeight: 800,
                                  }}
                                >
                                  {entry.autoWentLive ? "AUTO-LIVE" : "PREVIEWED"}
                                </span>
                                <span style={{ fontSize: "10px", color: "#94a3b8" }}>
                                  {entry.reference.source.toUpperCase()} •{" "}
                                  {Math.round(entry.reference.confidence * 100)}%
                                </span>
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "4px",
                                }}
                              >
                                {onLoadDetected && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onLoadDetected(
                                        entry.reference!.formatted,
                                        entry.reference!.version,
                                      )
                                    }
                                    style={{
                                      padding: "2px 6px",
                                      borderRadius: "4px",
                                      border: "1px solid rgba(148, 163, 184, 0.3)",
                                      background: "rgba(148, 163, 184, 0.12)",
                                      color: "#e2e8f0",
                                      fontSize: "10px",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Load
                                  </button>
                                )}
                                {onGoLiveDetected && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onGoLiveDetected(
                                        entry.reference!.formatted,
                                        entry.reference!.version,
                                      )
                                    }
                                    style={{
                                      padding: "2px 6px",
                                      borderRadius: "4px",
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
                            </div>

                            {entry.reference.matchedText && (
                              <div style={{ fontSize: "10.5px", color: "#94a3b8" }}>
                                matched: &ldquo;
                                <span style={{ color: "#e2e8f0" }}>
                                  {entry.reference.matchedText}
                                </span>
                                &rdquo;
                              </div>
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              color: isError
                                ? "#fca5a5"
                                : entry.kind === "transcript"
                                ? "#f1f5f9"
                                : entry.kind === "ai"
                                ? "#ddd6fe"
                                : "#94a3b8",
                              lineHeight: 1.4,
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            {isError && (
                              <AlertTriangle
                                size={12}
                                style={{ flexShrink: 0, color: "#f87171" }}
                              />
                            )}
                            <span>{entry.text}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Scroll-to-latest pill when user scrolls up */}
            {!autoScroll && filteredLogs.length > 0 && (
              <button
                type="button"
                onClick={scrollToBottom}
                style={{
                  position: "absolute",
                  bottom: "10px",
                  right: "14px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "4px 9px",
                  borderRadius: "999px",
                  border: "1px solid rgba(56, 189, 248, 0.5)",
                  background: "rgba(15, 23, 42, 0.94)",
                  color: "#38bdf8",
                  fontSize: "10.5px",
                  fontWeight: 800,
                  cursor: "pointer",
                  boxShadow: "0 6px 18px rgba(0, 0, 0, 0.6)",
                }}
              >
                <ArrowDown size={11} />
                Latest
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );

  return createPortal(consoleNode, document.body);
};
