import React, { useState, useEffect, useCallback } from 'react';
import {
  CloudDownload,
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  SkipForward,
  Trash2,
  Copy,
  Check,
  Shield,
  Clock,
  History,
  Server,
  RotateCcw,
} from 'lucide-react';

interface LoadedScheduleRecord {
  key: string;
  scheduleId: string;
  scheduleName: string;
  versionHash: string;
  sourceUrl: string;
  remoteSessionId: string;
  localSessionId: string;
  itemCount: number;
  slotCount: number;
  loadedAt: number;
  remoteUpdatedAt: number | null;
}

interface LastSyncInfo {
  checkedAt: number | null;
  status: 'idle' | 'loaded' | 'skipped' | 'error';
  message: string;
  scheduleId?: string | null;
  scheduleName?: string | null;
  versionHash?: string | null;
  itemCount?: number;
  slotCount?: number;
}

interface RemoteScheduleConfig {
  enabled: boolean;
  remoteUrl: string;
  remoteSessionId: string;
  localSessionId: string;
  hasApiToken: boolean;
  hasExportToken: boolean;
  autoSyncOnStartup: boolean;
  pollIntervalSec: number;
  syncServiceSchedule: boolean;
  syncTimerSlots: boolean;
  loadedHistory: LoadedScheduleRecord[];
  lastSync: LastSyncInfo;
}

interface RemoteScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
}

function formatTime(ts: number | null | undefined): string {
  if (!ts) return 'Never';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return 'Unknown';
  }
}

