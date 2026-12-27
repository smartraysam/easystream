import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");
const ENV_FILE = path.join(ROOT_DIR, ".env");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, "data");
const CONFIG_FILE = path.join(DATA_DIR, "remote-schedule-config.json");
const MAX_HISTORY_ENTRIES = 200;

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

function getEnvVar(name) {
  if (process.env[name] !== undefined && process.env[name] !== "") {
    return process.env[name];
  }
  const dotEnv = readDotEnvVars();
  return dotEnv[name] || "";
}

const DEFAULT_CONFIG = {
  enabled: false,
  remoteUrl: "",
  remoteSessionId: "default",
  localSessionId: "default",
  apiToken: "",
  exportToken: "",
  autoSyncOnStartup: true,
  pollIntervalSec: 60,
  syncServiceSchedule: true,
  syncTimerSlots: true,
  loadedHistory: [],
  lastSync: {
    checkedAt: null,
    status: "idle", // "idle" | "loaded" | "skipped" | "error"
    message: "",
    scheduleId: null,
    scheduleName: null,
    versionHash: null,
    itemCount: 0,
    slotCount: 0,
  },
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readRawConfig() {
  let fileData = {};
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      fileData = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8")) || {};
    }
  } catch (err) {
    console.error("[RemoteSchedule] Failed to read config file:", err.message);
  }

  const envUrl = getEnvVar("REMOTE_SCHEDULE_URL");
  const envSession = getEnvVar("REMOTE_SCHEDULE_SESSION");
  const envToken = getEnvVar("REMOTE_SCHEDULE_TOKEN");
  const envExportToken = getEnvVar("REMOTE_SCHEDULE_EXPORT_TOKEN");
  const envPoll = getEnvVar("REMOTE_SCHEDULE_POLL_INTERVAL_SEC");

  const merged = {
    ...DEFAULT_CONFIG,
    ...fileData,
    lastSync: {
      ...DEFAULT_CONFIG.lastSync,
      ...(fileData.lastSync || {}),
    },
    loadedHistory: Array.isArray(fileData.loadedHistory)
      ? fileData.loadedHistory
      : [],
  };

  // Apply env var fallbacks if not explicitly set in config file
  if (!merged.remoteUrl && envUrl) {
    merged.remoteUrl = envUrl;
    if (fileData.enabled === undefined) {
      merged.enabled = true;
    }
  }
  if (!fileData.remoteSessionId && envSession) {
    merged.remoteSessionId = envSession;
  }
  if (!merged.apiToken && envToken) {
    merged.apiToken = envToken;
  }
  if (!merged.exportToken && envExportToken) {
    merged.exportToken = envExportToken;
  }
  if (fileData.pollIntervalSec === undefined && envPoll) {
    const parsedPoll = Number(envPoll);
    if (!Number.isNaN(parsedPoll) && parsedPoll >= 0) {
      merged.pollIntervalSec = parsedPoll;
    }
  }

  return merged;
}

function writeRawConfig(config) {
  try {
    ensureDataDir();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
  } catch (err) {
    console.error("[RemoteSchedule] Failed to write config file:", err.message);
    throw err;
  }
}

export function getRemoteSchedulePublicConfig() {
  const cfg = readRawConfig();
  return {
    enabled: Boolean(cfg.enabled),
    remoteUrl: cfg.remoteUrl || "",
    remoteSessionId: cfg.remoteSessionId || "default",
    localSessionId: cfg.localSessionId || "default",
    hasApiToken: Boolean(cfg.apiToken),
    hasExportToken: Boolean(cfg.exportToken),
    autoSyncOnStartup: Boolean(cfg.autoSyncOnStartup),
    pollIntervalSec: Number(cfg.pollIntervalSec) || 0,
    syncServiceSchedule: cfg.syncServiceSchedule !== false,
    syncTimerSlots: cfg.syncTimerSlots !== false,
    loadedHistory: cfg.loadedHistory || [],
    lastSync: cfg.lastSync || DEFAULT_CONFIG.lastSync,
  };
}

