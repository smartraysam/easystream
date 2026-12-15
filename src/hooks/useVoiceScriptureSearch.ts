import { useCallback, useEffect, useRef, useState } from "react";
import {
  ParsedVoiceScriptureRef,
  parseVoiceScriptureAlternatives,
  shouldEscalateTranscriptToAI,
  TranscriptAlternative,
  validateCanonicalReference,
} from "../utils/voiceScriptureParser";

export type VoiceProvider = "browser" | "gemini" | "openai";
export type VoiceCaptureMode = "hybrid" | "audio";

export type VoiceConsoleEntryKind =
  | "system"
  | "transcript"
  | "detection"
  | "ai"
  | "error";

export interface VoiceConsoleEntry {
  id: string;
  timestamp: number;
  kind: VoiceConsoleEntryKind;
  text: string;
  provider: VoiceProvider;
  reference?: ParsedVoiceScriptureRef;
  autoWentLive?: boolean;
  confidence?: number;
}

export interface VoiceAiPublicConfig {
  activeProvider: VoiceProvider;
  captureMode: VoiceCaptureMode;
  geminiModel: string;
  openaiTranscribeModel: string;
  openaiChatModel: string;
  isGeminiConfigured: boolean;
  isOpenAIConfigured: boolean;
  geminiKeyPreview: string;
  openaiKeyPreview: string;
}

export interface UseVoiceScriptureSearchOptions {
  onReferenceDetected: (
    ref: ParsedVoiceScriptureRef,
    opts: { autoGoLive: boolean },
  ) => void;
  onListeningChange?: (isListening: boolean, provider: VoiceProvider) => void;
}

export interface UseVoiceScriptureSearchReturn {
  isSupported: boolean;
  isSpeechApiSupported: boolean;
  isAudioCaptureSupported: boolean;
  isListening: boolean;
  isAnalyzingAI: boolean;
  provider: VoiceProvider;
  captureMode: VoiceCaptureMode;
  autoGoLive: boolean;
  allowSingleChapterShorthand: boolean;
  config: VoiceAiPublicConfig;
  liveTranscript: string;
  interimTranscript: string;
  pendingCandidate: ParsedVoiceScriptureRef | null;
  lastDetectedRef: ParsedVoiceScriptureRef | null;
  consoleLogs: VoiceConsoleEntry[];
  error: string | null;
  audioLevel: number;
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  setProvider: (p: VoiceProvider) => Promise<void>;
  setCaptureMode: (m: VoiceCaptureMode) => Promise<void>;
  setAutoGoLive: (val: boolean) => void;
  setAllowSingleChapterShorthand: (val: boolean) => void;
  refreshConfig: () => Promise<void>;
  clearError: () => void;
  clearConsoleLogs: () => void;
}

const DEFAULT_PUBLIC_CONFIG: VoiceAiPublicConfig = {
  activeProvider: "browser",
  captureMode: "hybrid",
  geminiModel: "gemini-2.5-flash",
  openaiTranscribeModel: "gpt-4o-mini-transcribe",
  openaiChatModel: "gpt-4o-mini",
  isGeminiConfigured: false,
  isOpenAIConfigured: false,
  geminiKeyPreview: "",
  openaiKeyPreview: "",
};

const VOICE_CONFIG_EVENT = "easystream:voice-config-updated";
const VOICE_STOP_ALL_EVENT = "easystream:voice-stop-all";

const LS_AUTO_GO_LIVE = "easystream_voice_auto_go_live";
const LS_SINGLE_CHAPTER = "easystream_voice_single_chapter";

const STABILITY_DEBOUNCE_MS = 700;
const DEDUP_COOLDOWN_MS = 6000;
const MAX_CONSOLE_LOGS = 200;
const VAD_THRESHOLD_RMS = 0.016;
const VAD_SILENCE_STOP_MS = 700;
const VAD_MAX_CHUNK_MS = 4500;
const VAD_MIN_SPEECH_MS = 450;

function getSpeechRecognitionCtor(): any {
  if (typeof window === "undefined") return null;
  return (
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition ||
    null
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function broadcastVoiceStopAll() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VOICE_STOP_ALL_EVENT));
  }
}

export function broadcastVoiceConfigUpdated(cfg: VoiceAiPublicConfig) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VOICE_CONFIG_EVENT, { detail: cfg }));
  }
}

