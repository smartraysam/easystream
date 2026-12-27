import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import os from "os";
import {
  searchMultiTierLyrics,
  getLyricsDetails,
  getLyricsConfig,
  saveLyricsConfig,
} from "./services/lyricsService.js";
import {
  parsePptxBuffer,
  parseDocxBuffer,
  parsePdfBuffer,
  parseLegacyOfficeBuffer,
} from "./services/mediaPresentationService.js";
import {
  getVoiceAiPublicConfig,
  saveVoiceAiConfig,
  analyzeVoiceScripture,
} from "./services/voiceAiService.js";
import {
  getRemoteSchedulePublicConfig,
  saveRemoteScheduleConfig,
  clearRemoteScheduleHistory,
  isExportRequestAuthorized,
  buildScheduleExportPayload,
  syncRemoteSchedule,
  startRemoteScheduleScheduler,
  stopRemoteScheduleScheduler,
} from "./services/remoteScheduleService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3004;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const STORE_PATH = path.join(DATA_DIR, "store.json");
const DIST_DIR = path.join(__dirname, "dist");
const PUBLIC_DIR = path.join(__dirname, "public");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DEFAULT_SCRIPTURE_FORMATTING = {
  showTitle: true,
  titlePosition: "top",
  titleFontFamily: "Montserrat, sans-serif",
  titleFontSize: 28,
  titleFontColor: "#38bdf8",
  titleFontStyle: "bold",
  bodyFontFamily: '"Playfair Display", "Merriweather", Georgia, serif',
  bodyFontSize: 52,
  bodyFontColor: "#ffffff",
  bodyFontStyle: "italic",
  textAlign: "center",
  verticalAlign: "center",
};

const DEFAULT_LYRICS_FORMATTING = {
  showTitle: false,
  titleFontFamily: "Montserrat, sans-serif",
  titleFontSize: 24,
  titleFontColor: "#f59e0b",
  titleFontStyle: "bold",
  bodyFontFamily: "Montserrat, sans-serif",
  bodyFontSize: 48,
  bodyFontColor: "#ffffff",
  bodyFontStyle: "normal",
  bodyFontWeight: 700,
  bodyTextTransform: "none",
  textAlign: "center",
  verticalAlign: "center",
};

// Initial defaults
const DEFAULT_THEME = {
  fontFamily: "Montserrat, sans-serif",
  fontSize: 44,
  fontWeight: 700,
  fontStyle: "normal",
  textTransform: "none",
  textColor: "#ffffff",
  accentColor: "#f59e0b",
  textAlign: "center",
  verticalAlign: "center",
  lineHeight: 1.45,
  letterSpacing: 0.5,
  textShadow: true,
  shadowBlur: 14,
  shadowColor: "rgba(0, 0, 0, 0.85)",
  shadowOffsetX: 0,
  shadowOffsetY: 3,
  textOutline: true,
  outlineWidth: 2,
  outlineColor: "rgba(0, 0, 0, 0.95)",
  bgType: "animated-gradient",
  bgColor: "#0f172a",
  bgGradient: "linear-gradient(135deg, #090e17 0%, #1e1b4b 50%, #311042 100%)",
  bgAnimationSpeed: 18,
  bgOverlayOpacity: 0.25,
  displayMode: "fullscreen",
  showNextPreview: true,
  showProgressBar: true,
  showReferenceBadge: true,
  presenterLayout: "easyworship",
  scripture: DEFAULT_SCRIPTURE_FORMATTING,
  lyrics: DEFAULT_LYRICS_FORMATTING,
};

const DEFAULT_LIBRARY_ITEMS = [
  {
    id: "psalm-23",
    title: "Psalm 23",
    category: "scripture",
    author: "King David",
    content: `The LORD is my shepherd; I shall not want.
He makes me lie down in green pastures.
He leads me beside still waters.
He restores my soul.
He leads me in paths of righteousness for his name's sake.
Even though I walk through the valley of the shadow of death,
I will fear no evil, for you are with me;
your rod and your staff, they comfort me.
You prepare a table before me in the presence of my enemies;
you anoint my head with oil; my cup overflows.
Surely goodness and mercy shall follow me all the days of my life,
and I shall dwell in the house of the LORD forever.`,
    lines: [
      "The LORD is my shepherd; I shall not want.\n\nPsalm 23:1",
      "He makes me lie down in green pastures. He leads me beside still waters.\n\nPsalm 23:2",
      "He restores my soul. He leads me in paths of righteousness for his name's sake.\n\nPsalm 23:3",
      "Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me; your rod and your staff, they comfort me.\n\nPsalm 23:4",
      "You prepare a table before me in the presence of my enemies; you anoint my head with oil; my cup overflows.\n\nPsalm 23:5",
      "Surely goodness and mercy shall follow me all the days of my life, and I shall dwell in the house of the LORD forever.\n\nPsalm 23:6",
    ],
    createdAt: Date.now() - 100000,
    updatedAt: Date.now() - 100000,
  },
  {
    id: "amazing-grace",
    title: "Amazing Grace",
    category: "hymn",
    author: "John Newton",
    content: `Amazing grace! how sweet the sound
That saved a wretch like me!
I once was lost, but now am found,
Was blind, but now I see.

'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed!

Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`,
    lines: [
      "Amazing grace! how sweet the sound\nThat saved a wretch like me!",
      "I once was lost, but now am found,\nWas blind, but now I see.",
      "'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;",
      "How precious did that grace appear\nThe hour I first believed!",
      "Through many dangers, toils and snares,\nI have already come;",
      "'Tis grace hath brought me safe thus far,\nAnd grace will lead me home.",
      "When we've been there ten thousand years,\nBright shining as the sun,",
      "We've no less days to sing God's praise\nThan when we'd first begun.",
    ],
    createdAt: Date.now() - 90000,
    updatedAt: Date.now() - 90000,
  },
  {
    id: "way-maker",
    title: "Way Maker",
    category: "song",
    author: "Sinach",
    content: `You are here, moving in our midst
I worship You, I worship You
You are here, working in this place
I worship You, I worship You

(Chorus)
Way Maker, Miracle Worker, Promise Keeper
Light in the darkness, my God, that is who You are!

You are here, touching every heart
I worship You, I worship You
You are here, healing every heart
I worship You, I worship You

Even when I don't see it, You're working
Even when I don't feel it, You're working
You never stop, You never stop working!`,
    lines: [
      "You are here, moving in our midst\nI worship You, I worship You",
      "You are here, working in this place\nI worship You, I worship You",
      "Way Maker, Miracle Worker, Promise Keeper\nLight in the darkness, my God, that is who You are!",
      "You are here, touching every heart\nI worship You, I worship You",
      "You are here, healing every heart\nI worship You, I worship You",
      "Even when I don't see it, You're working\nEven when I don't feel it, You're working\nYou never stop, You never stop working!",
    ],
    createdAt: Date.now() - 80000,
    updatedAt: Date.now() - 80000,
  },
  {
    id: "john-3-16",
    title: "John 3:16",
    category: "scripture",
    author: "Apostle John",
    content: `For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.

For God sent not his Son into the world to condemn the world; but that the world through him might be saved.`,
    lines: [
      "For God so loved the world, that he gave his only Son, that whoever believes in him should not perish but have eternal life.\n\nJohn 3:16",
      "For God sent not his Son into the world to condemn the world; but that the world through him might be saved.\n\nJohn 3:17",
    ],
    createdAt: Date.now() - 70000,
    updatedAt: Date.now() - 70000,
  },
];

const DEFAULT_SCHEDULES = [
  {
    id: "sunday-morning-worship",
    name: "Sunday Morning Service Set",
    items: [
      {
        id: "item-1",
        libraryItemId: "psalm-23",
        title: "Opening Scripture: Psalm 23",
        category: "scripture",
        lines: DEFAULT_LIBRARY_ITEMS[0].lines,
      },
      {
        id: "item-2",
        libraryItemId: "amazing-grace",
        title: "Hymn: Amazing Grace",
        category: "hymn",
        lines: DEFAULT_LIBRARY_ITEMS[1].lines,
      },
      {
        id: "item-3",
        libraryItemId: "way-maker",
        title: "Praise: Way Maker",
        category: "song",
        lines: DEFAULT_LIBRARY_ITEMS[2].lines,
      },
    ],
    createdAt: Date.now() - 200000,
    updatedAt: Date.now() - 200000,
  },
];

const DEFAULT_TIMER_SLOTS = [
  { id: "slot-1", title: "Opening & Welcome", durationSec: 300, speaker: "Host / Worship Leader" },
  { id: "slot-2", title: "Praise & Worship", durationSec: 1200, speaker: "Worship Team" },
  { id: "slot-3", title: "Announcements & Offering", durationSec: 420, speaker: "Pastoral Team" },
  { id: "slot-4", title: "Sermon / Message", durationSec: 2100, speaker: "Lead Pastor" },
  { id: "slot-5", title: "Altar Call & Closing Benediction", durationSec: 360, speaker: "Pastor" },
];

const DEFAULT_TIMER_STATE = {
  status: "idle",
  durationSec: 300, // Matches first slot (5 min)
  remainingSec: 300,
  startedAt: null,
  targetEndTime: null,
  allowOvertime: true,
  warningThresholdSec: 300, // 5 min
  criticalThresholdSec: 60, // 1 min
  title: "Opening & Welcome",
  promptMessage: null,
  promptVisible: false,
  slots: DEFAULT_TIMER_SLOTS,
  activeSlotIndex: 0,
  autoAdvance: false,
  showNextProgramAlert: true,
  fontSizeScale: 120,
  clearTextFontSizeScale: 180,
};

function loadSavedStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const data = JSON.parse(fs.readFileSync(STORE_PATH, "utf-8"));
      return data;
    }
  } catch (err) {
    console.error("Error loading store.json:", err);
  }
  return null;
}

const saved = loadSavedStore();

function createInitialSessionState(savedData) {
  let initialTimerState = { ...DEFAULT_TIMER_STATE };
  if (savedData?.timerState) {
    initialTimerState = { ...DEFAULT_TIMER_STATE, ...savedData.timerState };
    if (initialTimerState.status === "running" && initialTimerState.targetEndTime) {
      const now = Date.now();
      initialTimerState.remainingSec = Math.floor((initialTimerState.targetEndTime - now) / 1000);
    }
  }

  return {
    title: savedData?.title || "Psalm 23",
    subtitle: savedData?.subtitle || "Scripture Reading",
    category: savedData?.category || "scripture",
    lines: savedData?.lines || DEFAULT_LIBRARY_ITEMS[0].lines,
    cur: 0,
    playing: false,
    wpm: savedData?.wpm || 130,
    lineStartedAt: null,
    lineDurationMs: null,

    liveState: {
      isBlackout: false,
      isClearText: false,
      isLogo: false,
      isFrozen: false,
      quickAlert: null,
    },

    timerState: initialTimerState,

    theme: savedData?.theme
      ? { ...DEFAULT_THEME, ...savedData.theme }
      : { ...DEFAULT_THEME },

    currentScheduleId: savedData?.currentScheduleId || "sunday-morning-worship",
    activeScheduleIndex: 0,
    schedule: savedData?.schedule || DEFAULT_SCHEDULES[0].items,

    savedSchedules: savedData?.savedSchedules || DEFAULT_SCHEDULES,
    library: savedData?.library || DEFAULT_LIBRARY_ITEMS,
    updatedAt: savedData?.updatedAt || Date.now(),
    advanceTimer: null,
  };
}

const sessions = new Map();

// Initialize sessions from store.json
if (saved && saved.sessions && typeof saved.sessions === "object") {
  for (const [id, sData] of Object.entries(saved.sessions)) {
    sessions.set(id.toLowerCase(), createInitialSessionState(sData));
  }
} else if (saved && typeof saved === "object") {
  sessions.set("default", createInitialSessionState(saved));
}
if (!sessions.has("default")) {
  sessions.set("default", createInitialSessionState(null));
}

function getSession(sessionId = "default") {
  const id = (sessionId || "default").trim().toLowerCase() || "default";
  if (!sessions.has(id)) {
    sessions.set(id, createInitialSessionState(null));
  }
  return sessions.get(id);
}

let saveDebounceTimer = null;