export function saveRemoteScheduleConfig(patch = {}) {
  const current = readRawConfig();
  const next = { ...current };

  if (typeof patch.enabled === "boolean") {
    next.enabled = patch.enabled;
  }
  if (typeof patch.remoteUrl === "string") {
    next.remoteUrl = patch.remoteUrl.trim();
  }
  if (typeof patch.remoteSessionId === "string") {
    next.remoteSessionId = patch.remoteSessionId.trim().toLowerCase() || "default";
  }
  if (typeof patch.localSessionId === "string") {
    next.localSessionId = patch.localSessionId.trim().toLowerCase() || "default";
  }
  if (typeof patch.apiToken === "string") {
    // Allow explicit clearing with "__CLEAR__" or setting a new non-empty value
    if (patch.apiToken === "__CLEAR__") {
      next.apiToken = "";
    } else if (patch.apiToken.trim() !== "") {
      next.apiToken = patch.apiToken.trim();
    }
  }
  if (typeof patch.exportToken === "string") {
    if (patch.exportToken === "__CLEAR__") {
      next.exportToken = "";
    } else if (patch.exportToken.trim() !== "") {
      next.exportToken = patch.exportToken.trim();
    }
  }
  if (typeof patch.autoSyncOnStartup === "boolean") {
    next.autoSyncOnStartup = patch.autoSyncOnStartup;
  }
  if (patch.pollIntervalSec !== undefined) {
    const val = Math.round(Number(patch.pollIntervalSec));
    if (!Number.isNaN(val)) {
      next.pollIntervalSec = val <= 0 ? 0 : Math.max(10, Math.min(86400, val));
    }
  }
  if (typeof patch.syncServiceSchedule === "boolean") {
    next.syncServiceSchedule = patch.syncServiceSchedule;
  }
  if (typeof patch.syncTimerSlots === "boolean") {
    next.syncTimerSlots = patch.syncTimerSlots;
  }

  writeRawConfig(next);
  return getRemoteSchedulePublicConfig();
}

export function clearRemoteScheduleHistory(key = null) {
  const cfg = readRawConfig();
  if (key && typeof key === "string") {
    cfg.loadedHistory = (cfg.loadedHistory || []).filter((h) => h.key !== key);
  } else {
    cfg.loadedHistory = [];
  }
  writeRawConfig(cfg);
  return getRemoteSchedulePublicConfig();
}

export function isExportRequestAuthorized(req) {
  const cfg = readRawConfig();
  const requiredToken = (cfg.exportToken || "").trim();
  if (!requiredToken) return true;

  const authHeader = req.headers?.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const provided = authHeader.slice(7).trim();
    if (provided === requiredToken) return true;
  }
  const headerToken = req.headers?.["x-schedule-token"];
  if (typeof headerToken === "string" && headerToken.trim() === requiredToken) {
    return true;
  }
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const queryToken = parsedUrl.searchParams.get("token");
    if (queryToken && queryToken.trim() === requiredToken) return true;
  } catch (_) {}

  return false;
}

function normalizeScheduleItems(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item, idx) => ({
    id: String(item?.id || `remote-item-${idx + 1}`),
    ...(item?.libraryItemId ? { libraryItemId: String(item.libraryItemId) } : {}),
    title: String(item?.title || `Item ${idx + 1}`),
    category: String(item?.category || "custom"),
    lines: Array.isArray(item?.lines) ? item.lines.map((l) => String(l ?? "")) : [],
    ...(item?.themeOverride && typeof item.themeOverride === "object"
      ? { themeOverride: item.themeOverride }
      : {}),
    ...(typeof item?.durationSec === "number" && item.durationSec > 0
      ? { durationSec: Math.round(item.durationSec) }
      : {}),
    ...(typeof item?.order === "number" ? { order: item.order } : {}),
  }));
}

