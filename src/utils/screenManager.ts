/**
 * Multi-Monitor Screen & Window Manager
 * Uses the W3C Window Management API (window.getScreenDetails) when available
 * (Chrome / Edge / Brave on localhost or HTTPS) with graceful fallbacks.
 *
 * Goals:
 * - Automatically open /display on a secondary monitor when connected.
 * - Keep the Main Studio on the primary monitor (programmatically via moveTo
 *   when allowed by the browser, plus live detection state for UI guidance).
 * - Avoid popup blockers by opening windows synchronously inside user gestures.
 */

export interface ScreenDetailedLike extends Screen {
  readonly availLeft: number;
  readonly availTop: number;
  readonly left: number;
  readonly top: number;
  readonly isPrimary: boolean;
  readonly isInternal: boolean;
  readonly devicePixelRatio: number;
  readonly label: string;
}

export interface ScreenDetailsLike extends EventTarget {
  readonly screens: ReadonlyArray<ScreenDetailedLike>;
  readonly currentScreen: ScreenDetailedLike;
  onscreenschange: ((this: ScreenDetailsLike, ev: Event) => unknown) | null;
  oncurrentscreenchange: ((this: ScreenDetailsLike, ev: Event) => unknown) | null;
}

export interface MonitorStatus {
  supported: boolean;
  permissionState: "granted" | "prompt" | "denied" | "unsupported";
  isExtended: boolean;
  monitorCount: number;
  isStudioOnPrimary: boolean;
  primaryScreen: ScreenDetailedLike | null;
  currentScreen: ScreenDetailedLike | null;
  secondaryScreens: ScreenDetailedLike[];
  activeSecondaryScreen: ScreenDetailedLike | null;
}

const PREFERRED_SECONDARY_STORAGE_KEY = "easypresenter_preferred_secondary_screen";

let cachedScreenDetails: ScreenDetailsLike | null = null;
const openedWindows = new Map<string, Window>();

function getWindowWithScreenDetails(): Window & {
  getScreenDetails?: () => Promise<ScreenDetailsLike>;
} {
  return window as Window & {
    getScreenDetails?: () => Promise<ScreenDetailsLike>;
  };
}

export function isWindowManagementSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof getWindowWithScreenDetails().getScreenDetails === "function"
  );
}

export function isScreenExtended(): boolean {
  if (typeof window === "undefined") return false;
  const scr = window.screen as Screen & { isExtended?: boolean };
  return Boolean(scr?.isExtended);
}