function saveStoreToDisk() {
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => {
    try {
      const sessionsObj = {};
      for (const [id, s] of sessions.entries()) {
        sessionsObj[id] = {
          title: s.title,
          subtitle: s.subtitle,
          category: s.category,
          lines: s.lines,
          wpm: s.wpm,
          theme: s.theme,
          timerState: {
            ...s.timerState,
            remainingSec:
              s.timerState.status === "running" && s.timerState.targetEndTime
                ? Math.floor((s.timerState.targetEndTime - Date.now()) / 1000)
                : s.timerState.remainingSec,
          },
          currentScheduleId: s.currentScheduleId,
          schedule: s.schedule,
          savedSchedules: s.savedSchedules,
          library: s.library,
          updatedAt: Date.now(),
        };
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify({ sessions: sessionsObj }, null, 2), "utf-8");
    } catch (err) {
      console.error("Failed to save store to disk:", err);
    }
  }, 300);
}

function lineDurationMs(text, wpm) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length || 1;
  return Math.max(2500, Math.round((words / wpm) * 60000) + 700);
}

function clearAdvanceTimer(state) {
  if (state.advanceTimer) {
    clearTimeout(state.advanceTimer);
    state.advanceTimer = null;
  }
}

function scheduleAdvance(sessionId) {
  const state = getSession(sessionId);
  clearAdvanceTimer(state);
  if (!state.playing) return;
  const text = state.lines[state.cur] || "";
  state.lineDurationMs = lineDurationMs(text, state.wpm);
  state.lineStartedAt = Date.now();

  state.advanceTimer = setTimeout(() => {
    if (state.cur + 1 < state.lines.length) {
      state.cur += 1;
      scheduleAdvance(sessionId);
    } else {
      state.playing = false;
      state.lineStartedAt = null;
      state.lineDurationMs = null;
    }
    broadcast(sessionId);
  }, state.lineDurationMs);
}

function setPlaying(sessionId, p) {
  const state = getSession(sessionId);
  state.playing = p;
  if (p) {
    scheduleAdvance(sessionId);
  } else {
    clearAdvanceTimer(state);
    state.lineStartedAt = null;
    state.lineDurationMs = null;
  }
}

function jumpTo(sessionId, idx) {
  const state = getSession(sessionId);
  if (idx < 0 || idx >= state.lines.length) return;
  state.cur = idx;
  if (state.playing) {
    scheduleAdvance(sessionId);
  } else {
    state.lineStartedAt = null;
    state.lineDurationMs = null;
  }
}

function restart(sessionId) {
  const state = getSession(sessionId);
  clearAdvanceTimer(state);
  state.cur = 0;
  state.playing = false;
  state.lineStartedAt = null;
  state.lineDurationMs = null;
}

function setLines(sessionId, title, subtitle, lines, category = "custom") {
  const state = getSession(sessionId);
  clearAdvanceTimer(state);
  const cleanTitle = title && title.trim() ? title.trim() : "Presentation";
  const isBlankScreen =
    category === "blank" || cleanTitle.toUpperCase() === "BLANK SCREEN";
  const isClearScreen =
    category === "clear" || cleanTitle.toUpperCase() === "CLEAR SCREEN";
  state.title = cleanTitle;
  state.subtitle = subtitle || "";
  state.category = category;
  // Clear activeScheduleIndex if the newly broadcast item is not the active schedule item
  const currentActiveScheduleItem =
    state.activeScheduleIndex >= 0 &&
    state.activeScheduleIndex < (state.schedule?.length || 0)
      ? state.schedule[state.activeScheduleIndex]
      : null;
  if (
    !currentActiveScheduleItem ||
    (currentActiveScheduleItem.title || "").trim().toLowerCase() !==
      cleanTitle.toLowerCase()
  ) {
    state.activeScheduleIndex = -1;
  }
  if (isBlankScreen) {
    state.lines = [""];
    if (state.liveState) {
      state.liveState.isBlackout = true;
      state.liveState.isClearText = false;
    }
  } else if (isClearScreen) {
    state.lines = [""];
    if (state.liveState) {
      state.liveState.isClearText = true;
      state.liveState.isBlackout = false;
    }
  } else {
    state.lines = (lines || []).filter((l) => l && l.trim().length > 0);
    if (state.lines.length === 0) state.lines = ["(Add content in editor)"];
    if (state.liveState) {
      state.liveState.isClearText = false;
      state.liveState.isBlackout = false;
    }
  }
  state.cur = 0;
  state.playing = false;
  state.lineStartedAt = null;
  state.lineDurationMs = null;
  saveStoreToDisk();
}

function setWpm(sessionId, wpm) {
  const state = getSession(sessionId);
  const n = Number(wpm);
  if (!Number.isFinite(n)) return;
  state.wpm = Math.max(40, Math.min(400, Math.round(n)));
  if (state.playing) scheduleAdvance(sessionId);
  saveStoreToDisk();
}

function setTheme(sessionId, newTheme) {
  const state = getSession(sessionId);
  if (!newTheme || typeof newTheme !== "object") return;
  state.theme = {
    ...state.theme,
    ...newTheme,
    ...(newTheme.scripture
      ? {
          scripture: {
            ...(state.theme.scripture || DEFAULT_SCRIPTURE_FORMATTING),
            ...newTheme.scripture,
          },
        }
      : {}),
    ...(newTheme.lyrics
      ? {
          lyrics: {
            ...(state.theme.lyrics || DEFAULT_LYRICS_FORMATTING),
            ...newTheme.lyrics,
          },
        }
      : {}),
  };
  saveStoreToDisk();
}

function setLiveState(sessionId, newLiveState) {
  const state = getSession(sessionId);
  state.liveState = { ...state.liveState, ...newLiveState };
}

function setQuickAlert(sessionId, text) {
  const state = getSession(sessionId);
  state.liveState.quickAlert = text && text.trim() ? text.trim() : null;
}

function loadScheduleItem(sessionId, index) {
  const state = getSession(sessionId);
  if (index >= 0 && index < state.schedule.length) {
    const item = state.schedule[index];
    const isBlankScreen =
      item.category === "blank" ||
      (item.title && item.title.trim().toUpperCase() === "BLANK SCREEN");
    const isClearScreen =
      item.category === "clear" ||
      (item.title && item.title.trim().toUpperCase() === "CLEAR SCREEN");
    state.activeScheduleIndex = index;
    state.title = item.title;
    state.category = item.category || "custom";
    if (isBlankScreen) {
      state.lines = [""];
      if (state.liveState) {
        state.liveState.isBlackout = true;
        state.liveState.isClearText = false;
      }
    } else if (isClearScreen) {
      state.lines = [""];
      if (state.liveState) {
        state.liveState.isClearText = true;
        state.liveState.isBlackout = false;
      }
    } else {
      state.lines =
        item.lines && item.lines.length > 0 ? item.lines : ["(Empty item)"];
      if (item.themeOverride) {
        state.theme = { ...state.theme, ...item.themeOverride };
      }
      if (state.liveState) {
        state.liveState.isBlackout = false;
        state.liveState.isClearText = false;
      }
    }
    state.cur = 0;
    state.playing = false;
    state.lineStartedAt = null;
    state.lineDurationMs = null;
    if (typeof item.durationSec === "number" && item.durationSec > 0) {
      startTimer(sessionId, item.durationSec, item.title);
    } else {
      saveStoreToDisk();
    }
  }
}

function saveSchedule(sessionId, schedule) {
  const state = getSession(sessionId);
  const existingIdx = state.savedSchedules.findIndex(
    (s) => s.id === schedule.id,
  );
  if (existingIdx >= 0) {
    state.savedSchedules[existingIdx] = schedule;
  } else {
    state.savedSchedules.push(schedule);
  }
  if (state.currentScheduleId === schedule.id) {
    state.schedule = schedule.items;
  }
  saveStoreToDisk();
}

function loadSchedule(sessionId, scheduleId) {
  const state = getSession(sessionId);
  const found = state.savedSchedules.find((s) => s.id === scheduleId);
  if (found) {
    state.currentScheduleId = found.id;
    state.schedule = found.items;
    state.activeScheduleIndex = 0;
    if (found.items.length > 0) {
      loadScheduleItem(sessionId, 0);
    }
    saveStoreToDisk();
  }
}

function deleteSchedule(sessionId, scheduleId) {
  const state = getSession(sessionId);
  state.savedSchedules = state.savedSchedules.filter(
    (s) => s.id !== scheduleId,
  );
  saveStoreToDisk();
}

function saveLibraryItem(sessionId, item) {
  const state = getSession(sessionId);
  const idx = state.library.findIndex((i) => i.id === item.id);
  if (idx >= 0) {
    state.library[idx] = item;
  } else {
    state.library.unshift(item);
  }
  saveStoreToDisk();
}

function deleteLibraryItem(sessionId, id) {
  const state = getSession(sessionId);
  state.library = state.library.filter((i) => i.id !== id);
  saveStoreToDisk();
}

function startTimer(sessionId, durationSec, title) {
  const state = getSession(sessionId);
  if (title && typeof title === "string") {
    state.timerState.title = title.trim();
  }
  if (typeof durationSec === "number" && durationSec > 0) {
    state.timerState.durationSec = Math.round(durationSec);
    state.timerState.remainingSec = Math.round(durationSec);
  } else if (state.timerState.status === "idle" || !state.timerState.remainingSec) {
    state.timerState.remainingSec = state.timerState.durationSec;
  }
  const remaining = state.timerState.remainingSec;
  state.timerState.startedAt = Date.now();
  state.timerState.targetEndTime = Date.now() + remaining * 1000;
  state.timerState.status = "running";
  saveStoreToDisk();
}

function pauseTimer(sessionId) {
  const state = getSession(sessionId);
  if (state.timerState.status === "running" && state.timerState.targetEndTime) {
    const diffSec = Math.round((state.timerState.targetEndTime - Date.now()) / 1000);
    state.timerState.remainingSec = diffSec;
    state.timerState.status = "paused";
    state.timerState.targetEndTime = null;
    state.timerState.startedAt = null;
    saveStoreToDisk();
  }
}

function resetTimer(sessionId) {
  const state = getSession(sessionId);
  state.timerState.remainingSec = state.timerState.durationSec;
  state.timerState.status = "idle";
  state.timerState.startedAt = null;
  state.timerState.targetEndTime = null;
  saveStoreToDisk();
}

function adjustTimer(sessionId, deltaSec) {
  const state = getSession(sessionId);
  const delta = Number(deltaSec);
  if (!Number.isFinite(delta)) return;
  if (state.timerState.status === "running" && state.timerState.targetEndTime) {
    state.timerState.targetEndTime += delta * 1000;
    state.timerState.remainingSec = Math.round((state.timerState.targetEndTime - Date.now()) / 1000);
  } else {
    state.timerState.remainingSec = Math.max(0, (state.timerState.remainingSec || 0) + delta);
    state.timerState.durationSec = Math.max(0, (state.timerState.durationSec || 0) + delta);
  }
  saveStoreToDisk();
}

function setTimerConfig(sessionId, config) {
  const state = getSession(sessionId);
  if (!config || typeof config !== "object") return;
  state.timerState = { ...state.timerState, ...config };
  if (config.durationSec && state.timerState.status === "idle") {
    state.timerState.remainingSec = config.durationSec;
  }
  saveStoreToDisk();
}

function setTimerPrompt(sessionId, message, visible) {
  const state = getSession(sessionId);
  state.timerState.promptMessage = message && message.trim() ? message.trim() : null;
  state.timerState.promptVisible = Boolean(visible && state.timerState.promptMessage);
  saveStoreToDisk();
}

function addTimerSlot(sessionId, slot) {
  const state = getSession(sessionId);
  if (!slot || !slot.title) return;
  const newSlot = {
    id: slot.id || `slot-${Date.now()}`,
    title: slot.title.trim(),
    durationSec: Math.max(5, Number(slot.durationSec) || 300),
    speaker: slot.speaker ? slot.speaker.trim() : undefined,
    notes: slot.notes ? slot.notes.trim() : undefined,
    warningThresholdSec: slot.warningThresholdSec,
  };
  if (!Array.isArray(state.timerState.slots)) {
    state.timerState.slots = [];
  }
  state.timerState.slots.push(newSlot);
  saveStoreToDisk();
}

