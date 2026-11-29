export interface DisplayTextFitOptions {
  text: string;
  mode: 'scripture' | 'lyrics';
  configuredFontSize: number;
  viewportWidth: number;
  viewportHeight: number;
  preferredLineHeight?: number;
}

export interface TargetFontRange {
  minPx: number;
  idealMaxPx: number;
  initialPx: number;
  lineHeight: number;
}

/**
 * Computes character-length and line-count aware font size bounds for DisplayView.
 * Provides a sensible initial size and upper/lower ceiling before exact DOM measurement.
 */
export function computeTargetFontRange({
  text,
  mode,
  configuredFontSize,
  viewportWidth,
  viewportHeight,
  preferredLineHeight,
}: DisplayTextFitOptions): TargetFontRange {
  const trimmed = (text || '').trim();
  const charCount = trimmed.length;
  const lines = trimmed ? trimmed.split(/\r?\n/) : [''];
  const lineCount = lines.length;
  const maxLineLength = lines.reduce((max, line) => Math.max(max, line.trim().length), 0);

  const safeW = Math.max(320, viewportWidth || 1280);
  const safeH = Math.max(240, viewportHeight || 720);

  const baseDefault = mode === 'scripture' ? 52 : 48;
  const userScale = Math.max(0.45, Math.min(2.4, (configuredFontSize || baseDefault) / baseDefault));

  // Responsive viewport factor relative to a 1280x720 reference canvas
  const vwFactor = Math.max(0.55, Math.min(2.2, safeW / 1280));
  const vhFactor = Math.max(0.55, Math.min(2.2, safeH / 720));
  const viewportScale = Math.min(vwFactor, vhFactor);

  // Effective length penalizes explicit newlines since each break forces vertical height
  const effectiveLength = charCount + Math.max(0, lineCount - 1) * 28;

  let baseIdeal: number;
  let lineHeight: number;

  if (mode === 'scripture') {
    if (effectiveLength < 65) {
      baseIdeal = 96;
      lineHeight = 1.28;
    } else if (effectiveLength < 135) {
      baseIdeal = 78;
      lineHeight = 1.34;
    } else if (effectiveLength < 220) {
      baseIdeal = 62;
      lineHeight = 1.38;
    } else if (effectiveLength < 340) {
      baseIdeal = 50;
      lineHeight = 1.4;
    } else if (effectiveLength < 500) {
      baseIdeal = 40;
      lineHeight = 1.4;
    } else {
      baseIdeal = 32;
      lineHeight = 1.36;
    }
  } else {
    // Lyrics / Songs / Hymns / Announcements
    if (effectiveLength < 55 && lineCount <= 2) {
      baseIdeal = 88;
      lineHeight = preferredLineHeight ? Math.min(preferredLineHeight, 1.35) : 1.3;
    } else if (effectiveLength < 120 && lineCount <= 4) {
      baseIdeal = 70;
      lineHeight = preferredLineHeight || 1.38;
    } else if (effectiveLength < 220 && lineCount <= 6) {
      baseIdeal = 56;
      lineHeight = preferredLineHeight || 1.4;
    } else if (effectiveLength < 360) {
      baseIdeal = 44;
      lineHeight = preferredLineHeight ? Math.min(preferredLineHeight, 1.4) : 1.38;
    } else {
      baseIdeal = 34;
      lineHeight = preferredLineHeight ? Math.min(preferredLineHeight, 1.35) : 1.32;
    }

    // Extra damping for very wide single lines in lyrics
    if (maxLineLength > 55) {
      baseIdeal = Math.round(baseIdeal * 0.88);
    }
  }

  const minPx = 18;
  const maxViewportCap = Math.round(Math.min(safeW * 0.11, safeH * 0.22));
  const scaledIdeal = Math.round(baseIdeal * userScale * viewportScale);
  const idealMaxPx = Math.max(minPx, Math.min(Math.max(140, maxViewportCap), scaledIdeal));

  return {
    minPx,
    idealMaxPx,
    initialPx: idealMaxPx,
    lineHeight,
  };
}

/**
 * Synchronously binary-searches for the largest integer font size in [minPx, idealMaxPx]
 * where `innerEl` fits completely within `containerEl`'s available width and height.
 */
export function fitTextToContainer(
  containerEl: HTMLElement,
  innerEl: HTMLElement,
  bodyEl: HTMLElement,
  range: TargetFontRange,
): { fontSize: number; lineHeight: number } {
  const style = window.getComputedStyle(containerEl);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);

  const availW = Math.max(0, containerEl.clientWidth - padX);
  const availH = Math.max(0, containerEl.clientHeight - padY);

  if (availW <= 0 || availH <= 0) {
    return { fontSize: range.initialPx, lineHeight: range.lineHeight };
  }

  const prevFontSize = bodyEl.style.fontSize;
  const prevLineHeight = bodyEl.style.lineHeight;

  let low = range.minPx;
  let high = Math.max(range.minPx, range.idealMaxPx);
  let best = range.minPx;

  bodyEl.style.lineHeight = String(range.lineHeight);

  // Quick check: if the ideal ceiling already fits, skip binary search
  bodyEl.style.fontSize = `${high}px`;
  if (innerEl.scrollHeight <= availH + 1 && innerEl.scrollWidth <= availW + 1) {
    best = high;
  } else {
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      bodyEl.style.fontSize = `${mid}px`;

      const fitsHeight = innerEl.scrollHeight <= availH + 1;
      const fitsWidth = innerEl.scrollWidth <= availW + 1;

      if (fitsHeight && fitsWidth) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
  }

  // Tighten line-height slightly if text was forced down near the floor
  let finalLineHeight = range.lineHeight;
  if (best <= 28 && finalLineHeight > 1.28) {
    finalLineHeight = 1.28;
  }

  bodyEl.style.fontSize = prevFontSize;
  bodyEl.style.lineHeight = prevLineHeight;

  return { fontSize: best, lineHeight: finalLineHeight };
}
