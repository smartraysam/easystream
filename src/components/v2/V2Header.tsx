import React, { useState } from "react";
import {
  Music,
  BookOpen,
  CheckCheck,
  Tv,
  ExternalLink,
  Settings,
  Monitor,
  AlertTriangle,
  X,
  Mic,
  CloudDownload,
} from "lucide-react";
import { AppState, LiveState } from "../../types";
import { MonitorStatus } from "../../utils/screenManager";

interface V2HeaderProps {
  activeTab: "scripture" | "lyrics";
  isConnected: boolean;
  sessionId: string;
  state: AppState;
  liveFeedback: boolean;
  lyricSaveFeedback: string | null;
  showTypographyModal: boolean;
  onUpdateLiveState: (update: Partial<LiveState>) => void;
  onOpenDisplay: () => void;
  onOpenSettings: () => void;
  onOpenRemoteSync?: () => void;
  monitorStatus?: MonitorStatus | null;
  displayPlacementNotice?: { text: string; tone: "success" | "warn" } | null;
  onSelectSecondaryMonitor?: (label: string) => void;
  onMoveStudioToPrimary?: () => void;
  voiceStatus?: { isListening: boolean; provider: string } | null;
  onStopVoice?: () => void;
}

export const V2Header: React.FC<V2HeaderProps> = ({
  activeTab,
  isConnected,
  sessionId,
  state,
  liveFeedback,
  lyricSaveFeedback,
  showTypographyModal,
  onUpdateLiveState,
  onOpenDisplay,
  onOpenSettings,
  onOpenRemoteSync,
  monitorStatus,
  displayPlacementNotice,
  onSelectSecondaryMonitor,
  onMoveStudioToPrimary,
  voiceStatus,
  onStopVoice,
}) => {
  const [dismissedPrimaryNotice, setDismissedPrimaryNotice] = useState(false);

  const hasSecondary = Boolean(
    monitorStatus?.activeSecondaryScreen || monitorStatus?.isExtended,
  );
  const secondaryScreens = monitorStatus?.secondaryScreens || [];
  const activeSecondaryLabel =
    monitorStatus?.activeSecondaryScreen?.label ||
    (hasSecondary ? "Secondary Monitor" : null);
  const showStudioNotOnPrimary =
    Boolean(monitorStatus && !monitorStatus.isStudioOnPrimary) &&
    !dismissedPrimaryNotice;
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "10px 20px",
        background: "rgba(15, 23, 42, 0.95)",
        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        flexShrink: 0,
        zIndex: 30,
        gap: "14px",
      }}
    >
      {/* Left: Branding & Session */}
      <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "8px",
              background:
                activeTab === "lyrics"
                  ? "linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)"
                  : "linear-gradient(135deg, #0ea5e9 0%, #3b82f6 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow:
                activeTab === "lyrics"
                  ? "0 0 16px rgba(139, 92, 246, 0.4)"
                  : "0 0 16px rgba(14, 165, 233, 0.4)",
              transition: "all 0.2s ease",
            }}
          >
            {activeTab === "lyrics" ? (
              <Music size={18} color="#ffffff" />
            ) : (
              <BookOpen size={18} color="#ffffff" />
            )}
          </div>
          <div>
            <div
              style={{
                fontSize: "15px",
                fontWeight: 900,
                letterSpacing: "-0.02em",
                color: "#ffffff",
              }}
            >
              EasyStream{" "}
              <span
                style={{
                  color: activeTab === "lyrics" ? "#a78bfa" : "#38bdf8",
                }}
              >
                V2
              </span>
            </div>
            <div
              style={{ fontSize: "10px", color: "#94a3b8", fontWeight: 600 }}
            >
              {activeTab === "lyrics"
                ? "Worship Lyrics Presenter"
                : "Scripture & Countdown Presenter"}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "3px 10px",
            background: "rgba(255, 255, 255, 0.04)",
            borderRadius: "999px",
            border: "1px solid rgba(255, 255, 255, 0.08)",
            fontSize: "11px",
            color: "#94a3b8",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: isConnected ? "#10b981" : "#ef4444",
              boxShadow: isConnected ? "0 0 8px #10b981" : "none",
            }}
          />
          <span>
            Session: <strong>{sessionId}</strong>
          </span>
        </div>
      </div>

      {/* Right Actions: Display Screen & Studio Switcher */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        {voiceStatus?.isListening && (
          <button
            type="button"
            onClick={onStopVoice}
            title="Voice Bible Search is active — click to stop listening"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 10px",
              borderRadius: "999px",
              background: "rgba(239, 68, 68, 0.18)",
              border: "1px solid rgba(239, 68, 68, 0.55)",
              color: "#fca5a5",
              fontSize: "11px",
              fontWeight: 800,
              cursor: "pointer",
              boxShadow: "0 0 12px rgba(239, 68, 68, 0.3)",
              whiteSpace: "nowrap",
            }}
          >
            <Mic size={13} color="#f87171" />
            <span>
              Voice Live ({voiceStatus.provider.toUpperCase()})
            </span>
            <X size={11} />
          </button>
        )}
        {liveFeedback && (
          <span
            style={{
              fontSize: "12px",
              color: "#34d399",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              fontWeight: 700,
            }}
          >
            <CheckCheck size={16} /> Sent Live!
          </span>
        )}
        {lyricSaveFeedback && (
          <span
            style={{
              fontSize: "12px",
              color: "#c084fc",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              fontWeight: 700,
            }}
          >
            <CheckCheck size={16} /> {lyricSaveFeedback}
          </span>
        )}
        {displayPlacementNotice && (
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              padding: "4px 9px",
              borderRadius: "6px",
              background:
                displayPlacementNotice.tone === "success"
                  ? "rgba(16, 185, 129, 0.16)"
                  : "rgba(245, 158, 11, 0.16)",
              border:
                displayPlacementNotice.tone === "success"
                  ? "1px solid rgba(16, 185, 129, 0.45)"
                  : "1px solid rgba(245, 158, 11, 0.45)",
              color:
                displayPlacementNotice.tone === "success"
                  ? "#34d399"
                  : "#fbbf24",
              whiteSpace: "nowrap",
            }}
          >
            {displayPlacementNotice.text}
          </span>
        )}

        {/* Clear Text & Blackout Toggles & Typography Settings */}
        <div style={{ display: "flex", gap: "4px" }}>
          <button
            onClick={() =>
              onUpdateLiveState({ isClearText: !state.liveState.isClearText })
            }
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              background: state.liveState.isClearText
                ? "#f59e0b"
                : "rgba(255, 255, 255, 0.06)",
              color: state.liveState.isClearText ? "#000000" : "#cbd5e1",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              fontSize: "11px",
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Clear scripture text from display (keeps background)"
          >
            Clear Text
          </button>
          <button
            onClick={() =>
              onUpdateLiveState({ isBlackout: !state.liveState.isBlackout })
            }
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              background: state.liveState.isBlackout
                ? "#ef4444"
                : "rgba(255, 255, 255, 0.06)",
              color: "#ffffff",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              fontSize: "11px",
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Blackout entire display screen"
          >
            Blackout
          </button>
        </div>

        {/* Notice if Main Studio is currently on a Secondary Monitor */}
        {showStudioNotOnPrimary && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 9px",
              borderRadius: "7px",
              background: "rgba(245, 158, 11, 0.14)",
              border: "1px solid rgba(245, 158, 11, 0.45)",
              color: "#fbbf24",
              fontSize: "11px",
              fontWeight: 700,
            }}
            title="Main Studio should stay on your Primary Monitor so Display uses the Secondary Monitor"
          >
            <AlertTriangle size={13} />
            <span>Studio on Secondary Screen</span>
            {onMoveStudioToPrimary && (
              <button
                type="button"
                onClick={onMoveStudioToPrimary}
                style={{
                  padding: "2px 6px",
                  borderRadius: "4px",
                  background: "rgba(245, 158, 11, 0.25)",
                  border: "1px solid rgba(245, 158, 11, 0.5)",
                  color: "#fef3c7",
                  fontSize: "10px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                Move to Primary
              </button>
            )}
            <button
              type="button"
              onClick={() => setDismissedPrimaryNotice(true)}
              style={{
                background: "transparent",
                border: "none",
                color: "#fbbf24",
                cursor: "pointer",
                padding: 0,
                display: "flex",
                alignItems: "center",
              }}
              title="Dismiss notice"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Secondary Monitor Picker (only shown when 2+ secondary monitors / 3+ total displays are detected) */}
        {secondaryScreens.length > 1 && onSelectSecondaryMonitor && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "5px",
              padding: "3px 8px",
              borderRadius: "7px",
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
            }}
            title="Choose which secondary monitor opens the Live Display"
          >
            <Monitor size={12} color="#38bdf8" />
            <select
              value={monitorStatus?.activeSecondaryScreen?.label || ""}
              onChange={(e) => onSelectSecondaryMonitor(e.target.value)}
              style={{
                background: "transparent",
                color: "#e2e8f0",
                border: "none",
                fontSize: "11px",
                fontWeight: 700,
                outline: "none",
                cursor: "pointer",
                maxWidth: "145px",
              }}
            >
              {secondaryScreens.map((scr, idx) => (
                <option
                  key={`${scr.label}-${idx}`}
                  value={scr.label}
                  style={{ background: "#0f172a", color: "#f8fafc" }}
                >
                  {scr.label || `Display ${idx + 2}`} ({scr.width}x{scr.height})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Quick Display Screen Launcher */}
        <button
          onClick={onOpenDisplay}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "12px",
            padding: "6px 12px",
            borderRadius: "8px",
            background: "rgba(56, 189, 248, 0.15)",
            border: "1px solid rgba(56, 189, 248, 0.4)",
            color: "#38bdf8",
            fontWeight: 700,
            cursor: "pointer",
            transition: "all 0.2s",
          }}
          title={
            activeSecondaryLabel
              ? `Launch Live Display on ${activeSecondaryLabel}`
              : "Launch Fullscreen Display Window on Secondary Monitor (if available)"
          }
        >
          <Tv size={14} />
          <span>Display</span>
          {/* {hasSecondary && (
            <span
              style={{
                fontSize: "9.5px",
                fontWeight: 800,
                padding: "1px 5px",
                borderRadius: "4px",
                background: "rgba(16, 185, 129, 0.2)",
                border: "1px solid rgba(16, 185, 129, 0.45)",
                color: "#34d399",
                letterSpacing: "0.02em",
              }}
            >
              2nd Screen
            </span>
          )} */}
          <ExternalLink size={12} style={{ opacity: 0.7 }} />
        </button>

        {/* Subtle separator */}
        <div
          style={{
            width: "1px",
            height: "20px",
            background: "rgba(255, 255, 255, 0.12)",
            margin: "0 2px",
          }}
        />

        {/* Remote Schedule Sync Button */}
        {onOpenRemoteSync && (
          <button
            onClick={onOpenRemoteSync}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12px",
              padding: "6px 11px",
              borderRadius: "8px",
              background: "rgba(99, 102, 241, 0.14)",
              border: "1px solid rgba(129, 140, 248, 0.35)",
              color: "#a5b4fc",
              fontWeight: 700,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            title="Configure & sync Service Schedule and Timer Rundown from a remote EasyPresenter server"
          >
            <CloudDownload size={14} />
            <span>Remote Sync</span>
          </button>
        )}

        {/* General Settings (Scripture & Lyrics Formatting) Button */}
        <button
          id="v2-general-settings-button"
          onClick={onOpenSettings}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "12px",
            padding: "6px 12px",
            borderRadius: "8px",
            background: showTypographyModal
              ? "rgba(56, 189, 248, 0.25)"
              : "rgba(255, 255, 255, 0.08)",
            border: showTypographyModal
              ? "1.5px solid #38bdf8"
              : "1px solid rgba(255, 255, 255, 0.18)",
            color: showTypographyModal ? "#38bdf8" : "#f1f5f9",
            fontWeight: 700,
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: showTypographyModal
              ? "0 0 12px rgba(56, 189, 248, 0.35)"
              : "none",
          }}
          title="General Settings: Scripture & Lyrics formatting, fonts, colors, and layout"
          aria-label="General Settings"
        >
          <Settings size={14} color="#38bdf8" />
          <span>Settings</span>
        </button>
      </div>
    </header>
  );
};