function updateTimerSlot(sessionId, id, updates) {
  const state = getSession(sessionId);
  if (!Array.isArray(state.timerState.slots)) return;
  const index = state.timerState.slots.findIndex((s) => s.id === id);
  if (index === -1) return;

  state.timerState.slots[index] = {
    ...state.timerState.slots[index],
    ...updates,
  };

  // If we updated the currently active slot while idle, also update timer title & duration
  if (index === state.timerState.activeSlotIndex) {
    if (updates.title) state.timerState.title = updates.title;
    if (updates.durationSec && state.timerState.status === "idle") {
      state.timerState.durationSec = updates.durationSec;
      state.timerState.remainingSec = updates.durationSec;
    }
    if (updates.warningThresholdSec !== undefined) {
      state.timerState.warningThresholdSec = updates.warningThresholdSec;
    }
  }
  saveStoreToDisk();
}

function deleteTimerSlot(sessionId, id) {
  const state = getSession(sessionId);
  if (!Array.isArray(state.timerState.slots)) return;
  state.timerState.slots = state.timerState.slots.filter((s) => s.id !== id);
  if (state.timerState.activeSlotIndex >= state.timerState.slots.length) {
    state.timerState.activeSlotIndex = Math.max(0, state.timerState.slots.length - 1);
  }
  saveStoreToDisk();
}

function reorderTimerSlots(sessionId, slots) {
  const state = getSession(sessionId);
  if (!Array.isArray(slots)) return;
  state.timerState.slots = slots;
  saveStoreToDisk();
}

function jumpToTimerSlot(sessionId, index, autoStart = false) {
  const state = getSession(sessionId);
  if (!Array.isArray(state.timerState.slots) || state.timerState.slots.length === 0) return;
  const targetIndex = Math.max(0, Math.min(index, state.timerState.slots.length - 1));
  const slot = state.timerState.slots[targetIndex];
  if (!slot) return;

  const isAlreadyRunningThisSlot =
    state.timerState.activeSlotIndex === targetIndex &&
    state.timerState.status === "running" &&
    Boolean(state.timerState.targetEndTime);

  state.timerState.activeSlotIndex = targetIndex;
  state.timerState.title = slot.title;
  state.timerState.durationSec = slot.durationSec;
  state.timerState.warningThresholdSec = slot.warningThresholdSec || state.timerState.warningThresholdSec || 300;

  if (autoStart) {
    if (!isAlreadyRunningThisSlot) {
      state.timerState.remainingSec = slot.durationSec;
      state.timerState.startedAt = Date.now();
      state.timerState.targetEndTime = Date.now() + slot.durationSec * 1000;
      state.timerState.status = "running";
    }
  } else {
    state.timerState.remainingSec = slot.durationSec;
    state.timerState.status = "idle";
    state.timerState.startedAt = null;
    state.timerState.targetEndTime = null;
  }
  saveStoreToDisk();
}

function nextTimerSlot(sessionId, autoStart = false) {
  const state = getSession(sessionId);
  if (!Array.isArray(state.timerState.slots)) return;
  const nextIdx = state.timerState.activeSlotIndex + 1;
  if (nextIdx < state.timerState.slots.length) {
    jumpToTimerSlot(sessionId, nextIdx, autoStart);
  }
}

function prevTimerSlot(sessionId, autoStart = false) {
  const state = getSession(sessionId);
  if (!Array.isArray(state.timerState.slots)) return;
  const prevIdx = state.timerState.activeSlotIndex - 1;
  if (prevIdx >= 0) {
    jumpToTimerSlot(sessionId, prevIdx, autoStart);
  }
}

function setTimerSlots(sessionId, slots, activeIndex = 0) {
  const state = getSession(sessionId);
  if (!Array.isArray(slots)) return;
  state.timerState.slots = slots;
  state.timerState.activeSlotIndex = Math.max(0, Math.min(activeIndex, slots.length - 1));
  const activeSlot = state.timerState.slots[state.timerState.activeSlotIndex];
  if (activeSlot && state.timerState.status === "idle") {
    state.timerState.title = activeSlot.title;
    state.timerState.durationSec = activeSlot.durationSec;
    state.timerState.remainingSec = activeSlot.durationSec;
    if (activeSlot.warningThresholdSec) {
      state.timerState.warningThresholdSec = activeSlot.warningThresholdSec;
    }
  }
  saveStoreToDisk();
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogg": "video/ogg",
  ".pdf": "application/pdf",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

// --- Bible Provider Config & Helpers ---
const BIBLE_VERSIONS = {
  KJV: { id: "kjv", name: "King James Version", provider: "bible-api" },
  NKJV: { id: "NKJV", name: "New King James Version", provider: "bolls" },
  NIV: { id: "NIV", name: "New International Version", provider: "bolls" },
  ESV: { id: "ESV", name: "English Standard Version", provider: "bolls" },
  NLT: { id: "NLT", name: "New Living Translation", provider: "bolls" },
  NASB: { id: "NASB", name: "New American Standard Bible", provider: "bolls" },
  WEB: { id: "web", name: "World English Bible", provider: "bible-api" },
  ASV: { id: "asv", name: "American Standard Version", provider: "bible-api" },
  AMP: { id: "AMP", name: "Amplified Bible", provider: "bolls" },
  RSV: { id: "RSV", name: "Revised Standard Version", provider: "bolls" },
  BBE: { id: "bbe", name: "Bible in Basic English", provider: "bible-api" },
  DARBY: { id: "darby", name: "Darby Bible", provider: "bible-api" },
  DRA: { id: "DRB", name: "Douay-Rheims", provider: "bolls" },
  YLT: { id: "YLT", name: "Young's Literal Translation", provider: "bolls" },
  MSG: { id: "MSG", name: "The Message", provider: "bolls" },
  CSB: { id: "CSB17", name: "Christian Standard Bible", provider: "bolls" },
  NIRV: { id: "NIRV", name: "New International Reader's Version", provider: "bolls" },
  BSB: { id: "BSB", name: "Berean Standard Bible", provider: "bolls" },
  TLV: { id: "TLV", name: "Tree of Life Version", provider: "bolls" },
  CEB: { id: "CEB", name: "Common English Bible", provider: "bolls" },
  GNT: { id: "GNT", name: "Good News Translation", provider: "bolls" },
  TPT: { id: "TPT", name: "The Passion Translation", provider: "local" },
  YOR: { id: "YOR", name: "Bibeli Mímọ́ (Yoruba)", provider: "local" },
};

const BIBLE_BOOKS = [
  { id: 1, name: "Genesis", aliases: ["gen", "ge", "gn"] },
  { id: 2, name: "Exodus", aliases: ["exo", "ex", "exod"] },
  { id: 3, name: "Leviticus", aliases: ["lev", "le", "lv"] },
  { id: 4, name: "Numbers", aliases: ["num", "nu", "nm", "nb"] },
  { id: 5, name: "Deuteronomy", aliases: ["deut", "dt", "de"] },
  { id: 6, name: "Joshua", aliases: ["josh", "jos", "jsh"] },
  { id: 7, name: "Judges", aliases: ["judg", "jdg", "jg", "jdgs"] },
  { id: 8, name: "Ruth", aliases: ["rth", "ru"] },
  { id: 9, name: "1 Samuel", aliases: ["1 samuel", "1samuel", "1 sam", "1sam", "1 s", "1s", "1sa", "1 sm", "first samuel"] },
  { id: 10, name: "2 Samuel", aliases: ["2 samuel", "2samuel", "2 sam", "2sam", "2 s", "2s", "2sa", "2 sm", "second samuel"] },
  { id: 11, name: "1 Kings", aliases: ["1 kings", "1kings", "1 kgs", "1kgs", "1 k", "1k", "1ki", "first kings"] },
  { id: 12, name: "2 Kings", aliases: ["2 kings", "2kings", "2 kgs", "2kgs", "2 k", "2k", "2ki", "second kings"] },
  { id: 13, name: "1 Chronicles", aliases: ["1 chronicles", "1chronicles", "1 chr", "1chr", "1 ch", "1ch", "first chronicles"] },
  { id: 14, name: "2 Chronicles", aliases: ["2 chronicles", "2chronicles", "2 chr", "2chr", "2 ch", "2ch", "second chronicles"] },
  { id: 15, name: "Ezra", aliases: ["ezr"] },
  { id: 16, name: "Nehemiah", aliases: ["neh", "ne"] },
  { id: 17, name: "Esther", aliases: ["est", "esth", "es"] },
  { id: 18, name: "Job", aliases: ["jb"] },
  { id: 19, name: "Psalms", aliases: ["psalm", "psalms", "psa", "pss", "ps"] },
  { id: 20, name: "Proverbs", aliases: ["prov", "pro", "prv", "pr"] },
  { id: 21, name: "Ecclesiastes", aliases: ["eccles", "eccl", "ecc", "ec"] },
  { id: 22, name: "Song of Solomon", aliases: ["song of songs", "song", "sos", "canticle of canticles"] },
  { id: 23, name: "Isaiah", aliases: ["isa", "is"] },
  { id: 24, name: "Jeremiah", aliases: ["jer", "je", "jr"] },
  { id: 25, name: "Lamentations", aliases: ["lam", "la"] },
  { id: 26, name: "Ezekiel", aliases: ["ezek", "eze", "ezk"] },
  { id: 27, name: "Daniel", aliases: ["dan", "da", "dn"] },
  { id: 28, name: "Hosea", aliases: ["hos", "ho"] },
  { id: 29, name: "Joel", aliases: ["jl", "joe"] },
  { id: 30, name: "Amos", aliases: ["am"] },
  { id: 31, name: "Obadiah", aliases: ["obad", "oba", "ob"] },
  { id: 32, name: "Jonah", aliases: ["jon", "jnh"] },
  { id: 33, name: "Micah", aliases: ["mic", "mc"] },
  { id: 34, name: "Nahum", aliases: ["nah", "na"] },
  { id: 35, name: "Habakkuk", aliases: ["hab", "hb"] },
  { id: 36, name: "Zephaniah", aliases: ["zeph", "zep", "zp"] },
  { id: 37, name: "Haggai", aliases: ["hag", "hg"] },
  { id: 38, name: "Zechariah", aliases: ["zech", "zec", "zc"] },
  { id: 39, name: "Malachi", aliases: ["mal", "ml"] },
  { id: 40, name: "Matthew", aliases: ["matt", "mat", "mt"] },
  { id: 41, name: "Mark", aliases: ["mrk", "mar", "mk"] },
  { id: 42, name: "Luke", aliases: ["luk", "lu", "lk"] },
  { id: 43, name: "John", aliases: ["jhn", "jn"] },
  { id: 44, name: "Acts", aliases: ["act", "ac"] },
  { id: 45, name: "Romans", aliases: ["rom", "ro", "rm"] },
  { id: 46, name: "1 Corinthians", aliases: ["1 corinthians", "1corinthians", "1 cor", "1cor", "1 co", "1co", "first corinthians"] },
  { id: 47, name: "2 Corinthians", aliases: ["2 corinthians", "2corinthians", "2 cor", "2cor", "2 co", "2co", "second corinthians"] },
  { id: 48, name: "Galatians", aliases: ["gal", "ga"] },
  { id: 49, name: "Ephesians", aliases: ["eph", "ep"] },
  { id: 50, name: "Philippians", aliases: ["phil", "php", "pp"] },
  { id: 51, name: "Colossians", aliases: ["col", "co"] },
  { id: 52, name: "1 Thessalonians", aliases: ["1 thessalonians", "1thessalonians", "1 thess", "1thess", "1 th", "1th", "first thessalonians"] },
  { id: 53, name: "2 Thessalonians", aliases: ["2 thessalonians", "2thessalonians", "2 thess", "2thess", "2 th", "2th", "second thessalonians"] },
  { id: 54, name: "1 Timothy", aliases: ["1 timothy", "1timothy", "1 tim", "1tim", "1 ti", "1ti", "first timothy"] },
  { id: 55, name: "2 Timothy", aliases: ["2 timothy", "2timothy", "2 tim", "2tim", "2 ti", "2ti", "second timothy"] },
  { id: 56, name: "Titus", aliases: ["tit", "ti"] },
  { id: 57, name: "Philemon", aliases: ["philem", "phm", "pm"] },
  { id: 58, name: "Hebrews", aliases: ["heb", "he"] },
  { id: 59, name: "James", aliases: ["jas", "jm"] },
  { id: 60, name: "1 Peter", aliases: ["1 peter", "1peter", "1 pet", "1pet", "1 pe", "1pe", "1 pt", "1pt", "first peter"] },
  { id: 61, name: "2 Peter", aliases: ["2 peter", "2peter", "2 pet", "2pet", "2 pe", "2pe", "2 pt", "2pt", "second peter"] },
  { id: 62, name: "1 John", aliases: ["1 john", "1john", "1 jhn", "1jhn", "1 jn", "1jn", "first john"] },
  { id: 63, name: "2 John", aliases: ["2 john", "2john", "2 jhn", "2jhn", "2 jn", "2jn", "second john"] },
  { id: 64, name: "3 John", aliases: ["3 john", "3john", "3 jhn", "3jhn", "3 jn", "3jn", "third john"] },
  { id: 65, name: "Jude", aliases: ["jud", "jd"] },
  { id: 66, name: "Revelation", aliases: ["rev", "re", "rv", "apocalypse"] }
];

const BIBLE_BOOK_MAP = {};
for (const b of BIBLE_BOOKS) {
  BIBLE_BOOK_MAP[b.name.toLowerCase()] = b;
  for (const a of b.aliases) {
    BIBLE_BOOK_MAP[a.toLowerCase()] = b;
  }
}

function findBibleBook(str) {
  if (!str) return null;
  const s = str.trim().toLowerCase().replace(/\s+/g, " ");
  if (BIBLE_BOOK_MAP[s]) return BIBLE_BOOK_MAP[s];

  // Prefix match on canonical name (e.g. "joh" -> "John", "mat" -> "Matthew")
  const prefixMatch = BIBLE_BOOKS.find((b) => b.name.toLowerCase().startsWith(s));
  if (prefixMatch) return prefixMatch;

  // Prefix match on alias
  const aliasMatch = BIBLE_BOOKS.find((b) => b.aliases.some((a) => a.toLowerCase().startsWith(s)));
  if (aliasMatch) return aliasMatch;

  // Includes match
  const incMatch = BIBLE_BOOKS.find((b) => b.name.toLowerCase().includes(s));
  if (incMatch) return incMatch;

  return null;
}

function parseRefParts(ref) {
  if (!ref) return null;
  const clean = ref.replace(/[-–—:\s]+$/, "").trim();
  const m = clean.match(/^([\d]?\s*[a-zA-Z\s]+?)\s*(\d+)(?:[:\s]+(\d+)(?:\s*[-–—]\s*(\d+))?)?$/);
  if (!m) return null;
  const bookStr = m[1].trim().toLowerCase().replace(/\s+/g, " ");
  const chapter = parseInt(m[2], 10);
  const verseStart = m[3] ? parseInt(m[3], 10) : null;
  const verseEnd = m[4] ? parseInt(m[4], 10) : (verseStart !== null ? verseStart : null);
  return { bookStr, chapter, verseStart, verseEnd };
}

const BIBLES_DIR = path.join(DATA_DIR, "bibles");
const BIBLE_CACHE_DIR = path.join(BIBLES_DIR, "cache");
if (!fs.existsSync(BIBLES_DIR)) fs.mkdirSync(BIBLES_DIR, { recursive: true });
if (!fs.existsSync(BIBLE_CACHE_DIR)) fs.mkdirSync(BIBLE_CACHE_DIR, { recursive: true });

// In-memory cache of loaded full Bible translations
const loadedBibles = new Map();
// In-memory cache of fast phrase-search indexes per Bible version
const bibleSearchIndexes = new Map();

const PHRASE_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "had", "has", "have", "he", "her", "him", "his", "i", "if", "in", "into",
  "is", "it", "its", "me", "my", "not", "of", "on", "or", "our", "out",
  "shall", "she", "so", "that", "the", "their", "them", "then", "there",
  "they", "this", "to", "unto", "up", "us", "was", "we", "were", "what",
  "when", "which", "who", "will", "with", "ye", "you", "your", "thou",
  "thee", "thy", "thine",
]);

