import {
  AMBIGUOUS_ENGLISH_BOOKS,
  BIBLE_CHAPTER_VERSE_COUNTS,
  CONTEXT_ONLY_BOOK_ALIASES,
  SINGLE_CHAPTER_BOOKS,
  SORTED_CONTEXT_BOOK_KEYS,
  SORTED_SPOKEN_BOOK_KEYS,
  SORTED_VERSION_KEYS,
  SPOKEN_BOOK_ALIASES,
  SPOKEN_VERSION_ALIASES,
} from "../data/bibleVoiceDictionary";

export interface VoiceReferenceCandidate {
  book: string;
  chapter: number;
  verseStart: number;
  verseEnd?: number | null;
  version?: string | null;
  confidence: number;
  source?: "local" | "gemini" | "openai";
  matchedText?: string;
}

export interface ParsedVoiceScriptureRef {
  book: string;
  chapter: number;
  verseStart: number;
  verseEnd: number | null;
  version: string | null;
  formatted: string; // e.g. "John 3:16" or "Romans 8:28-30"
  canonicalKey: string; // e.g. "John|3|16|18"
  confidence: number;
  source: "local" | "gemini" | "openai";
  matchedText: string;
}

export interface TranscriptAlternative {
  transcript: string;
  confidence?: number;
}

export interface VoiceParseOptions {
  allowSingleChapterShorthand?: boolean; // e.g. "Jude verse 24" -> "Jude 1:24"
  minConfidence?: number;
}

