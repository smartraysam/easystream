import { useEffect, useMemo, useState } from "react";
import { BibleSuggestion, getBibleSuggestions } from "../data/bibleBooks";

export interface PhraseSearchVerseMatch {
  reference: string;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
  version: string;
  matchType?: "exact" | "closest";
  score?: number;
}

interface PhraseSearchResponse {
  mode: "empty" | "reference" | "phrase";
  version: string;
  results: PhraseSearchVerseMatch[];
}

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

const HIGHLIGHT_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "in", "into", "is", "it", "of", "on", "or", "so", "that", "the", "to",
  "up", "was", "with",
]);

/**
 * Splits a scripture snippet into highlighted and non-highlighted segments.
 * Prioritizes highlighting the exact phrase as a contiguous block first.
 */
export function getHighlightedSnippetSegments(
  snippet: string,
  query: string,
): HighlightSegment[] {
  if (!snippet) return [];
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return [{ text: snippet, highlight: false }];
  }

  // 1. Exact phrase highlight first (allowing flexible punctuation/spaces between words)
  const phraseWords = trimmedQuery
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (phraseWords.length >= 2) {
    const escapedWords = phraseWords.map((w) =>
      w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    );
    const phraseRegex = new RegExp(
      `(${escapedWords.join("[\\s,;:.'\"’\\-—]+")})`,
      "gi",
    );
    if (phraseRegex.test(snippet)) {
      phraseRegex.lastIndex = 0;
      const parts = snippet.split(phraseRegex);
      return parts
        .filter((p) => p.length > 0)
        .map((part, idx) => ({
          text: part,
          highlight: idx % 2 === 1,
        }));
    }
  }

  // 2. Fallback: highlight meaningful individual words
  const rawTerms = trimmedQuery
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const meaningfulTerms = rawTerms.filter((t) => !HIGHLIGHT_STOP_WORDS.has(t));
  const termsToUse = meaningfulTerms.length > 0 ? meaningfulTerms : rawTerms;

  if (termsToUse.length === 0) {
    return [{ text: snippet, highlight: false }];
  }

  const uniqueTerms = Array.from(new Set(termsToUse)).sort(
    (a, b) => b.length - a.length,
  );
  const escaped = uniqueTerms.map((t) =>
    t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");

  const parts = snippet.split(regex);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      highlight: uniqueTerms.some((t) => part.toLowerCase() === t),
    }));
}

/**
 * Combines instant Bible reference autocomplete with debounced local Bible
 * phrase/sentence search and scripture text previews.
 */
export function useScriptureSuggestions(
  query: string,
  version: string,
  enabled: boolean,
): {
  suggestions: BibleSuggestion[];
  isSearchingPhrases: boolean;
} {
  const trimmed = query.trim();

  const localSuggestions = useMemo(() => {
    if (!trimmed || !enabled) return [];
    return getBibleSuggestions(trimmed, version);
  }, [trimmed, version, enabled]);

  const [remoteState, setRemoteState] = useState<{
    query: string;
    version: string;
    mode: "empty" | "reference" | "phrase";
    results: PhraseSearchVerseMatch[];
  }>({
    query: "",
    version: "",
    mode: "empty",
    results: [],
  });
  const [isSearchingPhrases, setIsSearchingPhrases] = useState(false);

  useEffect(() => {
    if (!enabled || trimmed.length < 3) {
      setIsSearchingPhrases(false);
      setRemoteState({
        query: "",
        version: "",
        mode: "empty",
        results: [],
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingPhrases(true);
      try {
        const apiBase = import.meta.env.VITE_API_URL || "";
        const url = `${apiBase}/api/scripture/phrase-search?q=${encodeURIComponent(trimmed)}&version=${encodeURIComponent(version)}&limit=7`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) {
          setIsSearchingPhrases(false);
          return;
        }
        const data: PhraseSearchResponse = await res.json();
        if (!controller.signal.aborted) {
          setRemoteState({
            query: trimmed,
            version,
            mode: data.mode || "empty",
            results: Array.isArray(data.results) ? data.results : [],
          });
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setRemoteState({
            query: trimmed,
            version,
            mode: "empty",
            results: [],
          });
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingPhrases(false);
        }
      }
    }, 140);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, version, enabled]);

  const suggestions = useMemo<BibleSuggestion[]>(() => {
    if (!trimmed || !enabled) return [];

    // Only apply remote results that match the current query & version
    const hasFreshRemote =
      remoteState.query === trimmed &&
      remoteState.version === version &&
      remoteState.results.length > 0;

    if (!hasFreshRemote) {
      return localSuggestions;
    }

    // Mode 1: Reference preview -> enrich local reference suggestions with actual scripture text!
    if (remoteState.mode === "reference") {
      const previewByRef = new Map<string, string>();
      for (const item of remoteState.results) {
        previewByRef.set(item.reference.toLowerCase(), item.text);
      }

      const enriched = localSuggestions.map((sug) => {
        const baseRef = sug.text
          .replace(/\s+(KJV|NIV|NKJV|ESV|NLT|NASB|AMP|RSV|MSG|CSB|ASV|WEB|BBE|BSB|CEB|DARBY|DRA|GNT|NIRV|TLV|TPT|YLT|YOR)$/i, "")
          .trim()
          .toLowerCase();
        const snippet = previewByRef.get(baseRef);
        if (snippet) {
          return { ...sug, snippet };
        }
        return sug;
      });

      return enriched;
    }

    // Mode 2: Phrase / sentence search -> phrase matches take priority!
    const phraseSuggestions: BibleSuggestion[] = remoteState.results.map(
      (item) => ({
        text: item.reference,
        type: "phrase" as const,
        label: item.reference,
        subLabel:
          item.matchType === "exact" ? "Exact Phrase" : "Closest Verse",
        snippet: item.text,
        badge: item.version || version,
      }),
    );

    if (localSuggestions.length === 0) {
      return phraseSuggestions;
    }

    // Only keep a book suggestion at the top if the user typed a direct book prefix
    // (e.g. "gen", "joh", "psa", "1cor") with no extra words; otherwise phrase matches come FIRST.
    const isDirectBookPrefix =
      !trimmed.includes(" ") &&
      localSuggestions[0]?.type === "book" &&
      localSuggestions[0].label.toLowerCase().startsWith(trimmed.toLowerCase());

    const seen = new Set<string>();
    const merged: BibleSuggestion[] = [];

    if (isDirectBookPrefix) {
      for (const sug of localSuggestions.slice(0, 2)) {
        const key = `${sug.type}:${sug.text.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(sug);
        }
      }
    }

    for (const sug of phraseSuggestions) {
      const key = `verse:${sug.text.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(sug);
      }
      if (merged.length >= 8) break;
    }

    if (!isDirectBookPrefix && merged.length < 8) {
      for (const sug of localSuggestions.slice(0, 2)) {
        const key = `${sug.type}:${sug.text.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(sug);
        }
        if (merged.length >= 8) break;
      }
    }
    return merged;
  }, [trimmed, version, enabled, localSuggestions, remoteState]);

  return { suggestions, isSearchingPhrases };
}