const ARCHAIC_WORD_MAP = {
  thou: "you",
  thee: "you",
  ye: "you",
  thy: "your",
  thine: "your",
  hath: "has",
  hast: "have",
  doth: "does",
  dost: "do",
  art: "are",
  shalt: "shall",
  wilt: "will",
  saith: "says",
  cometh: "comes",
  goeth: "goes",
  maketh: "makes",
  giveth: "gives",
  loveth: "loves",
  liveth: "lives",
  knoweth: "knows",
  heareth: "hears",
  seeth: "sees",
  walketh: "walks",
  dwelleth: "dwells",
  trusteth: "trusts",
  feareth: "fears",
  keepeth: "keeps",
  leadeth: "leads",
  restoreth: "restores",
  endureth: "endures",
  abideth: "abides",
  believeth: "believes",
  perish: "perish",
  unto: "to",
};

function normalizePhraseText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalizeSearchToken(token) {
  return ARCHAIC_WORD_MAP[token] || token;
}

function getBibleSearchIndex(version) {
  let code = (version || "KJV").toUpperCase();
  if (bibleSearchIndexes.has(code)) return bibleSearchIndexes.get(code);

  let full = getLoadedBible(code);
  if (!full && code !== "KJV") {
    code = "KJV";
    if (bibleSearchIndexes.has(code)) return bibleSearchIndexes.get(code);
    full = getLoadedBible("KJV");
  }
  if (!full || !full.books) return null;

  const verses = [];
  const wordMap = new Map();

  const bookIds = Object.keys(full.books).sort((a, b) => Number(a) - Number(b));
  for (const bookIdStr of bookIds) {
    const bookObj = full.books[bookIdStr];
    if (!bookObj || !bookObj.chapters) continue;
    const bookId = Number(bookIdStr);
    const metaBook = BIBLE_BOOKS.find((b) => b.id === bookId);
    const bookName = metaBook ? metaBook.name : bookObj.name || `Book ${bookId}`;

    const chapterKeys = Object.keys(bookObj.chapters).sort((a, b) => Number(a) - Number(b));
    for (const chStr of chapterKeys) {
      const chNum = Number(chStr);
      const chVerses = bookObj.chapters[chStr];
      if (!Array.isArray(chVerses)) continue;

      for (const vObj of chVerses) {
        if (!vObj || !vObj.text) continue;
        const cleanText = String(vObj.text).replace(/\s+/g, " ").trim();
        const normalized = normalizePhraseText(cleanText);
        if (!normalized) continue;

        const rawTokens = normalized.split(" ");
        const canonTokens = rawTokens.map(canonicalizeSearchToken);
        const canonText = canonTokens.join(" ");
        const idx = verses.length;

        verses.push({
          bookId,
          bookName,
          chapter: chNum,
          verse: vObj.verse,
          reference: `${bookName} ${chNum}:${vObj.verse}`,
          text: cleanText,
          normalized,
          canonText,
          canonTokens,
        });

        const seenInVerse = new Set();
        for (const tok of canonTokens) {
          if (tok.length < 2 || seenInVerse.has(tok)) continue;
          seenInVerse.add(tok);
          let list = wordMap.get(tok);
          if (!list) {
            list = [];
            wordMap.set(tok, list);
          }
          list.push(idx);
        }
      }
    }
  }

  const index = {
    version: code,
    verses,
    wordMap,
    wordKeys: Array.from(wordMap.keys()),
  };
  bibleSearchIndexes.set(code, index);
  return index;
}

function findExactPhraseMatchesInIndex(index, normQuery, canonQuery, limit) {
  const exactMatches = [];
  const paddedNorm = ` ${normQuery} `;
  const paddedCanon = ` ${canonQuery} `;
  const queryLen = normQuery.length;

  for (let i = 0; i < index.verses.length; i++) {
    const v = index.verses[i];
    let score = 0;
    let matchType = "";

    if (v.normalized.includes(normQuery)) {
      matchType = "exact";
      if (` ${v.normalized} `.includes(paddedNorm)) {
        // Tier 1A: Exact whole-word phrase match in selected version
        score = 20000;
        if (v.normalized.startsWith(normQuery)) score += 600;
      } else {
        // Tier 1B: Exact substring phrase match (e.g. while typing last word)
        score = 16500;
        if (v.normalized.startsWith(normQuery)) score += 400;
      }
      // Prefer verses where the matched phrase is a larger portion of the verse
      score += Math.round((queryLen / Math.max(queryLen, v.normalized.length)) * 500);
      // Slight tie-breaker for earlier position in verse
      const pos = v.normalized.indexOf(normQuery);
      score -= Math.min(120, pos * 0.5);
    } else if (canonQuery !== normQuery && v.canonText.includes(canonQuery)) {
      matchType = "exact";
      if (` ${v.canonText} `.includes(paddedCanon)) {
        // Tier 1C: Exact whole-word phrase match after archaic/modern normalization
        score = 14500;
        if (v.canonText.startsWith(canonQuery)) score += 450;
      } else {
        score = 13500;
      }
      score += Math.round((canonQuery.length / Math.max(canonQuery.length, v.canonText.length)) * 400);
    }

    if (score > 0) {
      exactMatches.push({
        verseIdx: i,
        bookId: v.bookId,
        reference: v.reference,
        bookName: v.bookName,
        chapter: v.chapter,
        verse: v.verse,
        text: v.text,
        version: index.version,
        matchType,
        score: Math.round(score),
      });
    }
  }

  exactMatches.sort((a, b) => b.score - a.score);
  return exactMatches.slice(0, limit);
}

function longestContiguousRun(verseTokens, queryTokens) {
  let maxRun = 0;
  for (let i = 0; i < verseTokens.length; i++) {
    for (let j = 0; j < queryTokens.length; j++) {
      let run = 0;
      while (
        i + run < verseTokens.length &&
        j + run < queryTokens.length &&
        (verseTokens[i + run] === queryTokens[j + run] ||
          (j + run === queryTokens.length - 1 &&
            queryTokens[j + run].length >= 3 &&
            verseTokens[i + run].startsWith(queryTokens[j + run])))
      ) {
        run++;
      }
      if (run > maxRun) maxRun = run;
    }
  }
  return maxRun;
}