function normalizeTimerSlots(slots) {
  if (!Array.isArray(slots)) return [];
  return slots.map((slot, idx) => ({
    id: String(slot?.id || `remote-slot-${idx + 1}`),
    title: String(slot?.title || `Program ${idx + 1}`),
    durationSec: Math.max(5, Math.round(Number(slot?.durationSec) || 300)),
    ...(slot?.speaker ? { speaker: String(slot.speaker) } : {}),
    ...(slot?.notes ? { notes: String(slot.notes) } : {}),
    ...(typeof slot?.warningThresholdSec === "number"
      ? { warningThresholdSec: Math.round(slot.warningThresholdSec) }
      : {}),
  }));
}

export function computeScheduleVersionHash({ scheduleId, scheduleName, schedule, timerSlots }) {
  const canonical = JSON.stringify({
    scheduleId: String(scheduleId || ""),
    scheduleName: String(scheduleName || ""),
    schedule: normalizeScheduleItems(schedule),
    timerSlots: normalizeTimerSlots(timerSlots),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/**
 * Builds the canonical export payload served by GET /api/schedule/export
 */
export function buildScheduleExportPayload(sessionState, sessionId = "default") {
  const scheduleId = sessionState?.currentScheduleId || "default-schedule";
  const savedSchedules = Array.isArray(sessionState?.savedSchedules)
    ? sessionState.savedSchedules
    : [];
  const activeSaved = savedSchedules.find((s) => s.id === scheduleId);
  const scheduleName = activeSaved?.name || "Service Schedule";
  const schedule = normalizeScheduleItems(sessionState?.schedule);
  const timerSlots = normalizeTimerSlots(sessionState?.timerState?.slots);

  const timerConfig = sessionState?.timerState
    ? {
        allowOvertime: Boolean(sessionState.timerState.allowOvertime),
        warningThresholdSec: Number(sessionState.timerState.warningThresholdSec) || 300,
        criticalThresholdSec: Number(sessionState.timerState.criticalThresholdSec) || 60,
        autoAdvance: Boolean(sessionState.timerState.autoAdvance),
        showNextProgramAlert: sessionState.timerState.showNextProgramAlert !== false,
      }
    : null;

  const versionHash = computeScheduleVersionHash({
    scheduleId,
    scheduleName,
    schedule,
    timerSlots,
  });

  return {
    schemaVersion: 1,
    sessionId,
    scheduleId,
    scheduleName,
    versionHash,
    updatedAt: sessionState?.updatedAt || Date.now(),
    schedule,
    timerSlots,
    timerConfig,
  };
}

export function resolveRemoteEndpointUrl(rawUrl, remoteSessionId = "default") {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Remote server URL is not configured.");
  }

  let withScheme = trimmed;
  if (!/^https?:\/\//i.test(withScheme)) {
    withScheme = `https://${withScheme}`;
  }

  const parsed = new URL(withScheme);
  const cleanPath = parsed.pathname.replace(/\/+$/, "");

  // If the user gave a bare host/root URL, point to /api/schedule/export
  if (
    cleanPath === "" ||
    cleanPath === "/" ||
    cleanPath === "/modern" ||
    cleanPath === "/classic" ||
    cleanPath === "/v2"
  ) {
    parsed.pathname = "/api/schedule/export";
  }

  // Attach session query param for EasyPresenter API endpoints if not already specified
  if (
    (parsed.pathname.endsWith("/api/schedule/export") ||
      parsed.pathname.endsWith("/api/state")) &&
    !parsed.searchParams.has("session")
  ) {
    parsed.searchParams.set("session", remoteSessionId || "default");
  }

  return parsed.toString();
}

function parseRemoteResponsePayload(rawJson) {
  if (!rawJson || typeof rawJson !== "object") {
    throw new Error("Remote endpoint returned invalid JSON payload.");
  }

  // Support both /api/schedule/export format and raw /api/state format
  const isExportFormat =
    rawJson.schemaVersion !== undefined ||
    rawJson.timerSlots !== undefined ||
    rawJson.scheduleId !== undefined;

  const scheduleId = String(
    rawJson.scheduleId ||
      rawJson.currentScheduleId ||
      (rawJson.id ? rawJson.id : "remote-schedule"),
  );

  let scheduleName = rawJson.scheduleName || rawJson.name || "";
  if (!scheduleName && Array.isArray(rawJson.savedSchedules)) {
    const match = rawJson.savedSchedules.find((s) => s.id === scheduleId);
    if (match?.name) scheduleName = match.name;
  }
  if (!scheduleName) {
    scheduleName = "Remote Service Schedule";
  }

  const rawSchedule = Array.isArray(rawJson.schedule)
    ? rawJson.schedule
    : Array.isArray(rawJson.items)
      ? rawJson.items
      : [];

  const rawTimerSlots = isExportFormat && Array.isArray(rawJson.timerSlots)
    ? rawJson.timerSlots
    : Array.isArray(rawJson.timerState?.slots)
      ? rawJson.timerState.slots
      : Array.isArray(rawJson.slots)
        ? rawJson.slots
        : [];

  const schedule = normalizeScheduleItems(rawSchedule);
  const timerSlots = normalizeTimerSlots(rawTimerSlots);
  const timerConfig =
    rawJson.timerConfig && typeof rawJson.timerConfig === "object"
      ? rawJson.timerConfig
      : rawJson.timerState && typeof rawJson.timerState === "object"
        ? {
            allowOvertime: rawJson.timerState.allowOvertime,
            warningThresholdSec: rawJson.timerState.warningThresholdSec,
            criticalThresholdSec: rawJson.timerState.criticalThresholdSec,
            autoAdvance: rawJson.timerState.autoAdvance,
            showNextProgramAlert: rawJson.timerState.showNextProgramAlert,
          }
        : null;

  const versionHash = computeScheduleVersionHash({
    scheduleId,
    scheduleName,
    schedule,
    timerSlots,
  });

  return {
    scheduleId,
    scheduleName,
    schedule,
    timerSlots,
    timerConfig,
    versionHash,
    remoteUpdatedAt: typeof rawJson.updatedAt === "number" ? rawJson.updatedAt : null,
  };
}

let syncInFlight = false;

/**
 * Fetches the remote schedule and applies it locally ONLY if it hasn't been loaded before
 * (matching scheduleId + versionHash), unless force=true.
 */
export async function syncRemoteSchedule({
  force = false,
  sessionId = null,
  getSession,
  saveStoreToDisk,
  broadcast,
  broadcastNotification,
}) {
  if (syncInFlight) {
    return {
      status: "skipped",
      reason: "sync_in_progress",
      message: "A remote schedule sync is already in progress.",
      config: getRemoteSchedulePublicConfig(),
    };
  }

  syncInFlight = true;
  const cfg = readRawConfig();
  const targetSessionId = (sessionId || cfg.localSessionId || "default")
    .trim()
    .toLowerCase() || "default";

  try {
    if (!cfg.remoteUrl) {
      throw new Error("Remote EasyPresenter URL is not configured.");
    }

    const endpointUrl = resolveRemoteEndpointUrl(cfg.remoteUrl, cfg.remoteSessionId);
    const headers = {
      Accept: "application/json",
      "User-Agent": "EasyPresenter-RemoteScheduleSync/2.0",
    };
    if (cfg.apiToken) {
      headers.Authorization = `Bearer ${cfg.apiToken}`;
    }

    const fetchJsonWithTimeout = async (url) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => "");
        throw new Error(
          `Remote server responded with HTTP ${response.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`,
        );
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      const bodyText = await response.text();
      if (contentType.includes("text/html") || /^\s*<!doctype\s+html/i.test(bodyText) || /^\s*<html/i.test(bodyText)) {
        const htmlErr = new Error("HTML_RESPONSE");
        htmlErr.isHtml = true;
        throw htmlErr;
      }
      try {
        return JSON.parse(bodyText);
      } catch {
        throw new Error("Remote endpoint did not return valid JSON.");
      }
    };

    let usedUrl = endpointUrl;
    let rawJson;
    try {
      rawJson = await fetchJsonWithTimeout(endpointUrl);
    } catch (fetchErr) {
      // Fallback: if the remote EasyPresenter instance is an older build without /api/schedule/export,
      // automatically retry against /api/state?session=<remoteSessionId>.
      if (fetchErr?.isHtml && endpointUrl.includes("/api/schedule/export")) {
        const fallbackUrl = endpointUrl.replace("/api/schedule/export", "/api/state");
        try {
          rawJson = await fetchJsonWithTimeout(fallbackUrl);
          usedUrl = fallbackUrl;
        } catch (fallbackErr) {
          if (fallbackErr?.isHtml) {
            throw new Error(
              "Remote URL returned an HTML page instead of JSON. Check that the URL points to a running EasyPresenter server.",
            );
          }
          throw fallbackErr;
        }
      } else if (fetchErr?.isHtml) {
        throw new Error(
          "Remote URL returned an HTML page instead of JSON. Check that the URL points to a running EasyPresenter server.",
        );
      } else {
        throw fetchErr;
      }
    }

    const parsed = parseRemoteResponsePayload(rawJson);

    const historyKey = `${parsed.scheduleId}::${parsed.versionHash}`;
    const existingEntry = (cfg.loadedHistory || []).find(
      (entry) => entry.key === historyKey || entry.versionHash === parsed.versionHash,
    );

    const checkedAt = Date.now();

    if (!force && existingEntry) {
      const msg = `Schedule "${parsed.scheduleName}" (${parsed.versionHash.slice(0, 8)}) was already loaded previously — skipped.`;
      cfg.lastSync = {
        checkedAt,
        status: "skipped",
        message: msg,
        scheduleId: parsed.scheduleId,
        scheduleName: parsed.scheduleName,
        versionHash: parsed.versionHash,
        itemCount: parsed.schedule.length,
        slotCount: parsed.timerSlots.length,
      };
      writeRawConfig(cfg);
      return {
        status: "skipped",
        reason: "already_loaded",
        alreadyLoaded: true,
        loadedAt: existingEntry.loadedAt,
        message: msg,
        scheduleId: parsed.scheduleId,
        scheduleName: parsed.scheduleName,
        versionHash: parsed.versionHash,
        itemCount: parsed.schedule.length,
        slotCount: parsed.timerSlots.length,
        config: getRemoteSchedulePublicConfig(),
      };
    }

    // Merge into local session state WITHOUT overriding existing local data
    const state = getSession(targetSessionId);
    const appliedParts = [];
    let addedScheduleItems = 0;
    let addedTimerSlots = 0;

    const scheduleItemFingerprint = (item) => {
      const title = String(item?.title || "").trim().toLowerCase();
      const cat = String(item?.category || "custom").trim().toLowerCase();
      const linesKey = Array.isArray(item?.lines)
        ? item.lines.map((l) => String(l ?? "").trim()).join("\n")
        : "";
      return `${title}::${cat}::${linesKey}`;
    };

    const timerSlotFingerprint = (slot) => {
      const title = String(slot?.title || "").trim().toLowerCase();
      const dur = Math.round(Number(slot?.durationSec) || 0);
      const speaker = String(slot?.speaker || "").trim().toLowerCase();
      return `${title}::${dur}::${speaker}`;
    };

    if (cfg.syncServiceSchedule !== false) {
      const localSchedule = Array.isArray(state.schedule) ? [...state.schedule] : [];
      const existingIds = new Set(localSchedule.map((item) => String(item?.id || "")));
      const existingFingerprints = new Set(localSchedule.map(scheduleItemFingerprint));

      for (const remoteItem of parsed.schedule) {
        const fp = scheduleItemFingerprint(remoteItem);
        if (existingIds.has(remoteItem.id) || existingFingerprints.has(fp)) {
          continue; // Never overwrite or duplicate existing local items
        }
        localSchedule.push(remoteItem);
        existingIds.add(remoteItem.id);
        existingFingerprints.add(fp);
        addedScheduleItems += 1;
      }

      state.schedule = localSchedule;

      if (!state.currentScheduleId) {
        state.currentScheduleId = parsed.scheduleId;
      }

      if (!Array.isArray(state.savedSchedules)) {
        state.savedSchedules = [];
      }

      // Keep the active local saved schedule in sync with the merged items
      const activeSavedIdx = state.savedSchedules.findIndex(
        (s) => s.id === state.currentScheduleId,
      );
      if (activeSavedIdx >= 0 && addedScheduleItems > 0) {
        state.savedSchedules[activeSavedIdx] = {
          ...state.savedSchedules[activeSavedIdx],
          items: localSchedule,
          updatedAt: checkedAt,
        };
      }

      // Add the remote schedule as a saved preset ONLY if its ID does not already exist locally
      const remoteSavedExists = state.savedSchedules.some(
        (s) => s.id === parsed.scheduleId,
      );
      if (!remoteSavedExists) {
        state.savedSchedules.push({
          id: parsed.scheduleId,
          name: parsed.scheduleName,
          items: parsed.schedule,
          createdAt: checkedAt,
          updatedAt: parsed.remoteUpdatedAt || checkedAt,
        });
      }

      if (state.activeScheduleIndex < 0 && state.schedule.length > 0) {
        state.activeScheduleIndex = 0;
      } else if (state.activeScheduleIndex >= state.schedule.length) {
        state.activeScheduleIndex = state.schedule.length > 0 ? 0 : -1;
      }

      appliedParts.push(
        `+${addedScheduleItems} new schedule item${addedScheduleItems === 1 ? "" : "s"}`,
      );
    }

    if (cfg.syncTimerSlots !== false && parsed.timerSlots.length > 0) {
      const localSlots = Array.isArray(state.timerState?.slots)
        ? [...state.timerState.slots]
        : [];
      const hadLocalSlots = localSlots.length > 0;
      const existingSlotIds = new Set(localSlots.map((slot) => String(slot?.id || "")));
      const existingSlotFingerprints = new Set(localSlots.map(timerSlotFingerprint));

      for (const remoteSlot of parsed.timerSlots) {
        const fp = timerSlotFingerprint(remoteSlot);
        if (existingSlotIds.has(remoteSlot.id) || existingSlotFingerprints.has(fp)) {
          continue; // Never overwrite or duplicate existing local timer slots
        }
        localSlots.push(remoteSlot);
        existingSlotIds.add(remoteSlot.id);
        existingSlotFingerprints.add(fp);
        addedTimerSlots += 1;
      }

      state.timerState.slots = localSlots;

      // Only initialize active timer fields if local had NO timer slots at all
      if (!hadLocalSlots && state.timerState.status !== "running" && localSlots.length > 0) {
        state.timerState.activeSlotIndex = 0;
        const firstSlot = localSlots[0];
        state.timerState.durationSec = firstSlot.durationSec;
        state.timerState.remainingSec = firstSlot.durationSec;
        state.timerState.title = firstSlot.title;
        state.timerState.startedAt = null;
        state.timerState.targetEndTime = null;
        if (typeof firstSlot.warningThresholdSec === "number") {
          state.timerState.warningThresholdSec = firstSlot.warningThresholdSec;
        }
      } else if (state.timerState.activeSlotIndex >= localSlots.length) {
        state.timerState.activeSlotIndex = Math.max(0, localSlots.length - 1);
      }

      appliedParts.push(
        `+${addedTimerSlots} new timer slot${addedTimerSlots === 1 ? "" : "s"}`,
      );
    }

    state.updatedAt = checkedAt;

    // Record in loaded history (dedupe existing key if force reloaded)
    const historyEntry = {
      key: historyKey,
      scheduleId: parsed.scheduleId,
      scheduleName: parsed.scheduleName,
      versionHash: parsed.versionHash,
      sourceUrl: usedUrl,
      remoteSessionId: cfg.remoteSessionId || "default",
      localSessionId: targetSessionId,
      itemCount: parsed.schedule.length,
      slotCount: parsed.timerSlots.length,
      loadedAt: checkedAt,
      remoteUpdatedAt: parsed.remoteUpdatedAt,
    };

    const filteredHistory = (cfg.loadedHistory || []).filter(
      (entry) => entry.key !== historyKey,
    );
    cfg.loadedHistory = [historyEntry, ...filteredHistory].slice(0, MAX_HISTORY_ENTRIES);

    const summary = appliedParts.length > 0 ? appliedParts.join(" & ") : "no new items";
    const msg = `Merged remote schedule "${parsed.scheduleName}" (${summary}; local data preserved).`;

    cfg.lastSync = {
      checkedAt,
      status: "loaded",
      message: msg,
      scheduleId: parsed.scheduleId,
      scheduleName: parsed.scheduleName,
      versionHash: parsed.versionHash,
      itemCount: addedScheduleItems,
      slotCount: addedTimerSlots,
    };
    writeRawConfig(cfg);

    if (typeof saveStoreToDisk === "function") saveStoreToDisk();
    if (typeof broadcast === "function") broadcast(targetSessionId);
    if (typeof broadcastNotification === "function") {
      broadcastNotification(targetSessionId, msg, "success");
    }

    console.log(`[RemoteSchedule] ${msg}`);
    return {
      status: "loaded",
      alreadyLoaded: false,
      message: msg,
      scheduleId: parsed.scheduleId,
      scheduleName: parsed.scheduleName,
      versionHash: parsed.versionHash,
      itemCount: parsed.schedule.length,
      slotCount: parsed.timerSlots.length,
      config: getRemoteSchedulePublicConfig(),
    };
  } catch (err) {
    const errMsg = err?.name === "AbortError"
      ? "Timed out connecting to remote EasyPresenter server."
      : err?.message || "Failed to sync remote schedule.";

    cfg.lastSync = {
      ...cfg.lastSync,
      checkedAt: Date.now(),
      status: "error",
      message: errMsg,
    };
    try {
      writeRawConfig(cfg);
    } catch (_) {}

    console.error("[RemoteSchedule] Sync error:", errMsg);
    return {
      status: "error",
      message: errMsg,
      config: getRemoteSchedulePublicConfig(),
    };
  } finally {
    syncInFlight = false;
  }
}

let pollTimer = null;
let startupTimer = null;

export function stopRemoteScheduleScheduler() {
  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function startRemoteScheduleScheduler(deps, { runStartupCheck = false } = {}) {
  stopRemoteScheduleScheduler();
  const cfg = readRawConfig();
  if (!cfg.enabled || !cfg.remoteUrl) return;

  if (runStartupCheck && cfg.autoSyncOnStartup) {
    startupTimer = setTimeout(() => {
      syncRemoteSchedule({ force: false, ...deps }).catch(() => {});
    }, 2000);
    startupTimer.unref?.();
  }

  const intervalSec = Number(cfg.pollIntervalSec) || 0;
  if (intervalSec >= 10) {
    pollTimer = setInterval(() => {
      syncRemoteSchedule({ force: false, ...deps }).catch(() => {});
    }, intervalSec * 1000);
    pollTimer.unref?.();
  }
}