async function parseJsonResponse(res: Response): Promise<any> {
  const text = await res.text();
  if (/^\s*<!doctype\s+html/i.test(text) || /^\s*<html/i.test(text)) {
    throw new Error(
      'Local server returned HTML instead of JSON. Please restart your local server (npm run serve or node server.js) to activate the Remote Sync API.',
    );
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Invalid JSON response from server (HTTP ${res.status}).`);
  }
}

export const RemoteScheduleModal: React.FC<RemoteScheduleModalProps> = ({
  isOpen,
  onClose,
  sessionId,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  // Config form fields
  const [enabled, setEnabled] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteSessionId, setRemoteSessionId] = useState('default');
  const [apiTokenInput, setApiTokenInput] = useState('');
  const [hasApiToken, setHasApiToken] = useState(false);
  const [exportTokenInput, setExportTokenInput] = useState('');
  const [hasExportToken, setHasExportToken] = useState(false);
  const [autoSyncOnStartup, setAutoSyncOnStartup] = useState(true);
  const [pollIntervalSec, setPollIntervalSec] = useState(60);
  const [syncServiceSchedule, setSyncServiceSchedule] = useState(true);
  const [syncTimerSlots, setSyncTimerSlots] = useState(true);

  const [loadedHistory, setLoadedHistory] = useState<LoadedScheduleRecord[]>([]);
  const [lastSync, setLastSync] = useState<LastSyncInfo | null>(null);
  const [showHostSection, setShowHostSection] = useState(false);
  const [copiedExportUrl, setCopiedExportUrl] = useState(false);

  const applyConfigToState = (cfg: RemoteScheduleConfig) => {
    setEnabled(Boolean(cfg.enabled));
    setRemoteUrl(cfg.remoteUrl || '');
    setRemoteSessionId(cfg.remoteSessionId || 'default');
    setHasApiToken(Boolean(cfg.hasApiToken));
    setHasExportToken(Boolean(cfg.hasExportToken));
    setAutoSyncOnStartup(Boolean(cfg.autoSyncOnStartup));
    setPollIntervalSec(Number(cfg.pollIntervalSec) || 0);
    setSyncServiceSchedule(cfg.syncServiceSchedule !== false);
    setSyncTimerSlots(cfg.syncTimerSlots !== false);
    setLoadedHistory(Array.isArray(cfg.loadedHistory) ? cfg.loadedHistory : []);
    setLastSync(cfg.lastSync || null);
  };

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/remote-schedule/config');
      const data = await parseJsonResponse(res);
      if (data?.config) {
        applyConfigToState(data.config);
      }
    } catch (err: any) {
      setFeedback({
        tone: 'error',
        text: err?.message || 'Failed to load remote schedule settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setApiTokenInput('');
      setExportTokenInput('');
      fetchConfig();
    }
  }, [isOpen, fetchConfig]);

  if (!isOpen) return null;

  const saveConfig = async (extraPatch?: Record<string, any>) => {
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, any> = {
        enabled,
        remoteUrl: remoteUrl.trim(),
        remoteSessionId: remoteSessionId.trim() || 'default',
        localSessionId: sessionId || 'default',
        autoSyncOnStartup,
        pollIntervalSec,
        syncServiceSchedule,
        syncTimerSlots,
        ...extraPatch,
      };
      if (apiTokenInput.trim()) {
        payload.apiToken = apiTokenInput.trim();
      }
      if (exportTokenInput.trim()) {
        payload.exportToken = exportTokenInput.trim();
      }

      const res = await fetch('/api/remote-schedule/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to save configuration.');
      }
      if (data?.config) {
        applyConfigToState(data.config);
      }
      setApiTokenInput('');
      setExportTokenInput('');
      setFeedback({ tone: 'success', text: 'Remote schedule configuration saved.' });
      return true;
    } catch (err: any) {
      setFeedback({ tone: 'error', text: err?.message || 'Failed to save configuration.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async (force = false) => {
    // Save latest form values first so Sync Now always uses what the user typed
    const savedOk = await saveConfig();
    if (!savedOk) return;

    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/remote-schedule/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force, sessionId: sessionId || 'default' }),
      });
      const data = await parseJsonResponse(res);
      if (data?.config) {
        applyConfigToState(data.config);
      }
      if (data?.status === 'loaded') {
        setFeedback({ tone: 'success', text: data.message || 'Remote schedule loaded!' });
      } else if (data?.status === 'skipped') {
        setFeedback({
          tone: 'info',
          text: data.message || 'Schedule was already loaded before — skipped.',
        });
      } else {
        setFeedback({
          tone: 'error',
          text: data?.message || 'Failed to sync from remote server.',
        });
      }
    } catch (err: any) {
      setFeedback({ tone: 'error', text: err?.message || 'Sync request failed.' });
    } finally {
      setSyncing(false);
    }
  };

  const handleClearHistory = async (key?: string) => {
    try {
      const res = await fetch('/api/remote-schedule/history/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(key ? { key } : {}),
      });
      const data = await parseJsonResponse(res);
      if (data?.config) {
        applyConfigToState(data.config);
      }
      setFeedback({
        tone: 'info',
        text: key
          ? 'Removed entry from loaded history. It can now be loaded again.'
          : 'Cleared loaded schedule history.',
      });
    } catch (err: any) {
      setFeedback({ tone: 'error', text: err?.message || 'Failed to clear history.' });
    }
  };

  const exportUrl = `${window.location.origin}/api/schedule/export?session=${encodeURIComponent(
    sessionId || 'default',
  )}`;

  const handleCopyExportUrl = () => {
    navigator.clipboard.writeText(exportUrl).then(() => {
      setCopiedExportUrl(true);
      setTimeout(() => setCopiedExportUrl(false), 2000);
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(56, 189, 248, 0.25)',
          borderRadius: '14px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          color: '#e2e8f0',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(15, 23, 42, 0.95)',
            position: 'sticky',
            top: 0,
            zIndex: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CloudDownload size={18} color="#ffffff" />
            </div>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff' }}>
                Remote Schedule Sync
              </div>
              <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                Merge Service Schedule &amp; Timer Rundown from a remote server without overriding local data
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: '#94a3b8',
              borderRadius: '8px',
              padding: '6px',
              cursor: 'pointer',
              display: 'flex',
            }}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Feedback Banner */}
          {feedback && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 600,
                background:
                  feedback.tone === 'success'
                    ? 'rgba(16, 185, 129, 0.14)'
                    : feedback.tone === 'error'
                      ? 'rgba(239, 68, 68, 0.14)'
                      : 'rgba(56, 189, 248, 0.14)',
                border:
                  feedback.tone === 'success'
                    ? '1px solid rgba(16, 185, 129, 0.35)'
                    : feedback.tone === 'error'
                      ? '1px solid rgba(239, 68, 68, 0.35)'
                      : '1px solid rgba(56, 189, 248, 0.35)',
                color:
                  feedback.tone === 'success'
                    ? '#6ee7b7'
                    : feedback.tone === 'error'
                      ? '#fca5a5'
                      : '#7dd3fc',
              }}
            >
              {feedback.tone === 'success' ? (
                <CheckCircle2 size={15} />
              ) : feedback.tone === 'error' ? (
                <AlertCircle size={15} />
              ) : (
                <SkipForward size={15} />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Last Sync Status Summary */}
          {lastSync && lastSync.checkedAt && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'rgba(30, 41, 59, 0.65)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                fontSize: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700, color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={13} color="#38bdf8" />
                  Last Check: {formatTime(lastSync.checkedAt)}
                </span>
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background:
                      lastSync.status === 'loaded'
                        ? 'rgba(16, 185, 129, 0.2)'
                        : lastSync.status === 'skipped'
                          ? 'rgba(56, 189, 248, 0.2)'
                          : lastSync.status === 'error'
                            ? 'rgba(239, 68, 68, 0.2)'
                            : 'rgba(148, 163, 184, 0.2)',
                    color:
                      lastSync.status === 'loaded'
                        ? '#34d399'
                        : lastSync.status === 'skipped'
                          ? '#38bdf8'
                          : lastSync.status === 'error'
                            ? '#f87171'
                            : '#94a3b8',
                  }}
                >
                  {lastSync.status === 'skipped' ? 'Already Loaded (Skipped)' : lastSync.status}
                </span>
              </div>
              {lastSync.message && (
                <div style={{ color: '#94a3b8', fontSize: '11.5px' }}>{lastSync.message}</div>
              )}
            </div>
          )}

          {/* Enable Toggle */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              borderRadius: '10px',
              background: enabled
                ? 'rgba(14, 165, 233, 0.12)'
                : 'rgba(30, 41, 59, 0.5)',
              border: enabled
                ? '1px solid rgba(56, 189, 248, 0.4)'
                : '1px solid rgba(255, 255, 255, 0.08)',
              cursor: 'pointer',
            }}
          >
            <div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>
                Enable Remote Schedule Sync
              </div>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                Automatically pull new or updated schedules from your remote server (skips already-loaded schedules)
              </div>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: '#38bdf8', cursor: 'pointer' }}
            />
          </label>

          {/* Remote Server URL & Session */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                Remote EasyPresenter URL
              </label>
              <input
                type="text"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder="https://easystream.yourchurch.org"
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: '#1e293b',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#ffffff',
                  fontSize: '12.5px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
                Remote Session ID
              </label>
              <input
                type="text"
                value={remoteSessionId}
                onChange={(e) => setRemoteSessionId(e.target.value)}
                placeholder="default"
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: '#1e293b',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#ffffff',
                  fontSize: '12.5px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          {/* Optional Access Token */}
          <div>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Shield size={12} color="#38bdf8" />
                Remote Access Token (Optional)
              </span>
              {hasApiToken && (
                <button
                  type="button"
                  onClick={() => saveConfig({ apiToken: '__CLEAR__' })}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#f87171',
                    fontSize: '11px',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  Clear Saved Token
                </button>
              )}
            </label>
            <input
              type="password"
              value={apiTokenInput}
              onChange={(e) => setApiTokenInput(e.target.value)}
              placeholder={hasApiToken ? '•••••••• (saved — enter new value to replace)' : 'Leave blank if remote server is open'}
              style={{
                width: '100%',
                padding: '8px 10px',
                borderRadius: '8px',
                background: '#1e293b',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#ffffff',
                fontSize: '12.5px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Sync Scope & Schedule Options */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              padding: '12px',
              borderRadius: '10px',
              background: 'rgba(30, 41, 59, 0.45)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={syncServiceSchedule}
                onChange={(e) => setSyncServiceSchedule(e.target.checked)}
                style={{ accentColor: '#38bdf8' }}
              />
              <span>Sync Service Schedule</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={syncTimerSlots}
                onChange={(e) => setSyncTimerSlots(e.target.checked)}
                style={{ accentColor: '#38bdf8' }}
              />
              <span>Sync Timer Rundown Slots</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoSyncOnStartup}
                onChange={(e) => setAutoSyncOnStartup(e.target.checked)}
                style={{ accentColor: '#38bdf8' }}
              />
              <span>Auto-sync on startup</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
              <span style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>Poll interval:</span>
              <select
                value={pollIntervalSec}
                onChange={(e) => setPollIntervalSec(Number(e.target.value))}
                style={{
                  flex: 1,
                  padding: '4px 6px',
                  borderRadius: '6px',
                  background: '#0f172a',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#ffffff',
                  fontSize: '11.5px',
                }}
              >
                <option value={0}>Manual / Startup only</option>
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 1 minute</option>
                <option value={300}>Every 5 minutes</option>
                <option value={900}>Every 15 minutes</option>
              </select>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => saveConfig()}
                disabled={saving || syncing}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  color: '#f8fafc',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: saving ? 'wait' : 'pointer',
                }}
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>

              <button
                onClick={() => handleSync(false)}
                disabled={syncing || !remoteUrl.trim()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
                  border: 'none',
                  color: '#ffffff',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: syncing || !remoteUrl.trim() ? 'not-allowed' : 'pointer',
                  opacity: syncing || !remoteUrl.trim() ? 0.6 : 1,
                }}
                title="Pull remote schedule (skips automatically if already loaded before)"
              >
                <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                <span>{syncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            </div>

            <button
              onClick={() => handleSync(true)}
              disabled={syncing || !remoteUrl.trim()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: '8px',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fbbf24',
                fontSize: '12px',
                fontWeight: 700,
                cursor: syncing || !remoteUrl.trim() ? 'not-allowed' : 'pointer',
                opacity: syncing || !remoteUrl.trim() ? 0.5 : 1,
              }}
              title="Force reload remote schedule even if this version was loaded before"
            >
              <RotateCcw size={13} />
              <span>Force Reload</span>
            </button>
          </div>

          {/* Loaded Schedule History */}
          <div
            style={{
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              paddingTop: '14px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1' }}>
                <History size={14} color="#38bdf8" />
                <span>Already Loaded History ({loadedHistory.length})</span>
              </div>
              {loadedHistory.length > 0 && (
                <button
                  onClick={() => handleClearHistory()}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: '11px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Trash2 size={12} /> Clear All
                </button>
              )}
            </div>

            {loadedHistory.length === 0 ? (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '8px',
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px dashed rgba(255, 255, 255, 0.1)',
                  fontSize: '11.5px',
                  color: '#64748b',
                  textAlign: 'center',
                }}
              >
                No remote schedules loaded yet. Once a remote schedule version is loaded, it is recorded here and will not be loaded again automatically.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '165px', overflowY: 'auto' }}>
                {loadedHistory.map((item) => (
                  <div
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: 'rgba(30, 41, 59, 0.55)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      fontSize: '11.5px',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.scheduleName}
                        </span>
                        <code
                          style={{
                            fontSize: '10px',
                            padding: '1px 5px',
                            borderRadius: '4px',
                            background: 'rgba(56, 189, 248, 0.15)',
                            color: '#7dd3fc',
                          }}
                        >
                          #{item.versionHash.slice(0, 8)}
                        </code>
                      </div>
                      <div style={{ color: '#94a3b8', fontSize: '10.5px', marginTop: '2px' }}>
                        {item.itemCount} items · {item.slotCount} timer slots · Loaded {formatTime(item.loadedAt)}
                      </div>
                    </div>
                    <button
                      onClick={() => handleClearHistory(item.key)}
                      title="Forget this record so this schedule version can be loaded again"
                      style={{
                        background: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        color: '#f87171',
                        borderRadius: '6px',
                        padding: '4px 6px',
                        cursor: 'pointer',
                        display: 'flex',
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Collapsible Host / Export Info Section */}
          <div
            style={{
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              paddingTop: '10px',
            }}
          >
            <button
              type="button"
              onClick={() => setShowHostSection(!showHostSection)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: 0,
              }}
            >
              <Server size={13} color="#38bdf8" />
              <span>{showHostSection ? 'Hide' : 'Show'} This Server&apos;s Export Endpoint (for Remote Hosting)</span>
            </button>

            {showHostSection && (
              <div
                style={{
                  marginTop: '10px',
                  padding: '12px',
                  borderRadius: '8px',
                  background: 'rgba(15, 23, 42, 0.8)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                  When this app is deployed remotely (e.g. Coolify), point your local EasyPresenter instance to this URL:
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    readOnly
                    value={exportUrl}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: '6px',
                      background: '#1e293b',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      color: '#7dd3fc',
                      fontSize: '11.5px',
                      fontFamily: 'monospace',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleCopyExportUrl}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      background: 'rgba(56, 189, 248, 0.15)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#38bdf8',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {copiedExportUrl ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedExportUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    <span>Export Protection Token (Optional — require token to pull from this server)</span>
                    {hasExportToken && (
                      <button
                        type="button"
                        onClick={() => saveConfig({ exportToken: '__CLEAR__' })}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#f87171',
                          fontSize: '10.5px',
                          cursor: 'pointer',
                        }}
                      >
                        Remove Token
                      </button>
                    )}
                  </label>
                  <input
                    type="password"
                    value={exportTokenInput}
                    onChange={(e) => setExportTokenInput(e.target.value)}
                    placeholder={hasExportToken ? '•••••••• (token active — enter new value to change)' : 'Leave blank to allow public read'}
                    style={{
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      background: '#1e293b',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      color: '#ffffff',
                      fontSize: '12px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