function searchBibleByPhrase(query, version, limit = 8) {
  const normQuery = normalizePhraseText(query);
  if (normQuery.length < 2) return [];

  const index = getBibleSearchIndex(version);
  if (!index) return [];

  const rawQueryTokens = normQuery.split(" ").filter(Boolean);
  if (rawQueryTokens.length === 0) return [];

  const canonQueryTokens = rawQueryTokens.map(canonicalizeSearchToken);
  const canonQuery = canonQueryTokens.join(" ");

  // =========================================================================
  // TIER 1 (HIGHEST PRIORITY): Full-Bible Exact Phrase Scan (never truncated)
  // =========================================================================
  const exactResults = findExactPhraseMatchesInIndex(
    index,
    normQuery,
    canonQuery,
    limit
  );

  // If we already have enough exact phrase matches, return them immediately!
  if (exactResults.length >= limit) {
    return exactResults.map(({ verseIdx, bookId, ...rest }) => rest);
  }

  const seenRefs = new Set(exactResults.map((r) => r.reference));
  const combined = [...exactResults];

  // =========================================================================
  // TIER 1.5: Cross-Version Exact Phrase Fallback (KJV / NIV) for multi-word phrases
  // e.g. user types NIV phrasing "for i know the plans" while KJV is selected,
  // or KJV phrasing "i can do all things through christ" while NIV is selected.
  // =========================================================================
  if (exactResults.length === 0 && rawQueryTokens.length >= 2) {
    const fallbackVersions = ["KJV", "NIV", "NKJV"].filter(
      (v) => v !== index.version
    );
    for (const fbVer of fallbackVersions) {
      const fbIndex = getBibleSearchIndex(fbVer);
      if (!fbIndex) continue;
      const fbExact = findExactPhraseMatchesInIndex(
        fbIndex,
        normQuery,
        canonQuery,
        Math.min(4, limit - combined.length)
      );
      for (const hit of fbExact) {
        if (seenRefs.has(hit.reference)) continue;
        // Map back to the user's selected version text so it stays consistent
        const localCh = getLocalChapter(index.version, hit.bookId, hit.chapter);
        const mappedVerse = Array.isArray(localCh)
          ? localCh.find((vv) => vv.verse === hit.verse)
          : null;
        seenRefs.add(hit.reference);
        combined.push({
          reference: hit.reference,
          bookName: hit.bookName,
          chapter: hit.chapter,
          verse: hit.verse,
          text: mappedVerse ? mappedVerse.text : hit.text,
          version: mappedVerse ? index.version : hit.version,
          matchType: "exact",
          score: 11500 + Math.round((hit.score - 13000) * 0.1),
        });
        if (combined.length >= limit) break;
      }
      if (combined.length >= limit) break;
    }
  }

  // If we have enough exact matches now, return them!
  if (combined.length >= limit) {
    combined.sort((a, b) => b.score - a.score);
    return combined.slice(0, limit).map(({ verseIdx, bookId, ...rest }) => rest);
  }

  // =========================================================================
  // TIER 2: Contiguous Sub-Phrase & Closest Ordered Token Match
  // =========================================================================
  const nonStopTokens = canonQueryTokens.filter(
    (t) => t.length >= 2 && !PHRASE_STOP_WORDS.has(t)
  );
  const activeTokens = nonStopTokens.length > 0 ? nonStopTokens : canonQueryTokens;
  const uniqueActive = Array.from(new Set(activeTokens));
  const lastToken = canonQueryTokens[canonQueryTokens.length - 1];

  const candidateHits = new Map(); // verseIdx -> { matchedTokens: number, idfSum: number }
  const totalVerses = index.verses.length || 31102;

  for (const tok of uniqueActive) {
    const postings = index.wordMap.get(tok);
    const isLast = tok === lastToken && tok.length >= 3;
    const matchedThisToken = new Set();

    if (postings && postings.length > 0) {
      const idf = Math.log(1 + totalVerses / (1 + postings.length));
      for (let i = 0; i < postings.length; i++) {
        const vIdx = postings[i];
        matchedThisToken.add(vIdx);
        let entry = candidateHits.get(vIdx);
        if (!entry) {
          entry = { count: 0, idfSum: 0 };
          candidateHits.set(vIdx, entry);
        }
        entry.count += 1;
        entry.idfSum += idf;
      }
    }

    // Prefix matching for last word (still typing) or unseen words — never double-count same verse
    if (isLast || (!postings && tok.length >= 4)) {
      let prefixMatchesCount = 0;
      for (let k = 0; k < index.wordKeys.length; k++) {
        const key = index.wordKeys[k];
        if (key !== tok && key.startsWith(tok)) {
          const pList = index.wordMap.get(key);
          if (!pList) continue;
          const idf = Math.log(1 + totalVerses / (1 + pList.length)) * 0.75;
          for (let i = 0; i < pList.length; i++) {
            const vIdx = pList[i];
            if (matchedThisToken.has(vIdx)) continue;
            matchedThisToken.add(vIdx);
            let entry = candidateHits.get(vIdx);
            if (!entry) {
              entry = { count: 0, idfSum: 0 };
              candidateHits.set(vIdx, entry);
            }
            entry.count += 0.85;
            entry.idfSum += idf;
          }
          prefixMatchesCount++;
          if (prefixMatchesCount >= 20) break;
        }
      }
    }
  }

  if (candidateHits.size > 0) {
    const prelim = Array.from(candidateHits.entries());
    // Sort by matched token count FIRST, then IDF sum so high-coverage verses are never dropped
    if (prelim.length > 600) {
      prelim.sort((a, b) => {
        if (Math.floor(b[1].count) !== Math.floor(a[1].count)) {
          return b[1].count - a[1].count;
        }
        return b[1].idfSum - a[1].idfSum;
      });
      prelim.length = 600;
    }

    const minRequiredMatches =
      uniqueActive.length >= 3 ? Math.max(2, Math.ceil(uniqueActive.length * 0.5)) : 1;

    const scored = [];
    for (let i = 0; i < prelim.length; i++) {
      const [vIdx, hit] = prelim[i];
      if (hit.count < minRequiredMatches && exactResults.length > 0) continue;

      const v = index.verses[vIdx];
      if (seenRefs.has(v.reference)) continue;

      let score = hit.idfSum * 40;
      const coverage = Math.min(1, hit.count / uniqueActive.length);
      score += coverage * 1200;

      if (canonQueryTokens.length >= 2) {
        // Longest contiguous matching phrase run (huge priority for phrase-like matches)
        const maxRun = longestContiguousRun(v.canonTokens, canonQueryTokens);
        if (maxRun >= 2) {
          score += maxRun * 750;
        }

        let matchedAllCount = 0;
        let inOrderCount = 0;
        let firstPos = -1;
        let lastPos = -1;
        let cursor = 0;

        for (let t = 0; t < canonQueryTokens.length; t++) {
          const qt = canonQueryTokens[t];
          const isLastWord = t === canonQueryTokens.length - 1;
          let foundAt = -1;

          for (let p = cursor; p < v.canonTokens.length; p++) {
            const vt = v.canonTokens[p];
            if (vt === qt || (isLastWord && qt.length >= 3 && vt.startsWith(qt))) {
              foundAt = p;
              break;
            }
          }
          if (foundAt !== -1) {
            inOrderCount++;
            if (firstPos === -1) firstPos = foundAt;
            lastPos = foundAt;
            cursor = foundAt + 1;
            matchedAllCount++;
          } else {
            const anyAt = v.canonTokens.findIndex(
              (vt) => vt === qt || (isLastWord && qt.length >= 3 && vt.startsWith(qt))
            );
            if (anyAt !== -1) matchedAllCount++;
          }
        }

        const allCoverage = matchedAllCount / canonQueryTokens.length;
        const orderRatio = inOrderCount / canonQueryTokens.length;
        score += allCoverage * 800 + orderRatio * 900;

        if (inOrderCount >= 2 && firstPos !== -1 && lastPos >= firstPos) {
          const span = lastPos - firstPos + 1;
          const density = inOrderCount / span;
          score += density * 700;
        }
      }

      score -= Math.min(60, v.text.length * 0.05);

      if (score > 0) {
        scored.push({
          reference: v.reference,
          bookName: v.bookName,
          chapter: v.chapter,
          verse: v.verse,
          text: v.text,
          version: index.version,
          matchType: "closest",
          score: Math.round(score),
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    for (const item of scored) {
      if (combined.length >= limit) break;
      combined.push(item);
    }
  }

  combined.sort((a, b) => b.score - a.score);
  return combined.slice(0, limit).map(({ verseIdx, bookId, ...rest }) => rest);
}

function getReferencePreviewVerses(cleanRef, version) {
  const refParts = parseRefParts(cleanRef);
  if (!refParts || !refParts.chapter) return null;
  const bookInfo = findBibleBook(refParts.bookStr);
  if (!bookInfo) return null;

  const localVerses = getLocalChapter(version, bookInfo.id, refParts.chapter);
  if (!localVerses || !Array.isArray(localVerses) || localVerses.length === 0) {
    return null;
  }

  const effectiveVersion = (version || "KJV").toUpperCase();
  if (refParts.verseStart !== null) {
    const startV = refParts.verseStart;
    const endV = refParts.verseEnd !== null ? refParts.verseEnd : startV;
    const matched = localVerses.filter((v) => v.verse >= startV && v.verse <= endV);
    if (matched.length === 0) return null;

    const combinedText = matched.map((v) => v.text).join(" ");
    const refStr =
      endV > startV
        ? `${bookInfo.name} ${refParts.chapter}:${startV}-${endV}`
        : `${bookInfo.name} ${refParts.chapter}:${startV}`;

    const previews = [
      {
        reference: refStr,
        bookName: bookInfo.name,
        chapter: refParts.chapter,
        verse: startV,
        text: combinedText,
        version: effectiveVersion,
      },
    ];

    // Also include single-verse previews for adjacent verses (for 2-3 verse range suggestions)
    const next1 = localVerses.find((v) => v.verse === startV + 1);
    const next2 = localVerses.find((v) => v.verse === startV + 2);
    if (endV === startV && next1) {
      previews.push({
        reference: `${bookInfo.name} ${refParts.chapter}:${startV}-${startV + 1}`,
        bookName: bookInfo.name,
        chapter: refParts.chapter,
        verse: startV,
        text: `${matched[0].text} ${next1.text}`,
        version: effectiveVersion,
      });
    }
    if (endV === startV && next1 && next2) {
      previews.push({
        reference: `${bookInfo.name} ${refParts.chapter}:${startV}-${startV + 2}`,
        bookName: bookInfo.name,
        chapter: refParts.chapter,
        verse: startV,
        text: `${matched[0].text} ${next1.text} ${next2.text}`,
        version: effectiveVersion,
      });
    }
    return previews;
  }

  // Chapter-only preview: return verse 1 preview + chapter info
  const firstVerse = localVerses[0];
  if (!firstVerse) return null;
  return [
    {
      reference: `${bookInfo.name} ${refParts.chapter}:1`,
      bookName: bookInfo.name,
      chapter: refParts.chapter,
      verse: 1,
      text: firstVerse.text,
      version: effectiveVersion,
    },
    {
      reference: `${bookInfo.name} ${refParts.chapter}`,
      bookName: bookInfo.name,
      chapter: refParts.chapter,
      verse: 1,
      text: firstVerse.text,
      version: effectiveVersion,
    },
  ];
}

function getLoadedBible(version) {
  const code = (version || "KJV").toUpperCase();
  if (loadedBibles.has(code)) return loadedBibles.get(code);

  const filePath = path.join(BIBLES_DIR, `${code}.json`);
  if (fs.existsSync(filePath)) {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      loadedBibles.set(code, data);
      return data;
    } catch (e) {
      console.error(`Failed to parse local Bible ${code}.json:`, e.message);
    }
  }
  return null;
}

// Get chapter verses from local full Bible or local cache
function getLocalChapter(version, bookId, chapter) {
  const code = (version || "KJV").toUpperCase();

  // 1. Check full loaded Bible
  const full = getLoadedBible(code);
  if (
    full &&
    full.books &&
    full.books[bookId] &&
    full.books[bookId].chapters &&
    full.books[bookId].chapters[chapter]
  ) {
    return full.books[bookId].chapters[chapter];
  }

  // 2. Check local chapter cache file
  const cacheFile = path.join(BIBLE_CACHE_DIR, code, `${bookId}_${chapter}.json`);
  if (fs.existsSync(cacheFile)) {
    try {
      return JSON.parse(fs.readFileSync(cacheFile, "utf-8"));
    } catch {}
  }

  return null;
}

// Save chapter to local cache
function saveLocalChapter(version, bookId, chapter, verses) {
  if (!verses || !Array.isArray(verses) || verses.length === 0) return;
  try {
    const code = (version || "KJV").toUpperCase();
    const dir = path.join(BIBLE_CACHE_DIR, code);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${bookId}_${chapter}.json`);
    fs.writeFileSync(file, JSON.stringify(verses), "utf-8");
  } catch (e) {
    console.error("Error saving local chapter cache:", e.message);
  }
}

// Format local verses to standard response
function formatLocalScriptureResult(version, bookInfo, refParts, chapterVerses) {
  const { chapter, verseStart, verseEnd } = refParts;
  const versionConfig = BIBLE_VERSIONS[version] || BIBLE_VERSIONS["KJV"];

  let filtered = chapterVerses;
  if (verseStart !== null && verseStart !== undefined) {
    filtered = chapterVerses.filter(
      (v) => v.verse >= verseStart && (verseEnd === null || v.verse <= verseEnd)
    );
  }

  if (filtered.length === 0) {
    return {
      error: `Verse ${verseStart}${verseEnd && verseEnd !== verseStart ? `-${verseEnd}` : ""} was not found in ${bookInfo.name} ${chapter}. (${bookInfo.name} ${chapter} contains ${chapterVerses.length} verses in ${version}).`,
      reference: `${bookInfo.name} ${chapter}`,
      version,
      source: "local",
    };
  }

  const refString = `${bookInfo.name} ${chapter}:${
    verseStart
      ? verseEnd && verseEnd !== verseStart
        ? `${verseStart}-${verseEnd}`
        : verseStart
      : `1-${chapterVerses.length}`
  }`;

  return {
    reference: refString,
    version,
    versionName: versionConfig?.name || version,
    verses: filtered,
    plainContent: filtered.map((v) => `${v.verse} ${v.text}`).join("\n\n"),
    totalVerses: filtered.length,
    source: "local",
  };
}

async function fetchFromBolls(version, bookInfo, refParts) {
  const { chapter, verseStart, verseEnd } = refParts;
  const versionConfig = BIBLE_VERSIONS[version] || BIBLE_VERSIONS["KJV"];
  const bollsVersion = versionConfig.bollsId || version;
  const url = `https://bolls.life/get-chapter/${bollsVersion}/${bookInfo.id}/${chapter}/`;

  const res = await fetch(url, {
    headers: { "User-Agent": "EasyPresenterStudio/2.0 (https://github.com/EasyPresenter)" }
  });

  if (!res.ok) {
    return {
      error: `Chapter ${chapter} of ${bookInfo.name} was not found in ${version}.`,
      version,
    };
  }

  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    return {
      error: `No scripture verses found for ${bookInfo.name} ${chapter} in ${version}.`,
      version,
    };
  }

  // Extract and clean all verses of the chapter
  const allVerses = list.map((v) => {
    let raw = v.text || "";
    if (raw.includes("<br/>")) {
      const parts = raw.split("<br/>");
      raw = parts.slice(1).join(" ");
    }
    const clean = raw
      .replace(/<S>\d+<\/S>/g, "")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return {
      verse: v.verse,
      text: clean,
    };
  });

  // Persist full chapter to local cache for instant future lookups
  saveLocalChapter(version, bookInfo.id, chapter, allVerses);

  let filtered = allVerses;
  if (verseStart !== null && verseStart !== undefined) {
    filtered = allVerses.filter((v) => v.verse >= verseStart && (verseEnd === null || v.verse <= verseEnd));
  }

  if (filtered.length === 0) {
    return {
      error: `Verse ${verseStart}${verseEnd && verseEnd !== verseStart ? `-${verseEnd}` : ""} was not found in ${bookInfo.name} ${chapter}. (${bookInfo.name} ${chapter} contains ${list.length} verses in ${version}).`,
      version,
    };
  }

  const refString = `${bookInfo.name} ${chapter}:${verseStart ? (verseEnd && verseEnd !== verseStart ? `${verseStart}-${verseEnd}` : verseStart) : `1-${list.length}`}`;

  return {
    reference: refString,
    version,
    versionName: versionConfig.name,
    verses: filtered,
    plainContent: filtered.map((v) => `${v.verse} ${v.text}`).join("\n\n"),
    totalVerses: filtered.length,
    source: "online",
  };
}

// HTTP Static and SPA fallback server
const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  let pathname = parsedUrl.pathname;

  // Health check endpoint for Coolify / Docker
  if (pathname === "/health" || pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", uptime: process.uptime() }));
    return;
  }

  // REST API Endpoints
  if (pathname === "/api/state") {
    const sid = parsedUrl.searchParams.get("session") || "default";
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(getSession(sid)));
    return;
  }

  // Clear all sessions and reset to default
  if ((pathname === "/api/reset-all" || pathname === "/api/reset") && req.method === "POST") {
    resetAllSessionsToDefault();
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify({ status: "ok", message: "All sessions cleared and reset to default presets." }));
    return;
  }

  // CORS preflight for uploads & API endpoints
  if (
    req.method === "OPTIONS" &&
    (pathname.startsWith("/api/media/") ||
      pathname.startsWith("/api/presentations/") ||
      pathname.startsWith("/api/uploads/") ||
      pathname.startsWith("/api/voice/") ||
      pathname.startsWith("/api/schedule/") ||
      pathname.startsWith("/api/remote-schedule/"))
  ) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-File-Name, Authorization, X-Schedule-Token",
    });
    res.end();
    return;
  }

  // Export Schedule & Timer Rundown Slots for Remote EasyPresenter Sync
  if (pathname === "/api/schedule/export" && req.method === "GET") {
    if (!isExportRequestAuthorized(req)) {
      res.writeHead(401, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify({ error: "Unauthorized: invalid or missing schedule export token." }));
      return;
    }
    const sid = (parsedUrl.searchParams.get("session") || "default").trim().toLowerCase() || "default";
    const payload = buildScheduleExportPayload(getSession(sid), sid);
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify(payload));
    return;
  }

  // Remote Schedule Sync Configuration (GET / POST)
  if (pathname === "/api/remote-schedule/config") {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 64 * 1024) req.destroy();
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const updated = saveRemoteScheduleConfig(parsed);
          startRemoteScheduleScheduler(getRemoteScheduleDeps(), { runStartupCheck: false });
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ status: "ok", config: updated }));
        } catch (e) {
          res.writeHead(400, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ error: e?.message || "Invalid JSON" }));
        }
      });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ config: getRemoteSchedulePublicConfig() }));
    return;
  }

  // Trigger Remote Schedule Sync (skips if already loaded unless force: true)
  if (pathname === "/api/remote-schedule/sync" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 32 * 1024) req.destroy();
    });
    req.on("end", () => {
      let parsed = {};
      try {
        parsed = body ? JSON.parse(body) : {};
      } catch (_) {}
      syncRemoteSchedule({
        force: Boolean(parsed.force),
        sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : null,
        ...getRemoteScheduleDeps(),
      })
        .then((result) => {
          const code = result.status === "error" ? 502 : 200;
          res.writeHead(code, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(500, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ status: "error", message: err?.message || "Sync failed" }));
        });
    });
    return;
  }

  // Clear Loaded Schedule History (all or single entry by key)
  if (pathname === "/api/remote-schedule/history/clear" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 16 * 1024) req.destroy();
    });
    req.on("end", () => {
      let parsed = {};
      try {
        parsed = body ? JSON.parse(body) : {};
      } catch (_) {}
      const updated = clearRemoteScheduleHistory(parsed.key || null);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify({ status: "ok", config: updated }));
    });
    return;
  }

  // Serve uploaded media & presentation assets with HTTP Range support (for video streaming & PDF viewer)
  if (pathname.startsWith("/api/uploads/") || pathname.startsWith("/uploads/")) {
    const rawFile = decodeURIComponent(
      pathname.replace(/^\/api\/uploads\//, "").replace(/^\/uploads\//, "")
    );
    const safeFile = path.basename(rawFile);
    const targetPath = path.join(UPLOADS_DIR, safeFile);

    if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify({ error: "Uploaded asset not found" }));
      return;
    }

    const stat = fs.statSync(targetPath);
    const ext = path.extname(safeFile).toLowerCase();
    const contentType = MIME[ext] || "application/octet-stream";
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (start >= stat.size || end >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
        res.end();
        return;
      }
      const chunksize = end - start + 1;
      const fileStream = fs.createReadStream(targetPath, { start, end });
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunksize,
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
      });
      fileStream.pipe(res);
      return;
    }

    res.writeHead(200, {
      "Content-Length": stat.size,
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=86400",
    });
    fs.createReadStream(targetPath).pipe(res);
    return;
  }

  // Media Upload Endpoint (Images & Videos)
  if (pathname === "/api/media/upload" && req.method === "POST") {
    const rawName =
      parsedUrl.searchParams.get("filename") ||
      req.headers["x-file-name"] ||
      `media_${Date.now()}.png`;
    const ext = path.extname(String(rawName)).toLowerCase() || ".png";
    const baseTitle = path.basename(String(rawName), ext);
    const safeName = `${baseTitle.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 50)}_${Date.now()}${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeName);

    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(destPath, buffer);
        const isVideo = /\.(mp4|webm|mov|m4v|ogg|avi|mkv)$/i.test(ext);
        const url = `/api/uploads/${safeName}`;
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            status: "ok",
            url,
            fileName: safeName,
            title: baseTitle,
            mediaType: isVideo ? "video" : "image",
            size: buffer.length,
          })
        );
      } catch (err) {
        console.error("Media upload error:", err);
        res.writeHead(500, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ error: "Failed to save media file" }));
      }
    });
    return;
  }

  // Presentation Upload & Slide/Page Extraction Endpoint (PPTX, PPT, DOCX, DOC, PDF)
  if (pathname === "/api/presentations/upload" && req.method === "POST") {
    const rawName =
      parsedUrl.searchParams.get("filename") ||
      req.headers["x-file-name"] ||
      `presentation_${Date.now()}.pptx`;
    const ext = path.extname(String(rawName)).toLowerCase();
    const baseTitle = path.basename(String(rawName), ext);
    const safeName = `${baseTitle.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 50)}_${Date.now()}${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeName);

    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(destPath, buffer);
        const fileUrl = `/api/uploads/${safeName}`;

        let docType = "pptx";
        let slides = [];

        if (ext === ".pptx") {
          docType = "pptx";
          slides = parsePptxBuffer(buffer, UPLOADS_DIR, baseTitle);
        } else if (ext === ".docx") {
          docType = "docx";
          slides = parseDocxBuffer(buffer, UPLOADS_DIR, baseTitle);
        } else if (ext === ".pdf") {
          docType = "pdf";
          slides = parsePdfBuffer(buffer, fileUrl, baseTitle);
        } else if (ext === ".ppt" || ext === ".doc") {
          docType = ext === ".ppt" ? "pptx" : "docx";
          slides = parseLegacyOfficeBuffer(buffer, ext, baseTitle);
        } else {
          // Plain text fallback
          docType = "docx";
          const text = buffer.toString("utf8");
          const parts = text
            .split(/\n\s*\n/)
            .map((p) => p.trim())
            .filter(Boolean);
          slides = (parts.length > 0 ? parts : [baseTitle]).map((body, idx, arr) => ({
            kind: "presentation",
            docType: "docx",
            pageNumber: idx + 1,
            totalPages: arr.length,
            heading: `${baseTitle} — Page ${idx + 1}`,
            body,
          }));
        }

        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            status: "ok",
            url: fileUrl,
            fileName: safeName,
            title: baseTitle,
            docType,
            slides,
            totalPages: slides.length,
          })
        );
      } catch (err) {
        console.error("Presentation upload/parse error:", err);
        res.writeHead(500, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            error: err?.message || "Failed to parse presentation file",
          })
        );
      }
    });
    return;
  }

  // Online Lyrics Search Proxy Endpoint (Multi-Tier Google & Web Cascade)
  if (pathname === "/api/lyrics/search") {
    const query = parsedUrl.searchParams.get("q") || "";
    if (!query.trim()) {
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify({ results: [] }));
      return;
    }

    searchMultiTierLyrics(query.trim())
      .then((results) => {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ results }));
      })
      .catch((err) => {
        console.error("Lyrics search error:", err.message);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            results: [],
            error: "Failed to query lyrics providers",
          }),
        );
      });
    return;
  }

  // Online Lyrics Details Fetch Endpoint (Lazy-loading lyrics)
  if (pathname === "/api/lyrics/details") {
    const songId = parsedUrl.searchParams.get("id") || "";
    const sourceUrl = parsedUrl.searchParams.get("url") || "";

    getLyricsDetails(songId, sourceUrl)
      .then((details) => {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ result: details }));
      })
      .catch((err) => {
        console.error("Lyrics details error:", err.message);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ result: null, error: err.message }));
      });
    return;
  }

  // Lyrics Config Endpoint (Google API Key / Engine ID)
  if (pathname === "/api/lyrics/config") {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          saveLyricsConfig(parsed);
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ status: "ok", config: getLyricsConfig() }));
        } catch (e) {
          res.writeHead(400, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
          res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ config: getLyricsConfig() }));
    return;
  }

  // Voice AI Config Endpoint (Gemini / OpenAI / Browser switcher & API keys)
  if (pathname === "/api/voice/config") {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 64 * 1024) {
          req.destroy();
        }
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const updated = saveVoiceAiConfig(parsed);
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ status: "ok", config: updated }));
        } catch (e) {
          res.writeHead(400, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(JSON.stringify({ error: e?.message || "Invalid JSON" }));
        }
      });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(JSON.stringify({ config: getVoiceAiPublicConfig() }));
    return;
  }

  // Voice AI Scripture Extraction Endpoint (Gemini & OpenAI Audio / Hybrid Transcript)
  if (pathname === "/api/voice/analyze" && req.method === "POST") {
    let body = "";
    let tooLarge = false;
    const MAX_VOICE_BYTES = 6 * 1024 * 1024; // 6 MB safety cap for short audio chunks

    req.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > MAX_VOICE_BYTES) {
        tooLarge = true;
        res.writeHead(413, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify({ error: "Audio payload too large (max 6MB)." }));
        req.destroy();
      }
    });

    req.on("end", async () => {
      if (tooLarge) return;
      try {
        const parsed = JSON.parse(body || "{}");
        const result = await analyzeVoiceScripture(parsed);
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        });
        res.end(
          JSON.stringify({
            error: err?.message || "Voice AI analysis failed.",
            hasExplicitChapterAndVerse: false,
            reference: null,
          }),
        );
      }
    });
    return;
  }

  // Scripture Status & Available Local Datasets
  if (pathname === "/api/scripture/status") {
    const fullFiles = fs.existsSync(BIBLES_DIR)
      ? fs.readdirSync(BIBLES_DIR).filter((f) => f.endsWith(".json"))
      : [];
    const localFullVersions = fullFiles.map((f) => path.basename(f, ".json"));

    const cachedVersions = {};
    let totalCachedChapters = 0;

    if (fs.existsSync(BIBLE_CACHE_DIR)) {
      const verDirs = fs.readdirSync(BIBLE_CACHE_DIR);
      for (const vd of verDirs) {
        const fullDir = path.join(BIBLE_CACHE_DIR, vd);
        if (fs.statSync(fullDir).isDirectory()) {
          const chFiles = fs.readdirSync(fullDir).filter((f) => f.endsWith(".json"));
          cachedVersions[vd] = chFiles.length;
          totalCachedChapters += chFiles.length;
        }
      }
    }

    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(
      JSON.stringify({
        status: "ok",
        localFullVersions,
        cachedVersions,
        totalCachedChapters,
        totalConfiguredVersions: Object.keys(BIBLE_VERSIONS).length,
      })
    );
    return;
  }

  // Phrase / Sentence Bible Search & Reference Verse Preview Endpoint
  if (pathname === "/api/scripture/phrase-search") {
    const rawQuery = (parsedUrl.searchParams.get("q") || "").trim();
    const requestedVersion = (parsedUrl.searchParams.get("version") || "KJV").trim().toUpperCase();
    const limitParam = parseInt(parsedUrl.searchParams.get("limit") || "8", 10);
    const limit = Math.min(20, Math.max(1, Number.isNaN(limitParam) ? 8 : limitParam));

    const sendJson = (obj) => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify(obj));
    };

    if (!rawQuery || rawQuery.length < 2) {
      sendJson({ mode: "empty", version: requestedVersion, results: [] });
      return;
    }

    const versionKeys = Object.keys(BIBLE_VERSIONS);
    const versionRegex = new RegExp(`[\\s,\\(-]+(${versionKeys.join("|")})[\\)\\s]*$`, "i");
    let version = BIBLE_VERSIONS[requestedVersion] ? requestedVersion : "KJV";
    let cleanQuery = rawQuery;
    const vMatch = cleanQuery.match(versionRegex);
    if (vMatch) {
      if (!parsedUrl.searchParams.has("version")) {
        version = vMatch[1].toUpperCase();
      }
      cleanQuery = cleanQuery.replace(versionRegex, "").trim();
    }

    const normalizedRef = cleanQuery
      .replace(/([a-zA-Z]+)(\d+)(?=[:\s])/g, "$1 $2")
      .replace(/[-–—:\s]+$/, "")
      .trim();

    // 1. Check if this is a Bible verse/chapter reference -> return exact scripture preview text
    const refPreviews = getReferencePreviewVerses(normalizedRef, version);
    if (refPreviews && refPreviews.length > 0) {
      sendJson({
        mode: "reference",
        version,
        results: refPreviews,
      });
      return;
    }

    // 2. Otherwise search local Bible by sentence/phrase
    const phraseResults = searchBibleByPhrase(cleanQuery, version, limit);
    sendJson({
      mode: "phrase",
      version: phraseResults[0]?.version || version,
      results: phraseResults,
    });
    return;
  }

  // Local-First Scripture Search Resolver (Tier 1: Local / Cache -> Tier 2: Online Fallback)
  if (pathname === "/api/scripture/search") {
    const rawQuery = (parsedUrl.searchParams.get("q") || "").trim();
    const dropdownVersion = (parsedUrl.searchParams.get("version") || "KJV").trim().toUpperCase();

    if (!rawQuery) {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify({ results: null, error: "Please enter a scripture reference." }));
      return;
    }

    // Step 1: Detect trailing Bible version in query (e.g. "john 3:16 KJV", "romans 8:28 NIV")
    const versionKeys = Object.keys(BIBLE_VERSIONS);
    const versionRegex = new RegExp(`[\\s,\\(-]+(${versionKeys.join("|")})[\\)\\s]*$`, "i");

    let version = dropdownVersion;
    let cleanRef = rawQuery;

    const vMatch = cleanRef.match(versionRegex);
    if (vMatch) {
      // If version parameter was not explicitly provided in the URL query, use the version detected from the search text
      if (!parsedUrl.searchParams.has("version")) {
        version = vMatch[1].toUpperCase();
      }
      cleanRef = cleanRef.replace(versionRegex, "").trim();
    }

    if (!BIBLE_VERSIONS[version]) {
      version = "KJV";
    }

    // Normalize stuck chapter numbers (e.g. "john2:30" -> "john 2:30", "1cor13:4" -> "1cor 13:4")
    cleanRef = cleanRef.replace(/([a-zA-Z]+)(\d+)(?=[:\s])/g, "$1 $2").trim();
    // Strip trailing dashes or colons if user pressed Enter on an incomplete range (e.g. "John 3:16-", "John 3:")
    cleanRef = cleanRef.replace(/[-–—:\s]+$/, "").trim();

    const refParts = parseRefParts(cleanRef);

    const sendJson = (status, obj) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify(obj));
    };

    if (!refParts || !refParts.chapter) {
      // Fallback: if user typed a Bible phrase/sentence and pressed Enter, resolve the closest matching verse
      if (cleanRef.length >= 3) {
        const phraseMatches = searchBibleByPhrase(cleanRef, version, 1);
        if (phraseMatches.length > 0) {
          const best = phraseMatches[0];
          const bestBook = findBibleBook(best.bookName);
          if (bestBook) {
            const chapterVerses = getLocalChapter(version, bestBook.id, best.chapter);
            if (chapterVerses && chapterVerses.length > 0) {
              const localResult = formatLocalScriptureResult(
                version,
                bestBook,
                { bookStr: bestBook.name, chapter: best.chapter, verseStart: null, verseEnd: null },
                chapterVerses
              );
              sendJson(200, {
                ...localResult,
                matchedFromPhrase: true,
                matchedReference: best.reference,
                matchedVerse: best.verse,
              });
              return;
            }
          }
        }
      }
      sendJson(200, {
        error: `Please include a chapter number (e.g. "${cleanRef} 1" or "${cleanRef} 3:16") or type a Bible phrase.`,
        reference: cleanRef,
        version,
      });
      return;
    }

    const bookInfo = findBibleBook(refParts.bookStr);
    const versionConfig = BIBLE_VERSIONS[version] || BIBLE_VERSIONS["KJV"];

    if (!bookInfo) {
      // Fallback: try phrase search if the book name couldn't be parsed
      if (cleanRef.length >= 3) {
        const phraseMatches = searchBibleByPhrase(cleanRef, version, 1);
        if (phraseMatches.length > 0) {
          const best = phraseMatches[0];
          const bestBook = findBibleBook(best.bookName);
          if (bestBook) {
            const chapterVerses = getLocalChapter(version, bestBook.id, best.chapter);
            if (chapterVerses && chapterVerses.length > 0) {
              const localResult = formatLocalScriptureResult(
                version,
                bestBook,
                { bookStr: bestBook.name, chapter: best.chapter, verseStart: null, verseEnd: null },
                chapterVerses
              );
              sendJson(200, {
                ...localResult,
                matchedFromPhrase: true,
                matchedReference: best.reference,
                matchedVerse: best.verse,
              });
              return;
            }
          }
        }
      }
      sendJson(200, {
        error: `Could not parse scripture book in "${cleanRef}". Examples: "John 3:16", "Romans 8:28-39", or a phrase like "For God so loved".`,
        reference: cleanRef,
        version,
      });
      return;
    }

    // -------------------------------------------------------------
    // TIER 1: Check Local Storage & Local Cache First
    // -------------------------------------------------------------
    const localVerses = getLocalChapter(version, bookInfo.id, refParts.chapter);
    if (localVerses && Array.isArray(localVerses) && localVerses.length > 0) {
      const localResult = formatLocalScriptureResult(version, bookInfo, refParts, localVerses);
      sendJson(200, localResult);
      return;
    }

    // -------------------------------------------------------------
    // TIER 2: Online Fallback Provider (bible-api.com or bolls.life)
    // -------------------------------------------------------------
    // A. If version is configured with bible-api.com (KJV, WEB, ASV, BBE, DARBY, DRA, YLT)
    if (versionConfig.provider === "bible-api") {
      const targetUrl = `https://bible-api.com/${encodeURIComponent(cleanRef)}?translation=${versionConfig.id}`;
      fetch(targetUrl, {
        headers: { "User-Agent": "EasyPresenterStudio/2.0 (https://github.com/EasyPresenter)" },
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.error || !data.verses || data.verses.length === 0) {
            // Attempt fallback to bolls if bible-api fails
            return fetchFromBolls(version, bookInfo, refParts).then((bollsResult) => {
              sendJson(200, bollsResult);
            });
          }

          const verses = data.verses.map((v) => ({
            verse: v.verse,
            text: (v.text || "").replace(/\s+/g, " ").trim(),
          }));

          // If entire chapter was fetched, cache it
          if (refParts.verseStart === null || verses.length > 15) {
            saveLocalChapter(version, bookInfo.id, refParts.chapter, verses);
          }

          const canonicalRef = data.reference || cleanRef;
          sendJson(200, {
            reference: canonicalRef,
            version: version,
            versionName: data.translation_name || versionConfig.name,
            verses,
            plainContent: verses.map((v) => `${v.verse} ${v.text}`).join("\n\n"),
            totalVerses: verses.length,
            source: "online",
          });
        })
        .catch(async (err) => {
          console.error("bible-api fetch error:", err.message);
          try {
            const bollsResult = await fetchFromBolls(version, bookInfo, refParts);
            if (!bollsResult.error) {
              sendJson(200, bollsResult);
              return;
            }
          } catch (e) {}

          sendJson(200, {
            error: `Scripture lookup failed for "${cleanRef}" (${version}): ${err.message}. Please verify the reference or download Bible versions for offline use.`,
            reference: cleanRef,
            version,
            source: "offline-fail",
          });
        });
      return;
    }

    // B. Modern translations via bolls.life (NIV, ESV, NKJV, NASB, NLT, AMP, RSV, MSG, etc.)
    fetchFromBolls(version, bookInfo, refParts)
      .then((result) => sendJson(200, result))
      .catch((err) => {
        console.error("bolls.life fetch error:", err.message);
        sendJson(200, {
          error: `Could not retrieve ${cleanRef} in ${version}: ${err.message}. Please check connection or verify the reference.`,
          reference: cleanRef,
          version,
          source: "offline-fail",
        });
      });
    return;
  }

  // Determine root directory to serve from (Vite dist or fallback public)
  const hasDist = fs.existsSync(DIST_DIR);
  const serveDir = hasDist ? DIST_DIR : PUBLIC_DIR;

  // Aliases for backward compatibility
  if (pathname === "/control.html" || pathname === "/control") {
    pathname = "/index.html";
  } else if (pathname === "/display.html" || pathname === "/display") {
    pathname = "/index.html";
  } else if (pathname === "/stage.html" || pathname === "/stage") {
    pathname = "/index.html";
  } else if (pathname === "/timer.html" || pathname === "/timer" || pathname === "/countdown.html" || pathname === "/countdown") {
    pathname = "/index.html";
  } else if (pathname === "/modern.html" || pathname === "/modern") {
    pathname = "/index.html";
  } else if (pathname === "/v2.html" || pathname === "/v2") {
    pathname = "/index.html";
  } else if (pathname === "/classic.html" || pathname === "/classic") {
    pathname = "/index.html";
  } else if (pathname === "/") {
    pathname = "/index.html";
  }

  let filePath = path.join(serveDir, pathname);

  // Check if file exists, or fallback to index.html for SPA client-side routing
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(serveDir, "index.html");
  }

  if (!fs.existsSync(filePath)) {
    // If neither dist nor index exists, check public
    const fallbackPath = path.join(
      PUBLIC_DIR,
      pathname === "/index.html" ? "control.html" : pathname,
    );
    if (fs.existsSync(fallbackPath)) {
      filePath = fallbackPath;
    } else {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found. Please run npm run build to create frontend bundle.");
      return;
    }
  }

  const ext = path.extname(filePath);
  const contentType = MIME[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("Error loading asset");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
});

