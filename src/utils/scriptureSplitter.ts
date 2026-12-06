/**
 * Scripture Verse Split Utility
 * Splits Bible verses into readable presentation slides while preserving
 * the verse reference header on every slide.
 *
 * Modes:
 * - 'normal': Default — full verse on a single slide (no splitting).
 * - 'lines':  1 readable clause/line per slide.
 * - 'smart':  2 readable lines per slide (Smart 2).
 * - 'smart3': 3 readable lines per slide (Smart 3).
 */

export type ScriptureSplitMode = 'normal' | 'lines' | 'smart' | 'smart3';

/**
 * Break a prose Bible verse into balanced, readable lines respecting
 * natural punctuation (sentence and clause boundaries) and word length.
 */
export function breakVerseIntoLines(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  // 1. Split first on natural clause/sentence punctuation while keeping punctuation attached.
  const rawClauses = cleaned
    .split(/(?<=[.!?;:,])\s+/)
    .map((c) => c.trim())
    .filter(Boolean);

  // 2. Break any overly long clause (> 10 words or > 62 chars) into balanced chunks.
  const sizedChunks: string[] = [];
  for (const clause of rawClauses) {
    const words = clause.split(/\s+/).filter(Boolean);
    if (words.length <= 10 && clause.length <= 62) {
      sizedChunks.push(clause);
    } else {
      const targetLineCount = Math.max(
        2,
        Math.ceil(Math.max(words.length / 8, clause.length / 52)),
      );
      const wordsPerLine = Math.ceil(words.length / targetLineCount);
      for (let i = 0; i < words.length; i += wordsPerLine) {
        sizedChunks.push(words.slice(i, i + wordsPerLine).join(' '));
      }
    }
  }

  // 3. Merge tiny orphan fragments (< 4 words) with an adjacent chunk when reasonable
  //    so slides don't end up with 1-2 lonely words.
  const merged: string[] = [];
  for (let i = 0; i < sizedChunks.length; i++) {
    const chunk = sizedChunks[i];
    const wordCount = chunk.split(/\s+/).filter(Boolean).length;
    if (wordCount <= 3 && merged.length > 0) {
      const prev = merged[merged.length - 1];
      const prevWords = prev.split(/\s+/).filter(Boolean).length;
      const endsSentence = /[.!?]["”']?$/.test(prev);
      if (!endsSentence && prevWords + wordCount <= 11 && prev.length + chunk.length + 1 <= 68) {
        merged[merged.length - 1] = `${prev} ${chunk}`;
        continue;
      }
    }
    merged.push(chunk);
  }

  // If the first chunk is tiny (<= 3 words) and there's a second chunk, merge forward if reasonable.
  if (merged.length > 1) {
    const firstWords = merged[0].split(/\s+/).filter(Boolean).length;
    const secondWords = merged[1].split(/\s+/).filter(Boolean).length;
    if (
      firstWords <= 3 &&
      !/[.!?]["”']?$/.test(merged[0]) &&
      firstWords + secondWords <= 11 &&
      merged[0].length + merged[1].length + 1 <= 68
    ) {
      merged[1] = `${merged[0]} ${merged[1]}`;
      merged.shift();
    }
  }

  return merged.length > 0 ? merged : [cleaned];
}

/**
 * Split a single scripture verse into one or more formatted slides.
 * In 'normal' mode, returns the full verse as a single slide.
 */
export function splitScriptureVerseToSlides(
  verseText: string,
  referenceHeader: string,
  mode: ScriptureSplitMode = 'normal',
  includeReference: boolean = true,
): string[] {
  const cleanVerse = verseText.replace(/^\d+[\s:.]\s*/, '').trim();
  if (!cleanVerse) return [];

  const formatSlide = (body: string) =>
    includeReference && referenceHeader ? `${referenceHeader}\n\n${body}` : body;

  if (mode === 'normal') {
    return [formatSlide(cleanVerse)];
  }

  const lines = breakVerseIntoLines(cleanVerse);
  const linesPerSlide = mode === 'lines' ? 1 : mode === 'smart3' ? 3 : 2;
  const slides: string[] = [];

  for (let i = 0; i < lines.length; i += linesPerSlide) {
    const chunk = lines.slice(i, i + linesPerSlide).join('\n');
    slides.push(formatSlide(chunk));
  }

  return slides.length > 0 ? slides : [formatSlide(cleanVerse)];
}