export function getPreferredSecondaryScreenLabel(): string | null {
  try {
    return localStorage.getItem(PREFERRED_SECONDARY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setPreferredSecondaryScreenLabel(label: string | null): void {
  try {
    if (label) {
      localStorage.setItem(PREFERRED_SECONDARY_STORAGE_KEY, label);
    } else {
      localStorage.removeItem(PREFERRED_SECONDARY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function queryWindowManagementPermission(): Promise<
  "granted" | "prompt" | "denied" | "unsupported"
> {
  if (!isWindowManagementSupported()) return "unsupported";
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: "window-management" as PermissionName,
      });
      if (
        status.state === "granted" ||
        status.state === "prompt" ||
        status.state === "denied"
      ) {
        return status.state;
      }
    }
  } catch {
    // Some browsers support getScreenDetails() without permissions.query('window-management')
  }
  return cachedScreenDetails ? "granted" : "prompt";
}

/**
 * Retrieve cached ScreenDetails.
 * - If requestIfNeeded is false, only calls getScreenDetails() when permission is already granted.
 * - If requestIfNeeded is true, prompts the user (must be called from a user gesture).
 */
export async function getScreenDetailsSafe(
  requestIfNeeded = false,
): Promise<ScreenDetailsLike | null> {
  if (!isWindowManagementSupported()) return null;
  if (cachedScreenDetails) return cachedScreenDetails;

  if (!requestIfNeeded) {
    const perm = await queryWindowManagementPermission();
    if (perm !== "granted") return null;
  }

  try {
    const win = getWindowWithScreenDetails();
    if (!win.getScreenDetails) return null;
    cachedScreenDetails = await win.getScreenDetails();
    return cachedScreenDetails;
  } catch {
    return null;
  }
}

export function getPrimaryScreen(
  details: ScreenDetailsLike | null,
): ScreenDetailedLike | null {
  if (!details || !details.screens.length) return null;
  return details.screens.find((s) => s.isPrimary) || details.currentScreen || details.screens[0];
}

export function getSecondaryScreens(
  details: ScreenDetailsLike | null,
): ScreenDetailedLike[] {
  if (!details || details.screens.length < 2) return [];
  const nonPrimary = details.screens.filter((s) => !s.isPrimary);
  if (nonPrimary.length > 0) return nonPrimary;
  // Fallback if OS didn't flag isPrimary: return screens other than currentScreen
  return details.screens.filter((s) => s !== details.currentScreen);
}

export function getSecondaryScreen(
  details: ScreenDetailsLike | null,
  preferredLabel?: string | null,
): ScreenDetailedLike | null {
  const secondaries = getSecondaryScreens(details);
  if (secondaries.length === 0) return null;

  const targetLabel = preferredLabel ?? getPreferredSecondaryScreenLabel();
  if (targetLabel) {
    const match = secondaries.find((s) => s.label === targetLabel);
    if (match) return match;
  }

  return secondaries[0];
}

export async function getMonitorStatus(
  requestPermission = false,
): Promise<MonitorStatus> {
  const supported = isWindowManagementSupported();
  const extended = isScreenExtended();
  const permissionState = await queryWindowManagementPermission();
  const details = await getScreenDetailsSafe(requestPermission);

  if (!details) {
    return {
      supported,
      permissionState,
      isExtended: extended,
      monitorCount: extended ? 2 : 1,
      isStudioOnPrimary: true,
      primaryScreen: null,
      currentScreen: null,
      secondaryScreens: [],
      activeSecondaryScreen: null,
    };
  }

  const primaryScreen = getPrimaryScreen(details);
  const secondaryScreens = getSecondaryScreens(details);
  const activeSecondaryScreen = getSecondaryScreen(details);
  const isStudioOnPrimary = details.currentScreen
    ? details.currentScreen.isPrimary || details.currentScreen === primaryScreen
    : true;

  return {
    supported,
    permissionState: "granted",
    isExtended: details.screens.length > 1 || extended,
    monitorCount: details.screens.length,
    isStudioOnPrimary,
    primaryScreen,
    currentScreen: details.currentScreen,
    secondaryScreens,
    activeSecondaryScreen,
  };
}

/**
 * Subscribe to monitor hot-plug (screenschange) and window monitor movement
 * (currentscreenchange) when ScreenDetails is available.
 */
export function subscribeToMonitorChanges(
  onChange: () => void,
): () => void {
  if (!cachedScreenDetails) return () => {};
  const details = cachedScreenDetails;
  details.addEventListener("screenschange", onChange);
  details.addEventListener("currentscreenchange", onChange);
  return () => {
    details.removeEventListener("screenschange", onChange);
    details.removeEventListener("currentscreenchange", onChange);
  };
}

/**
 * Attempt to keep the Main Studio window on the Primary Monitor.
 * Note: Browsers allow window.moveTo/resizeTo on standalone/PWA/popup windows,
 * while regular multi-tab browser windows may ignore it. Returns whether the
 * Studio is currently on the primary monitor.
 */
export async function ensureStudioOnPrimaryMonitor(
  requestPermission = false,
): Promise<{ isOnPrimary: boolean; attemptedMove: boolean }> {
  const details = await getScreenDetailsSafe(requestPermission);
  if (!details) {
    return { isOnPrimary: true, attemptedMove: false };
  }

  const primary = getPrimaryScreen(details);
  if (!primary) {
    return { isOnPrimary: true, attemptedMove: false };
  }

  const isOnPrimary =
    details.currentScreen?.isPrimary || details.currentScreen === primary;

  if (isOnPrimary) {
    return { isOnPrimary: true, attemptedMove: false };
  }

  try {
    window.moveTo(primary.availLeft, primary.availTop);
    window.resizeTo(primary.availWidth, primary.availHeight);
    return { isOnPrimary: false, attemptedMove: true };
  } catch {
    return { isOnPrimary: false, attemptedMove: false };
  }
}

function buildPopupFeatures(
  left: number,
  top: number,
  width: number,
  height: number,
): string {
  return [
    `left=${Math.round(left)}`,
    `top=${Math.round(top)}`,
    `width=${Math.round(width)}`,
    `height=${Math.round(height)}`,
    "popup=yes",
    "menubar=no",
    "toolbar=no",
    "location=no",
    "status=no",
    "directories=no",
    "resizable=yes",
    "scrollbars=no",
  ].join(",");
}

function snapWindowToScreen(
  win: Window,
  target: ScreenDetailedLike,
): void {
  try {
    win.moveTo(target.availLeft, target.availTop);
    win.resizeTo(target.availWidth, target.availHeight);
    win.focus();
  } catch {
    // ignore cross-origin or browser-restricted moveTo
  }
}

export interface OpenDisplayResult {
  win: Window | null;
  placedOnSecondary: boolean;
  targetLabel: string | null;
  reason:
    | "secondary"
    | "single-monitor"
    | "insecure-context"
    | "unsupported-browser"
    | "permission-denied"
    | "popup-blocked";
  message: string;
}

/**
 * Open (or re-focus & reposition) the Display window on the secondary monitor
 * if one is available; otherwise open cleanly on the current screen.
 *
 * IMPORTANT: When Window Management permission has not been cached yet, we MUST
 * call getScreenDetails() BEFORE window.open(), because window.open() consumes
 * transient user activation and shifts focus away from the Studio window, which
 * causes Chrome to silently reject getScreenDetails() with NotAllowedError.
 */
export async function openDisplayOnSecondaryMonitor(
  url: string,
  windowName: string = "easypresenter_display",
  options?: { preferredScreenLabel?: string | null },
): Promise<OpenDisplayResult> {
  // 1. Obtain ScreenDetails BEFORE calling window.open() so Chrome shows the
  //    Window Management prompt while Studio still has focus & user activation.
  let details = cachedScreenDetails;
  let permissionDenied = false;

  if (!details && isWindowManagementSupported()) {
    details = await getScreenDetailsSafe(true);
    if (!details) {
      const perm = await queryWindowManagementPermission();
      if (perm === "denied") {
        permissionDenied = true;
      }
    }
  }

  const target = getSecondaryScreen(details, options?.preferredScreenLabel);
  const targetLabel = target ? target.label || "Secondary Monitor" : null;

  // 2. If Display window is already open, re-focus and snap to secondary monitor
  const existing = openedWindows.get(windowName);
  if (existing && !existing.closed) {
    if (target) {
      snapWindowToScreen(existing, target);
      return {
        win: existing,
        placedOnSecondary: true,
        targetLabel,
        reason: "secondary",
        message: `Moved Display to ${targetLabel}`,
      };
    }
    try {
      existing.focus();
    } catch {
      // ignore
    }
    return {
      win: existing,
      placedOnSecondary: false,
      targetLabel: null,
      reason: details ? "single-monitor" : permissionDenied ? "permission-denied" : !window.isSecureContext ? "insecure-context" : "unsupported-browser",
      message: details
        ? "Only 1 monitor detected — focused Display on current screen"
        : permissionDenied
        ? "Window Management permission denied — allow it in site settings"
        : !window.isSecureContext
        ? "Auto 2nd-screen requires localhost or HTTPS"
        : "Auto 2nd-screen requires Chrome or Edge",
    };
  }

  // 3. Compute target window bounds
  let initLeft: number;
  let initTop: number;
  let initWidth: number;
  let initHeight: number;

  if (target) {
    initLeft = target.availLeft;
    initTop = target.availTop;
    initWidth = target.availWidth;
    initHeight = target.availHeight;
  } else {
    initWidth = Math.min(1280, window.screen.availWidth || 1280);
    initHeight = Math.min(720, window.screen.availHeight || 720);
    initLeft = Math.max(0, ((window.screen.availWidth || 1280) - initWidth) / 2);
    initTop = Math.max(0, ((window.screen.availHeight || 720) - initHeight) / 2);
  }

  const features = buildPopupFeatures(initLeft, initTop, initWidth, initHeight);
  const popupWin = window.open(url, windowName, features);

  if (!popupWin) {
    return {
      win: null,
      placedOnSecondary: false,
      targetLabel,
      reason: "popup-blocked",
      message: targetLabel
        ? `2nd screen (${targetLabel}) ready — click Display again to open`
        : "Popup blocked — please allow popups and click Display again",
    };
  }

  openedWindows.set(windowName, popupWin);

  if (target) {
    // Reinforce placement after open (some OS window managers clamp initial coords)
    snapWindowToScreen(popupWin, target);
    setTimeout(() => {
      if (!popupWin.closed) {
        snapWindowToScreen(popupWin, target);
      }
    }, 150);

    // Ensure Studio remains on Primary if possible
    void ensureStudioOnPrimaryMonitor(false);

    return {
      win: popupWin,
      placedOnSecondary: true,
      targetLabel,
      reason: "secondary",
      message: `Display opened on ${targetLabel}`,
    };
  }

  try {
    popupWin.focus();
  } catch {
    // ignore
  }

  if (!window.isSecureContext) {
    return {
      win: popupWin,
      placedOnSecondary: false,
      targetLabel: null,
      reason: "insecure-context",
      message: "Auto 2nd-screen requires localhost or HTTPS in Chrome/Edge",
    };
  }

  if (!isWindowManagementSupported()) {
    return {
      win: popupWin,
      placedOnSecondary: false,
      targetLabel: null,
      reason: "unsupported-browser",
      message: "Auto 2nd-screen requires Chrome or Edge",
    };
  }

  if (permissionDenied) {
    return {
      win: popupWin,
      placedOnSecondary: false,
      targetLabel: null,
      reason: "permission-denied",
      message: "Window Management blocked — allow it in browser site settings",
    };
  }

  return {
    win: popupWin,
    placedOnSecondary: false,
    targetLabel: null,
    reason: "single-monitor",
    message: "Only 1 monitor detected — opened Display on current screen",
  };
}

/**
 * Request fullscreen on the secondary monitor when available (using the W3C
 * Fullscreen API `screen` option), falling back to standard requestFullscreen().
 */
export async function requestFullscreenOnPreferredScreen(
  element: Element = document.documentElement,
): Promise<boolean> {
  if (!element || typeof element.requestFullscreen !== "function") {
    return false;
  }

  try {
    const details = await getScreenDetailsSafe(false);
    const secondary = getSecondaryScreen(details);
    if (secondary) {
      await (
        element.requestFullscreen as (
          options?: FullscreenOptions & { screen?: ScreenDetailedLike },
        ) => Promise<void>
      )({ screen: secondary });
      return true;
    }
  } catch {
    // Fall through to standard fullscreen request
  }

  try {
    await element.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}