// WebSocket Server
const wss = new WebSocketServer({ server, path: "/ws" });

function prepareSessionStateForBroadcast(sessionState) {
  if (sessionState.timerState && sessionState.timerState.status === "running" && sessionState.timerState.targetEndTime) {
    const now = Date.now();
    sessionState.timerState.remainingSec = Math.floor((sessionState.timerState.targetEndTime - now) / 1000);
  }
  return sessionState;
}

function broadcast(sessionId = "default") {
  const targetSessionId = (sessionId || "default").trim().toLowerCase();
  const sessionState = prepareSessionStateForBroadcast(getSession(targetSessionId));
  const payload = JSON.stringify({ type: "state", state: sessionState, sessionId: targetSessionId });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN && (client.sessionId || "default") === targetSessionId) {
      client.send(payload);
    }
  });
}

function broadcastNotification(sessionId = "default", message = "", variant = "info") {
  if (!message) return;
  const targetSessionId = (sessionId || "default").trim().toLowerCase();
  const payload = JSON.stringify({ type: "notification", message, variant });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN && (client.sessionId || "default") === targetSessionId) {
      client.send(payload);
    }
  });
}

function getRemoteScheduleDeps() {
  return {
    getSession,
    saveStoreToDisk,
    broadcast,
    broadcastNotification,
  };
}