const SCRIPTURE_CUE_REGEX =
  /\b(book of|gospel of|letter to|epistle|turn to|turn with me to|open to|open your bibles? to|go to|let'?s read|let us read|reading from|read from|read|look at|scripture|bible|in the book of|passage in)\s*$/i;

const NON_SCRIPTURE_FOLLOW_REGEX =
  /^\s*(am|a\.m\.|pm|p\.m\.|o'?clock|dollars?|bucks?|cents?|percent|%|years?|months?|weeks?|days?|hours?|minutes?|seconds?|miles?|feet|inches|pounds|kilos?)\b/i;

const NUMBER_UNITS: Record<string, number> = {
  zero: 0,
  oh: 0,
  o: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const NUMBER_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const ORDINAL_NUMBERS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
  "1st": 1,
  "2nd": 2,
  "3rd": 3,
};

const NUMBERED_BOOK_BASES = new Set([
  "samuel",
  "kings",
  "chronicles",
  "corinthians",
  "corinthian",
  "thessalonians",
  "thessalonian",
  "timothy",
  "peter",
  "john",
]);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates any reference candidate (local or AI) against the exact 66-book
 * chapter & verse bounds table. Prevents hallucinated or out-of-range references.
 */
export function validateCanonicalReference(
  candidate: VoiceReferenceCandidate | null | undefined,
  minConfidence = 0.78,
): ParsedVoiceScriptureRef | null {
  if (!candidate || !candidate.book) return null;

  const normalizedBookKey = candidate.book.trim().toLowerCase().replace(/\s+/g, " ");
  const canonicalBook =
    BIBLE_CHAPTER_VERSE_COUNTS[candidate.book.trim()]
      ? candidate.book.trim()
      : SPOKEN_BOOK_ALIASES[normalizedBookKey] || null;

  if (!canonicalBook) return null;

  const chapterCounts = BIBLE_CHAPTER_VERSE_COUNTS[canonicalBook];
  if (!chapterCounts) return null;

  const chapter = Number(candidate.chapter);
  const verseStart = Number(candidate.verseStart);
  const rawEnd =
    candidate.verseEnd !== null && candidate.verseEnd !== undefined
      ? Number(candidate.verseEnd)
      : null;

  if (!Number.isInteger(chapter) || chapter < 1 || chapter > chapterCounts.length) {
    return null;
  }

  const maxVersesInChapter = chapterCounts[chapter - 1];
  if (
    !Number.isInteger(verseStart) ||
    verseStart < 1 ||
    verseStart > maxVersesInChapter
  ) {
    return null;
  }

  let verseEnd: number | null = null;
  if (rawEnd !== null) {
    if (!Number.isInteger(rawEnd) || rawEnd < verseStart || rawEnd > maxVersesInChapter) {
      return null;
    }
    if (rawEnd > verseStart) {
      verseEnd = rawEnd;
    }
  }

  const confidence = Number(candidate.confidence ?? 0);
  if (Number.isNaN(confidence) || confidence < minConfidence) {
    return null;
  }

  let version: string | null = null;
  if (candidate.version && typeof candidate.version === "string") {
    const vClean = candidate.version.trim().toLowerCase();
    version =
      SPOKEN_VERSION_ALIASES[vClean] ||
      (vClean.length >= 2 && vClean.length <= 5 ? vClean.toUpperCase() : null);
  }

  const formatted = verseEnd
    ? `${canonicalBook} ${chapter}:${verseStart}-${verseEnd}`
    : `${canonicalBook} ${chapter}:${verseStart}`;

  const canonicalKey = `${canonicalBook}|${chapter}|${verseStart}|${verseEnd ?? ""}`;

  return {
    book: canonicalBook,
    chapter,
    verseStart,
    verseEnd,
    version,
    formatted,
    canonicalKey,
    confidence,
    source: candidate.source || "local",
    matchedText: candidate.matchedText || formatted,
  };
}

/**
 * Converts spoken English number words (0..199) in a transcript into digits
 * while carefully preserving Bible book ordinals like "first corinthians" -> "1 corinthians".
 */
export function normalizeSpokenTranscript(rawTranscript: string): string {
  if (!rawTranscript) return "";

  let text = rawTranscript
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[–—]/g, "-")
    // Keep colons and hyphens, replace other punctuation with spaces
    .replace(/[,.;!?()"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";

  const tokens = text.split(" ");
  const out: string[] = [];

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    // 1. Book ordinal prefixes: "first/1st/one corinthians" -> "1 corinthians"
    if (next && NUMBERED_BOOK_BASES.has(next)) {
      if (tok === "first" || tok === "1st" || tok === "one" || tok === "1") {
        out.push("1", next);
        i += 2;
        continue;
      }
      if (tok === "second" || tok === "2nd" || tok === "two" || tok === "2") {
        out.push("2", next);
        i += 2;
        continue;
      }
      if (tok === "third" || tok === "3rd" || tok === "three" || tok === "3") {
        out.push("3", next);
        i += 2;
        continue;
      }
    }

    // 2. Spoken "hundred" patterns: "one hundred and five" / "one hundred nineteen" -> 105 / 119
    if ((tok === "one" || tok === "a" || tok === "1") && next === "hundred") {
      let val = 100;
      let jump = 2;
      if (tokens[i + jump] === "and") jump++;
      const t1 = tokens[i + jump];
      if (t1 && t1 in NUMBER_TENS) {
        val += NUMBER_TENS[t1];
        jump++;
        const t2 = tokens[i + jump];
        if (t2 && t2 in NUMBER_UNITS && NUMBER_UNITS[t2] >= 1 && NUMBER_UNITS[t2] <= 9) {
          val += NUMBER_UNITS[t2];
          jump++;
        }
      } else if (t1 && t1 in NUMBER_UNITS && NUMBER_UNITS[t1] >= 1 && NUMBER_UNITS[t1] <= 19) {
        val += NUMBER_UNITS[t1];
        jump++;
      }
      out.push(String(val));
      i += jump;
      continue;
    }

    // 3. Spoken three-digit shorthand: "one oh five" / "one zero five" -> 105, "one nineteen" -> 119, "one twenty one" -> 121
    if (tok === "one" || tok === "1") {
      if ((next === "oh" || next === "o" || next === "zero") && tokens[i + 2] && tokens[i + 2] in NUMBER_UNITS) {
        const u = NUMBER_UNITS[tokens[i + 2]];
        if (u >= 1 && u <= 9) {
          out.push(String(100 + u));
          i += 3;
          continue;
        }
      }
      // "one nineteen" -> 119 (only when preceded by psalm/psalms/chapter/verse to avoid "one sixteen" false merges)
      const prev = out[out.length - 1];
      if (
        prev &&
        /^(psalm|psalms|chapter|ch|verse|verses|v|vs)$/.test(prev) &&
        next &&
        next in NUMBER_UNITS &&
        NUMBER_UNITS[next] >= 10 &&
        NUMBER_UNITS[next] <= 19
      ) {
        out.push(String(100 + NUMBER_UNITS[next]));
        i += 2;
        continue;
      }
      if (
        prev &&
        /^(psalm|psalms|chapter|ch|verse|verses|v|vs)$/.test(prev) &&
        next &&
        next in NUMBER_TENS &&
        NUMBER_TENS[next] <= 70
      ) {
        let val = 100 + NUMBER_TENS[next];
        let jump = 2;
        const uTok = tokens[i + 2];
        if (uTok && uTok in NUMBER_UNITS && NUMBER_UNITS[uTok] >= 1 && NUMBER_UNITS[uTok] <= 9) {
          val += NUMBER_UNITS[uTok];
          jump = 3;
        }
        out.push(String(val));
        i += jump;
        continue;
      }
    }

    // 4. Tens + optional unit: "twenty three" -> 23, "thirty-six" -> 36
    if (tok.includes("-")) {
      const [left, right] = tok.split("-");
      if (left in NUMBER_TENS && right in NUMBER_UNITS && NUMBER_UNITS[right] >= 1 && NUMBER_UNITS[right] <= 9) {
        out.push(String(NUMBER_TENS[left] + NUMBER_UNITS[right]));
        i += 1;
        continue;
      }
    }

    if (tok in NUMBER_TENS) {
      let val = NUMBER_TENS[tok];
      if (next && next in NUMBER_UNITS && NUMBER_UNITS[next] >= 1 && NUMBER_UNITS[next] <= 9) {
        val += NUMBER_UNITS[next];
        out.push(String(val));
        i += 2;
        continue;
      }
      out.push(String(val));
      i += 1;
      continue;
    }

    // 5. Simple units ("one".."nineteen"), skipping bare "oh"/"o" unless part of a number
    if (tok in NUMBER_UNITS && tok !== "oh" && tok !== "o") {
      out.push(String(NUMBER_UNITS[tok]));
      i += 1;
      continue;
    }

    // 6. Spoken ordinals after "chapter" or "verse" ("verse first" / "chapter third")
    const prevOut = out[out.length - 1];
    if (
      prevOut &&
      /^(chapter|ch|verse|verses|v|vs)$/.test(prevOut) &&
      tok in ORDINAL_NUMBERS
    ) {
      out.push(String(ORDINAL_NUMBERS[tok]));
      i += 1;
      continue;
    }

    out.push(tok);
    i += 1;
  }

  return out.join(" ");
}

function detectTrailingVersion(tail: string): string | null {
  const cleanTail = tail.trim().toLowerCase();
  if (!cleanTail) return null;
  for (const key of SORTED_VERSION_KEYS) {
    const regex = new RegExp(
      `^(?:(?:in|from)\\s+)?(?:the\\s+)?${escapeRegex(key)}\\b`,
      "i",
    );
    if (regex.test(cleanTail)) {
      return SPOKEN_VERSION_ALIASES[key];
    }
  }
  return null;
}

/**
 * Extracts a strict Book + Chapter + Verse (or range) from a single normalized transcript.
 * Returns null if chapter OR verse is missing, out-of-bounds, or looks like a false positive.
 */
function parseSingleTranscript(
  rawTranscript: string,
  sttConfidence = 0.95,
  options: VoiceParseOptions = {},
): ParsedVoiceScriptureRef | null {
  const normalized = normalizeSpokenTranscript(rawTranscript);
  if (!normalized) return null;

  const allowSingleChapterShorthand = options.allowSingleChapterShorthand ?? true;
  const minConfidence = options.minConfidence ?? 0.78;

  const bookEntries: Array<{
    alias: string;
    canonical: string;
    contextOnly: boolean;
  }> = [
    ...SORTED_SPOKEN_BOOK_KEYS.map((alias) => ({
      alias,
      canonical: SPOKEN_BOOK_ALIASES[alias],
      contextOnly: false,
    })),
    ...SORTED_CONTEXT_BOOK_KEYS.map((alias) => ({
      alias,
      canonical: CONTEXT_ONLY_BOOK_ALIASES[alias],
      contextOnly: true,
    })),
  ];

  let bestMatch: ParsedVoiceScriptureRef | null = null;
  let bestMatchEndIndex = -1;

  for (const entry of bookEntries) {
    const bookRegex = new RegExp(`\\b${escapeRegex(entry.alias)}\\b`, "gi");
    let m: RegExpExecArray | null;

    while ((m = bookRegex.exec(normalized)) !== null) {
      const startIdx = m.index;
      const afterBookIdx = startIdx + m[0].length;
      const beforeText = normalized.slice(Math.max(0, startIdx - 40), startIdx);
      const afterText = normalized.slice(afterBookIdx);

      // Avoid matching "John" inside "1 John", "2 John", "3 John"
      if (
        /^(samuel|kings|chronicles|corinthians|thessalonians|timothy|peter|john)$/i.test(
          entry.alias,
        ) &&
        /\b[1-3]\s*$/.test(beforeText)
      ) {
        continue;
      }

      const hasScriptureCueBefore = SCRIPTURE_CUE_REGEX.test(beforeText);
      const isAmbiguousBook = AMBIGUOUS_ENGLISH_BOOKS.has(entry.canonical);

      let chapter: number | null = null;
      let verseStart: number | null = null;
      let verseEnd: number | null = null;
      let patternConfidence = 0;
      let consumedLength = 0;

      // Pattern A: Explicit "chapter <C> verse(s) <V1> [to/through/and/- <V2>]" (Highest accuracy)
      const patA = afterText.match(
        /^\s+(?:chapter|ch)\s+(\d{1,3})\s+(?:verse|verses|v|vs)\s+(\d{1,3})(?:\s*(?:to|through|thru|-|and)\s+(\d{1,3}))?/i,
      );
      // Pattern B: Colon format "<C>:<V1>[-<V2>]" (e.g. "John 3:16" or "Romans 8:28-30")
      const patB = afterText.match(
        /^\s+(\d{1,3})\s*:\s*(\d{1,3})(?:\s*(?:-|to|through|thru)\s*(\d{1,3}))?/i,
      );
      // Pattern C: Chapter number + explicit "verse(s)" keyword: "<C> verse(s) <V1> [to <V2>]"
      const patC = afterText.match(
        /^\s+(\d{1,3})\s+(?:verse|verses|v|vs)\s+(\d{1,3})(?:\s*(?:to|through|thru|-|and)\s+(\d{1,3}))?/i,
      );
      // Pattern D: Direct spoken cadence "<C> <V1>" (strictly gated against false positives!)
      const patD = afterText.match(
        /^\s+(\d{1,3})\s+(\d{1,3})(?:\s*(?:to|through|thru|-)\s+(\d{1,3}))?/i,
      );
      // Pattern E: Single-chapter book shorthand ("Jude verse 24", "Philemon verses 4 to 6")
      const patE =
        allowSingleChapterShorthand && SINGLE_CHAPTER_BOOKS.has(entry.canonical)
          ? afterText.match(
              /^\s+(?:verse|verses|v|vs)\s+(\d{1,3})(?:\s*(?:to|through|thru|-|and)\s+(\d{1,3}))?/i,
            )
          : null;

      let chosenPat: RegExpMatchArray | null = null;

      if (patA) {
        chosenPat = patA;
        chapter = parseInt(patA[1], 10);
        verseStart = parseInt(patA[2], 10);
        if (patA[3]) {
          const endCand = parseInt(patA[3], 10);
          // Only treat "and <V2>" as range if consecutive (e.g. "verses 16 and 17")
          const usedAnd = /\band\s+\d+$/i.test(patA[0]);
          if (!usedAnd || endCand === verseStart + 1) {
            verseEnd = endCand;
          }
        }
        patternConfidence = entry.contextOnly ? 0.90 : 0.98;
      } else if (patB && !entry.contextOnly) {
        chosenPat = patB;
        chapter = parseInt(patB[1], 10);
        verseStart = parseInt(patB[2], 10);
        verseEnd = patB[3] ? parseInt(patB[3], 10) : null;
        patternConfidence = isAmbiguousBook && !hasScriptureCueBefore ? 0.88 : 0.96;
      } else if (patC) {
        chosenPat = patC;
        chapter = parseInt(patC[1], 10);
        verseStart = parseInt(patC[2], 10);
        if (patC[3]) {
          const endCand = parseInt(patC[3], 10);
          const usedAnd = /\band\s+\d+$/i.test(patC[0]);
          if (!usedAnd || endCand === verseStart + 1) {
            verseEnd = endCand;
          }
        }
        patternConfidence = entry.contextOnly ? 0.88 : 0.94;
      } else if (patE && !entry.contextOnly) {
        chosenPat = patE;
        chapter = 1;
        verseStart = parseInt(patE[1], 10);
        if (patE[2]) {
          const endCand = parseInt(patE[2], 10);
          const usedAnd = /\band\s+\d+$/i.test(patE[0]);
          if (!usedAnd || endCand === verseStart + 1) {
            verseEnd = endCand;
          }
        }
        patternConfidence = 0.93;
      } else if (patD && !entry.contextOnly) {
        // Strict anti-false-positive gating for bare "<Book> <N1> <N2>"
        const tailAfterD = afterText.slice(patD[0].length);
        // Reject countdowns like "Numbers 1 2 3" or "Kings 1 2 3"
        const isCountdownSequence = /^\s+\d+\b/.test(tailAfterD);
        if (isCountdownSequence) continue;

        // Ambiguous English book names (Mark, Job, Acts, Numbers, Judges, etc.) MUST have a scripture cue before
        if (isAmbiguousBook && !hasScriptureCueBefore) {
          continue;
        }

        chosenPat = patD;
        chapter = parseInt(patD[1], 10);
        verseStart = parseInt(patD[2], 10);
        verseEnd = patD[3] ? parseInt(patD[3], 10) : null;
        patternConfidence = hasScriptureCueBefore ? 0.91 : 0.85;
      }

      if (!chosenPat || chapter === null || verseStart === null) continue;

      consumedLength = chosenPat[0].length;
      const tailAfterMatch = afterText.slice(consumedLength);

      // Reject time, money, duration, and measurement contexts ("Mark 3:15 pm", "Job 2 3 years")
      if (NON_SCRIPTURE_FOLLOW_REGEX.test(tailAfterMatch)) {
        continue;
      }

      const detectedVersion = detectTrailingVersion(tailAfterMatch);
      const effectiveConfidence = Math.min(
        0.99,
        patternConfidence * (0.65 + 0.35 * Math.min(1, Math.max(0.5, sttConfidence))),
      );

      const validated = validateCanonicalReference(
        {
          book: entry.canonical,
          chapter,
          verseStart,
          verseEnd,
          version: detectedVersion,
          confidence: effectiveConfidence,
          source: "local",
          matchedText: `${m[0]}${chosenPat[0]}`.trim(),
        },
        minConfidence,
      );

      if (!validated) continue;

      const endIndex = afterBookIdx + consumedLength;
      // Prefer the most recent (rightmost) valid reference in the rolling transcript,
      // or higher confidence if overlapping the same span.
      if (
        !bestMatch ||
        endIndex > bestMatchEndIndex ||
        (endIndex === bestMatchEndIndex && validated.confidence > bestMatch.confidence)
      ) {
        bestMatch = validated;
        bestMatchEndIndex = endIndex;
      }
    }
  }

  return bestMatch;
}

/**
 * Evaluates all n-best speech alternatives (e.g. Web Speech API maxAlternatives = 5)
 * and returns the highest-scoring strictly validated Bible reference (Book + Chapter + Verse).
 */
export function parseVoiceScriptureAlternatives(
  alternatives: TranscriptAlternative[],
  options: VoiceParseOptions = {},
): ParsedVoiceScriptureRef | null {
  let best: ParsedVoiceScriptureRef | null = null;

  for (let idx = 0; idx < alternatives.length; idx++) {
    const alt = alternatives[idx];
    if (!alt?.transcript?.trim()) continue;
    // Slight preference for earlier alternatives when confidence ties
    const altRankBoost = idx === 0 ? 1.0 : Math.max(0.92, 1.0 - idx * 0.02);
    const parsed = parseSingleTranscript(
      alt.transcript,
      (alt.confidence ?? 0.92) * altRankBoost,
      options,
    );
    if (parsed && (!best || parsed.confidence > best.confidence)) {
      best = parsed;
    }
  }

  return best;
}

/**
 * Lightweight heuristic for Hybrid AI Mode:
 * Returns true ONLY when a transcript was NOT confidently resolved locally,
 * yet contains a plausible Bible book / scripture cue AND at least two numbers
 * (or self-correction phrasing like "actually", "start from", "no verse").
 * This prevents wasting Gemini/OpenAI API calls on ordinary sermon sentences.
 */
export function shouldEscalateTranscriptToAI(rawTranscript: string): boolean {
  const normalized = normalizeSpokenTranscript(rawTranscript);
  if (!normalized || normalized.length < 5) return false;

  // Must contain at least one digit (after spoken-number normalization)
  const digitMatches = normalized.match(/\d+/g);
  if (!digitMatches || digitMatches.length < 2) {
    // Allow 1 number only if there's an explicit "verse" keyword (e.g. single-chapter book or garbled chapter)
    if (!(digitMatches && digitMatches.length === 1 && /\b(verse|verses|chapter)\b/i.test(normalized))) {
      return false;
    }
  }

  // Must contain either a scripture keyword ("chapter", "verse", "book of", "bible", "gospel")
  // or a known book/alias word
  if (/\b(chapter|verse|verses|book of|gospel|bible|scripture|psalm|corinth|thessalon|philip|coloss|ephes|galat|deuteron|ecclesias|habak|philem|revelat)\b/i.test(normalized)) {
    return true;
  }

  for (const key of SORTED_SPOKEN_BOOK_KEYS) {
    if (key.length >= 4 && normalized.includes(key)) {
      return true;
    }
  }

  return false;
}