export function useVoiceScriptureSearch({
  onReferenceDetected,
  onListeningChange,
}: UseVoiceScriptureSearchOptions): UseVoiceScriptureSearchReturn {
  const isSpeechApiSupported = Boolean(getSpeechRecognitionCtor());
  const isAudioCaptureSupported =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  const [config, setConfig] = useState<VoiceAiPublicConfig>(DEFAULT_PUBLIC_CONFIG);
  const [provider, setProviderState] = useState<VoiceProvider>("browser");
  const [captureMode, setCaptureModeState] = useState<VoiceCaptureMode>("hybrid");

  const [autoGoLive, setAutoGoLiveState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_AUTO_GO_LIVE) === "true";
    } catch {
      return false;
    }
  });

  const [allowSingleChapterShorthand, setAllowSingleChapterState] =
    useState<boolean>(() => {
      try {
        const stored = localStorage.getItem(LS_SINGLE_CHAPTER);
        return stored === null ? true : stored === "true";
      } catch {
        return true;
      }
    });

  const [isListening, setIsListening] = useState(false);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [pendingCandidate, setPendingCandidate] =
    useState<ParsedVoiceScriptureRef | null>(null);
  const [lastDetectedRef, setLastDetectedRef] =
    useState<ParsedVoiceScriptureRef | null>(null);
  const [consoleLogs, setConsoleLogs] = useState<VoiceConsoleEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const logSeqRef = useRef(0);
  const appendConsoleLog = useCallback(
    (entry: Omit<VoiceConsoleEntry, "id" | "timestamp">) => {
      logSeqRef.current += 1;
      const item: VoiceConsoleEntry = {
        ...entry,
        id: `vlog_${Date.now()}_${logSeqRef.current}`,
        timestamp: Date.now(),
      };
      setConsoleLogs((prev) => {
        const next = [...prev, item];
        return next.length > MAX_CONSOLE_LOGS
          ? next.slice(next.length - MAX_CONSOLE_LOGS)
          : next;
      });
    },
    [],
  );

  const clearConsoleLogs = useCallback(() => {
    setConsoleLogs([]);
  }, []);

  // Refs for fresh state inside async callbacks
  const onReferenceDetectedRef = useRef(onReferenceDetected);
  onReferenceDetectedRef.current = onReferenceDetected;
  const onListeningChangeRef = useRef(onListeningChange);
  onListeningChangeRef.current = onListeningChange;

  const providerRef = useRef(provider);
  providerRef.current = provider;
  const captureModeRef = useRef(captureMode);
  captureModeRef.current = captureMode;
  const autoGoLiveRef = useRef(autoGoLive);
  autoGoLiveRef.current = autoGoLive;
  const allowSingleChapterRef = useRef(allowSingleChapterShorthand);
  allowSingleChapterRef.current = allowSingleChapterShorthand;

  const shouldBeListeningRef = useRef(false);
  const recognitionRef = useRef<any>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stability debounce & deduplication refs
  const pendingRefTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCanonicalKeyRef = useRef<string | null>(null);
  const lastFiredRef = useRef<{ key: string; ts: number } | null>(null);
  const rollingBufferRef = useRef<string[]>([]);

  // Audio VAD refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechStartedAtRef = useRef<number>(0);
  const lastVoiceDetectedAtRef = useRef<number>(0);
  const isRecordingSpeechRef = useRef<boolean>(false);
  const aiInFlightRef = useRef<boolean>(false);

  const apiBase = import.meta.env.VITE_API_URL || "";

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch(`${apiBase}/api/voice/config`);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.config) {
        setConfig(data.config);
        setProviderState(data.config.activeProvider || "browser");
        setCaptureModeState(data.config.captureMode || "hybrid");
      }
    } catch {
      // Offline or server unavailable; keep defaults
    }
  }, [apiBase]);

  useEffect(() => {
    refreshConfig();
  }, [refreshConfig]);

  // Listen for config updates from Settings modal or other workspace instances
  useEffect(() => {
    const onConfigEvt = (e: Event) => {
      const detail = (e as CustomEvent<VoiceAiPublicConfig>).detail;
      if (detail) {
        setConfig(detail);
        setProviderState(detail.activeProvider);
        setCaptureModeState(detail.captureMode);
      }
    };
    window.addEventListener(VOICE_CONFIG_EVENT, onConfigEvt);
    return () => window.removeEventListener(VOICE_CONFIG_EVENT, onConfigEvt);
  }, []);

  const setAutoGoLive = useCallback((val: boolean) => {
    setAutoGoLiveState(val);
    try {
      localStorage.setItem(LS_AUTO_GO_LIVE, String(val));
    } catch {}
  }, []);

  const setAllowSingleChapterShorthand = useCallback((val: boolean) => {
    setAllowSingleChapterState(val);
    try {
      localStorage.setItem(LS_SINGLE_CHAPTER, String(val));
    } catch {}
  }, []);

  const emitValidatedReference = useCallback(
    (ref: ParsedVoiceScriptureRef) => {
      const now = Date.now();
      if (
        lastFiredRef.current &&
        lastFiredRef.current.key === ref.canonicalKey &&
        now - lastFiredRef.current.ts < DEDUP_COOLDOWN_MS
      ) {
        return;
      }

      lastFiredRef.current = { key: ref.canonicalKey, ts: now };
      setPendingCandidate(null);
      setLastDetectedRef(ref);
      const wentLive = autoGoLiveRef.current;
      appendConsoleLog({
        kind: "detection",
        text: `Detected ${ref.formatted}${ref.version ? ` (${ref.version})` : ""}`,
        provider: providerRef.current,
        reference: ref,
        autoWentLive: wentLive,
        confidence: ref.confidence,
      });
      onReferenceDetectedRef.current(ref, { autoGoLive: wentLive });
    },
    [appendConsoleLog],
  );

  const scheduleOrEmitReference = useCallback(
    (ref: ParsedVoiceScriptureRef, immediate: boolean) => {
      if (immediate) {
        if (pendingRefTimerRef.current) {
          clearTimeout(pendingRefTimerRef.current);
          pendingRefTimerRef.current = null;
        }
        pendingCanonicalKeyRef.current = null;
        setPendingCandidate(null);
        emitValidatedReference(ref);
        return;
      }

      // Interim result: wait STABILITY_DEBOUNCE_MS for the same reference to remain stable
      // (prevents firing "John 3:1" while speaker is still finishing "John 3:16")
      if (pendingCanonicalKeyRef.current === ref.canonicalKey && pendingRefTimerRef.current) {
        return;
      }

      if (pendingRefTimerRef.current) {
        clearTimeout(pendingRefTimerRef.current);
      }
      pendingCanonicalKeyRef.current = ref.canonicalKey;
      setPendingCandidate(ref);
      pendingRefTimerRef.current = setTimeout(() => {
        pendingRefTimerRef.current = null;
        pendingCanonicalKeyRef.current = null;
        setPendingCandidate(null);
        emitValidatedReference(ref);
      }, STABILITY_DEBOUNCE_MS);
    },
    [emitValidatedReference],
  );

  const callVoiceAiAnalyze = useCallback(
    async (payload: {
      provider: VoiceProvider;
      audioBase64?: string;
      mimeType?: string;
      transcript?: string;
      alternatives?: string[];
    }) => {
      if (payload.provider === "browser") return;
      if (aiInFlightRef.current) return;
      aiInFlightRef.current = true;
      setIsAnalyzingAI(true);
      try {
        const res = await fetch(`${apiBase}/api/voice/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          const msg =
            "Backend server needs a restart (`node server.js`) to enable /api/voice/analyze.";
          setError(msg);
          appendConsoleLog({
            kind: "error",
            text: msg,
            provider: payload.provider,
          });
          return;
        }
        const data = await res.json();
        if (!res.ok || data.error) {
          const msg = data.error || `AI analysis failed (${res.status})`;
          setError(msg);
          appendConsoleLog({
            kind: "error",
            text: msg,
            provider: payload.provider,
          });
          return;
        }

        if (data.transcript) {
          setLiveTranscript(data.transcript);
          if (payload.audioBase64) {
            appendConsoleLog({
              kind: "transcript",
              text: data.transcript,
              provider: payload.provider,
            });
          }
        }

        if (data.hasExplicitChapterAndVerse && data.reference) {
          // ALWAYS pass AI output through our strict 66-book canonical bounds validator!
          const validated = validateCanonicalReference(
            {
              ...data.reference,
              source: payload.provider,
            },
            0.78,
          );
          if (validated) {
            setError(null);
            scheduleOrEmitReference(validated, true);
          }
        }
      } catch (err: any) {
        const msg = err?.message || "Failed to reach Voice AI endpoint.";
        setError(msg);
        appendConsoleLog({
          kind: "error",
          text: msg,
          provider: payload.provider,
        });
      } finally {
        aiInFlightRef.current = false;
        setIsAnalyzingAI(false);
      }
    },
    [apiBase, appendConsoleLog, scheduleOrEmitReference],
  );

  const cleanupAllEngines = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (pendingRefTimerRef.current) {
      clearTimeout(pendingRefTimerRef.current);
      pendingRefTimerRef.current = null;
      pendingCanonicalKeyRef.current = null;
    }

    // Stop Web Speech API
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }

    // Stop VAD & MediaRecorder
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    isRecordingSpeechRef.current = false;
    audioChunksRef.current = [];

    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopListening = useCallback(() => {
    const wasListening = shouldBeListeningRef.current;
    shouldBeListeningRef.current = false;
    cleanupAllEngines();
    setInterimTranscript("");
    setPendingCandidate(null);
    setIsListening(false);
    if (wasListening) {
      appendConsoleLog({
        kind: "system",
        text: "Listening stopped.",
        provider: providerRef.current,
      });
    }
    onListeningChangeRef.current?.(false, providerRef.current);
  }, [appendConsoleLog, cleanupAllEngines]);

  // Listen for global "stop all mics" event (e.g. from V2Header mute pill)
  useEffect(() => {
    const handleStopAll = () => {
      if (shouldBeListeningRef.current) {
        stopListening();
      }
    };
    window.addEventListener(VOICE_STOP_ALL_EVENT, handleStopAll);
    return () => window.removeEventListener(VOICE_STOP_ALL_EVENT, handleStopAll);
  }, [stopListening]);

  // Start Web Speech API (used by Browser mode and AI Hybrid mode)
  const startSpeechApiEngine = useCallback(() => {
    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      setError(
        "Browser Speech Recognition is not supported here. Use Chrome/Edge or switch to Gemini/OpenAI Direct Audio mode.",
      );
      shouldBeListeningRef.current = false;
      setIsListening(false);
      onListeningChangeRef.current?.(false, providerRef.current);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      let latestInterim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const isFinal = Boolean(result.isFinal);
        const alternatives: TranscriptAlternative[] = [];
        for (let a = 0; a < result.length; a++) {
          const t = (result[a]?.transcript || "").trim();
          if (t) {
            alternatives.push({
              transcript: t,
              confidence:
                typeof result[a]?.confidence === "number" && result[a].confidence > 0
                  ? result[a].confidence
                  : 0.9,
            });
          }
        }
        if (alternatives.length === 0) continue;

        const primaryText = alternatives[0].transcript;
        if (!isFinal) {
          latestInterim = primaryText;
        }

        // Maintain short rolling window (last 2 utterances) so brief pauses
        // between "Romans chapter 8..." and "...verse 28" still match cleanly.
        const combinedWithPrev =
          rollingBufferRef.current.length > 0
            ? `${rollingBufferRef.current[rollingBufferRef.current.length - 1]} ${primaryText}`
            : primaryText;

        const parseCandidates: TranscriptAlternative[] = [
          ...alternatives,
          ...(combinedWithPrev !== primaryText
            ? [{ transcript: combinedWithPrev, confidence: 0.88 }]
            : []),
        ];

        const parsed = parseVoiceScriptureAlternatives(parseCandidates, {
          allowSingleChapterShorthand: allowSingleChapterRef.current,
          minConfidence: 0.78,
        });

        if (parsed) {
          scheduleOrEmitReference(parsed, isFinal);
        } else if (
          isFinal &&
          providerRef.current !== "browser" &&
          captureModeRef.current === "hybrid" &&
          shouldEscalateTranscriptToAI(combinedWithPrev)
        ) {
          // Escalate ambiguous transcript / self-correction to Gemini or OpenAI
          appendConsoleLog({
            kind: "ai",
            text: `Escalating to ${providerRef.current.toUpperCase()} AI: "${combinedWithPrev}"`,
            provider: providerRef.current,
          });
          callVoiceAiAnalyze({
            provider: providerRef.current,
            transcript: combinedWithPrev,
            alternatives: alternatives.map((a) => a.transcript),
          });
        }

        if (isFinal) {
          rollingBufferRef.current.push(primaryText);
          if (rollingBufferRef.current.length > 2) {
            rollingBufferRef.current.shift();
          }
          setInterimTranscript("");
          setLiveTranscript(primaryText);
          appendConsoleLog({
            kind: "transcript",
            text: primaryText,
            provider: providerRef.current,
            confidence: alternatives[0].confidence,
          });
        }
      }

      if (latestInterim) {
        setInterimTranscript(latestInterim);
        setLiveTranscript(latestInterim);
      }
    };

    recognition.onerror = (event: any) => {
      const code = event?.error;
      if (code === "no-speech" || code === "aborted") {
        return; // Normal silence timeout; onend will auto-restart
      }
      if (code === "not-allowed" || code === "service-not-allowed") {
        setError("Microphone permission denied. Please allow mic access in your browser.");
        shouldBeListeningRef.current = false;
        setIsListening(false);
        onListeningChangeRef.current?.(false, providerRef.current);
        return;
      }
      if (code === "audio-capture") {
        setError("No microphone detected. Please connect a microphone.");
        shouldBeListeningRef.current = false;
        setIsListening(false);
        onListeningChangeRef.current?.(false, providerRef.current);
        return;
      }
      setError(`Voice recognition error: ${code || "unknown"}`);
    };

    recognition.onend = () => {
      if (!shouldBeListeningRef.current) return;
      restartTimerRef.current = setTimeout(() => {
        if (!shouldBeListeningRef.current) return;
        try {
          recognition.start();
        } catch {
          // If start throws, recreate instance cleanly
          cleanupAllEngines();
          if (shouldBeListeningRef.current) {
            startSpeechApiEngine();
          }
        }
      }, 250);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err: any) {
      setError(err?.message || "Could not start voice recognition.");
      shouldBeListeningRef.current = false;
      setIsListening(false);
      onListeningChangeRef.current?.(false, providerRef.current);
    }
  }, [
    appendConsoleLog,
    callVoiceAiAnalyze,
    cleanupAllEngines,
    scheduleOrEmitReference,
  ]);

  // Start VAD-gated Direct Audio capture (for Gemini / OpenAI Audio mode)
  const startAudioVadEngine = useCallback(async () => {
    if (!isAudioCaptureSupported) {
      setError("Microphone audio recording is not supported in this browser.");
      shouldBeListeningRef.current = false;
      setIsListening(false);
      onListeningChangeRef.current?.(false, providerRef.current);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!shouldBeListeningRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const timeDomainData = new Float32Array(analyser.fftSize);
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const startSegmentRecording = () => {
        if (!mediaStreamRef.current || isRecordingSpeechRef.current) return;
        audioChunksRef.current = [];
        const recorder = preferredMime
          ? new MediaRecorder(mediaStreamRef.current, { mimeType: preferredMime })
          : new MediaRecorder(mediaStreamRef.current);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const chunks = audioChunksRef.current;
          audioChunksRef.current = [];
          if (!chunks.length || !shouldBeListeningRef.current) return;
          const mimeType = recorder.mimeType || preferredMime || "audio/webm";
          const blob = new Blob(chunks, { type: mimeType });
          if (blob.size < 1800) return; // Ignore tiny noise clicks
          const base64 = await blobToBase64(blob);
          callVoiceAiAnalyze({
            provider: providerRef.current,
            audioBase64: base64,
            mimeType,
          });
        };

        mediaRecorderRef.current = recorder;
        isRecordingSpeechRef.current = true;
        speechStartedAtRef.current = Date.now();
        recorder.start();
      };

      const stopSegmentRecording = () => {
        if (!isRecordingSpeechRef.current) return;
        isRecordingSpeechRef.current = false;
        const duration = Date.now() - speechStartedAtRef.current;
        const recorder = mediaRecorderRef.current;
        if (recorder && recorder.state !== "inactive") {
          if (duration < VAD_MIN_SPEECH_MS) {
            // Discard very short blips without uploading
            recorder.onstop = null;
          }
          try {
            recorder.stop();
          } catch {}
        }
      };

      vadIntervalRef.current = setInterval(() => {
        if (!shouldBeListeningRef.current) return;
        analyser.getFloatTimeDomainData(timeDomainData);
        let sumSq = 0;
        for (let i = 0; i < timeDomainData.length; i++) {
          sumSq += timeDomainData[i] * timeDomainData[i];
        }
        const rms = Math.sqrt(sumSq / timeDomainData.length);
        setAudioLevel(Math.min(1, rms * 10));

        const now = Date.now();
        if (rms >= VAD_THRESHOLD_RMS) {
          lastVoiceDetectedAtRef.current = now;
          if (!isRecordingSpeechRef.current) {
            startSegmentRecording();
          } else if (now - speechStartedAtRef.current >= VAD_MAX_CHUNK_MS) {
            // Flush chunk and immediately continue if still speaking
            stopSegmentRecording();
            startSegmentRecording();
          }
        } else if (
          isRecordingSpeechRef.current &&
          now - lastVoiceDetectedAtRef.current >= VAD_SILENCE_STOP_MS
        ) {
          stopSegmentRecording();
        }
      }, 100);
    } catch (err: any) {
      setError(
        err?.name === "NotAllowedError"
          ? "Microphone permission denied. Please allow mic access."
          : err?.message || "Failed to access microphone.",
      );
      shouldBeListeningRef.current = false;
      setIsListening(false);
      onListeningChangeRef.current?.(false, providerRef.current);
    }
  }, [callVoiceAiAnalyze, isAudioCaptureSupported]);

  const startListening = useCallback(() => {
    setError(null);
    rollingBufferRef.current = [];

    const activeProv = providerRef.current;
    const activeMode = captureModeRef.current;

    if (activeProv === "gemini" && !config.isGeminiConfigured) {
      setError("Gemini API key not configured. Open Settings → Voice & AI to add it.");
      return;
    }
    if (activeProv === "openai" && !config.isOpenAIConfigured) {
      setError("OpenAI API key not configured. Open Settings → Voice & AI to add it.");
      return;
    }

    cleanupAllEngines();
    shouldBeListeningRef.current = true;
    setInterimTranscript("");
    setPendingCandidate(null);
    setIsListening(true);
    const modeLabel =
      activeProv === "browser"
        ? "Web Speech API"
        : activeMode === "audio"
        ? "Direct Audio VAD"
        : "Hybrid Local + AI";
    appendConsoleLog({
      kind: "system",
      text: `Listening started (${activeProv.toUpperCase()} • ${modeLabel})`,
      provider: activeProv,
    });
    onListeningChangeRef.current?.(true, activeProv);

    if (activeProv !== "browser" && activeMode === "audio") {
      startAudioVadEngine();
    } else {
      startSpeechApiEngine();
    }
  }, [
    appendConsoleLog,
    cleanupAllEngines,
    config.isGeminiConfigured,
    config.isOpenAIConfigured,
    startAudioVadEngine,
    startSpeechApiEngine,
  ]);

  const toggleListening = useCallback(() => {
    if (shouldBeListeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  const setProvider = useCallback(
    async (nextProvider: VoiceProvider) => {
      const wasListening = shouldBeListeningRef.current;
      if (wasListening) {
        stopListening();
      }
      setProviderState(nextProvider);
      providerRef.current = nextProvider;
      setError(null);

      try {
        const res = await fetch(`${apiBase}/api/voice/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activeProvider: nextProvider }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.config) {
            setConfig(data.config);
            broadcastVoiceConfigUpdated(data.config);
          }
        }
      } catch {}
    },
    [apiBase, stopListening],
  );

  const setCaptureMode = useCallback(
    async (nextMode: VoiceCaptureMode) => {
      const wasListening = shouldBeListeningRef.current;
      if (wasListening) {
        stopListening();
      }
      setCaptureModeState(nextMode);
      captureModeRef.current = nextMode;
      setError(null);

      try {
        const res = await fetch(`${apiBase}/api/voice/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ captureMode: nextMode }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.config) {
            setConfig(data.config);
            broadcastVoiceConfigUpdated(data.config);
          }
        }
      } catch {}
    },
    [apiBase, stopListening],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      shouldBeListeningRef.current = false;
      cleanupAllEngines();
    };
  }, [cleanupAllEngines]);

  return {
    isSupported: isSpeechApiSupported || isAudioCaptureSupported,
    isSpeechApiSupported,
    isAudioCaptureSupported,
    isListening,
    isAnalyzingAI,
    provider,
    captureMode,
    autoGoLive,
    allowSingleChapterShorthand,
    config,
    liveTranscript,
    interimTranscript,
    pendingCandidate,
    lastDetectedRef,
    consoleLogs,
    error,
    audioLevel,
    startListening,
    stopListening,
    toggleListening,
    setProvider,
    setCaptureMode,
    setAutoGoLive,
    setAllowSingleChapterShorthand,
    refreshConfig,
    clearError: () => setError(null),
    clearConsoleLogs,
  };
}