wss.on("connection", (ws, req) => {
  let initialSessionId = "default";
  try {
    const urlObj = new URL(req.url, "http://localhost");
    const querySession = urlObj.searchParams.get("session") || urlObj.searchParams.get("sessionId");
    if (querySession) {
      initialSessionId = querySession.trim().toLowerCase();
    }
  } catch {}

  ws.sessionId = initialSessionId;
  const sessionState = prepareSessionStateForBroadcast(getSession(ws.sessionId));
  ws.send(JSON.stringify({ type: "state", state: sessionState, sessionId: ws.sessionId }));

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const currentSessionId = (ws.sessionId || "default").trim().toLowerCase();

    switch (msg.type) {
      case "joinSession":
        if (msg.sessionId) {
          ws.sessionId = msg.sessionId.trim().toLowerCase();
          const s = getSession(ws.sessionId);
          ws.send(JSON.stringify({ type: "state", state: s, sessionId: ws.sessionId }));
        }
        return;
      case "listSessions":
        const list = Array.from(sessions.keys()).map((id) => ({
          id,
          name: id,
          updatedAt: getSession(id).updatedAt || Date.now(),
        }));
        ws.send(JSON.stringify({ type: "sessionsList", sessions: list }));
        return;
      case "saveSession":
        saveStoreToDisk();
        ws.send(JSON.stringify({ type: "notification", message: `Session ${currentSessionId} saved successfully`, variant: "success" }));
        return;
      case "deleteSession":
        if (msg.sessionId && msg.sessionId !== "default") {
          sessions.delete(msg.sessionId.trim().toLowerCase());
          saveStoreToDisk();
          ws.send(JSON.stringify({ type: "notification", message: `Session ${msg.sessionId} deleted`, variant: "info" }));
        }
        return;
      case "setLines":
        setLines(currentSessionId, msg.title, msg.subtitle, msg.lines, msg.category);
        break;
      case "jump":
        jumpTo(currentSessionId, msg.index);
        break;
      case "play":
        setPlaying(currentSessionId, true);
        break;
      case "pause":
        setPlaying(currentSessionId, false);
        break;
      case "restart":
        restart(currentSessionId);
        break;
      case "setWpm":
        setWpm(currentSessionId, msg.wpm);
        break;
      case "setTheme":
        setTheme(currentSessionId, msg.theme);
        break;
      case "setLiveState":
        setLiveState(currentSessionId, msg.liveState);
        break;
      case "setQuickAlert":
        setQuickAlert(currentSessionId, msg.text);
        break;
      case "startTimer":
        startTimer(currentSessionId, msg.durationSec, msg.title);
        break;
      case "pauseTimer":
        pauseTimer(currentSessionId);
        break;
      case "resetTimer":
        resetTimer(currentSessionId);
        break;
      case "adjustTimer":
        adjustTimer(currentSessionId, msg.deltaSec);
        break;
      case "setTimerConfig":
        setTimerConfig(currentSessionId, msg.config);
        break;
      case "setTimerPrompt":
        setTimerPrompt(currentSessionId, msg.message, msg.visible);
        break;
      case "addTimerSlot":
        addTimerSlot(currentSessionId, msg.slot);
        break;
      case "updateTimerSlot":
        updateTimerSlot(currentSessionId, msg.id, msg.slot);
        break;
      case "deleteTimerSlot":
        deleteTimerSlot(currentSessionId, msg.id);
        break;
      case "reorderTimerSlots":
        reorderTimerSlots(currentSessionId, msg.slots);
        break;
      case "jumpToTimerSlot":
        jumpToTimerSlot(currentSessionId, msg.index, msg.autoStart);
        break;
      case "nextTimerSlot":
        nextTimerSlot(currentSessionId, msg.autoStart);
        break;
      case "prevTimerSlot":
        prevTimerSlot(currentSessionId, msg.autoStart);
        break;
      case "setTimerSlots":
        setTimerSlots(currentSessionId, msg.slots, msg.activeIndex);
        break;
      case "loadScheduleItem":
        loadScheduleItem(currentSessionId, msg.index);
        break;
      case "updateSchedule":
        {
          const s = getSession(currentSessionId);
          const activeId =
            s.activeScheduleIndex >= 0 && s.activeScheduleIndex < s.schedule.length
              ? s.schedule[s.activeScheduleIndex]?.id
              : null;
          s.schedule = msg.items;
          if (activeId) {
            const newIdx = s.schedule.findIndex((item) => item.id === activeId);
            s.activeScheduleIndex = newIdx;
          } else if (s.activeScheduleIndex >= s.schedule.length) {
            s.activeScheduleIndex = s.schedule.length > 0 ? 0 : -1;
          }
          saveStoreToDisk();
        }
        break;
      case "saveSchedule":
        saveSchedule(currentSessionId, msg.schedule);
        break;
      case "loadSchedule":
        loadSchedule(currentSessionId, msg.scheduleId);
        break;
      case "deleteSchedule":
        deleteSchedule(currentSessionId, msg.scheduleId);
        break;
      case "saveLibraryItem":
        saveLibraryItem(currentSessionId, msg.item);
        break;
      case "deleteLibraryItem":
        deleteLibraryItem(currentSessionId, msg.id);
        break;
      case "resetToDefault":
        {
          const s = getSession(currentSessionId);
          s.theme = { ...DEFAULT_THEME };
          s.library = DEFAULT_LIBRARY_ITEMS;
          s.savedSchedules = DEFAULT_SCHEDULES;
          s.schedule = DEFAULT_SCHEDULES[0].items;
          s.currentScheduleId = DEFAULT_SCHEDULES[0].id;
          s.activeScheduleIndex = 0;
          s.timerState = { ...DEFAULT_TIMER_STATE };
          loadScheduleItem(currentSessionId, 0);
          saveStoreToDisk();
        }
        break;
      case "resetAllToDefault":
        resetAllSessionsToDefault();
        return;
      default:
        return;
    }
    broadcast(currentSessionId);
  });
});

function resetAllSessionsToDefault() {
  for (const s of sessions.values()) {
    clearAdvanceTimer(s);
  }
  sessions.clear();
  const defaultSession = createInitialSessionState(null);
  sessions.set("default", defaultSession);
  saveStoreToDisk();

  const payload = JSON.stringify({ type: "state", state: defaultSession, sessionId: "default" });
  const notifPayload = JSON.stringify({
    type: "notification",
    message: "All sessions have been cleared and reset to factory defaults.",
    variant: "success",
  });

  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.sessionId = "default";
      client.send(payload);
      client.send(notifPayload);
    }
  });
}

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n❌ Error: Port ${PORT} is already in use by another process.`);
    console.error(`   To free port ${PORT}, run: kill -9 $(lsof -t -i :${PORT})\n`);
  } else {
    console.error("Server error:", err);
  }
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) ips.push(net.address);
    }
  }
  console.log("----------------------------------------------------");
  console.log("  ✨ EasyPresenter Studio Server is running!");
  console.log("----------------------------------------------------");
  console.log(`  🖥️  Local Control:    http://localhost:${PORT}/`);
  console.log(`  📺 Local Display:    http://localhost:${PORT}/display`);
  console.log(
    `  🎬 Local vMix Ovly:  http://localhost:${PORT}/display?overlay=1`,
  );
  console.log(`  🎙️  Stage Monitor:   http://localhost:${PORT}/stage`);
  console.log(`  ⏱️  Timer Display:   http://localhost:${PORT}/timer`);
  console.log(
    `  ⏱️  vMix Timer Ovly: http://localhost:${PORT}/timer?overlay=1`,
  );
  console.log("");
  if (ips.length > 0) {
    console.log("  🌐 Network LAN URLs (for vMix or remote iPads/PCs):");
    ips.forEach((ip) => {
      console.log(`     • Studio Control: http://${ip}:${PORT}/`);
      console.log(
        `     • vMix Overlay:   http://${ip}:${PORT}/display?overlay=1`,
      );
      console.log(`     • Projector Screen: http://${ip}:${PORT}/display`);
      console.log(`     • Timer Display:  http://${ip}:${PORT}/timer`);
      console.log(
        `     • Timer Overlay:  http://${ip}:${PORT}/timer?overlay=1`,
      );
    });
  }
  console.log("----------------------------------------------------");
  startRemoteScheduleScheduler(getRemoteScheduleDeps(), { runStartupCheck: true });
});

// Graceful shutdown handling for Docker / Coolify restarts
function flushStoreSync() {
  clearTimeout(saveDebounceTimer);
  try {
    const sessionsObj = {};
    for (const [id, s] of sessions.entries()) {
      sessionsObj[id] = {
        title: s.title,
        subtitle: s.subtitle,
        category: s.category,
        lines: s.lines,
        wpm: s.wpm,
        theme: s.theme,
        timerState: {
          ...s.timerState,
          remainingSec:
            s.timerState.status === "running" && s.timerState.targetEndTime
              ? Math.floor((s.timerState.targetEndTime - Date.now()) / 1000)
              : s.timerState.remainingSec,
        },
        currentScheduleId: s.currentScheduleId,
        schedule: s.schedule,
        savedSchedules: s.savedSchedules,
        library: s.library,
        updatedAt: Date.now(),
      };
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify({ sessions: sessionsObj }, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to flush store to disk on shutdown:", err);
  }
}

const gracefulShutdown = (signal) => {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  stopRemoteScheduleScheduler();
  flushStoreSync();
  wss.close(() => {
    server.close(() => {
      console.log("Server and WebSocket connections closed.");
      process.exit(0);
    });
  });
  // Force exit after 5 seconds if connections linger
  setTimeout(() => process.exit(0), 5000).unref();
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
