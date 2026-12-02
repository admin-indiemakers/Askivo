// Speech recognition (STT) and voice synthesis (TTS) helper for Nexus AI
import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { transcribeClip } from "@/components/nexus/transcribe";

export interface VoiceLanguage {
  code: string;
  name: string;
  sarvamCode: string;
}

export const SUPPORTED_VOICE_LANGUAGES: VoiceLanguage[] = [
  { code: "en-IN", name: "English (India)", sarvamCode: "en-IN" },
  { code: "en-US", name: "English (US)", sarvamCode: "en-IN" },
  { code: "ml-IN", name: "Malayalam (മലയാളം)", sarvamCode: "ml-IN" },
  { code: "hi-IN", name: "Hindi (हिन्दी)", sarvamCode: "hi-IN" },
  { code: "ta-IN", name: "Tamil (தமிழ்)", sarvamCode: "ta-IN" },
  { code: "te-IN", name: "Telugu (తెలుగు)", sarvamCode: "te-IN" },
  { code: "kn-IN", name: "Kannada (ಕನ್ನಡ)", sarvamCode: "kn-IN" },
  { code: "bn-IN", name: "Bengali (বাংলা)", sarvamCode: "bn-IN" },
];

/** Regex to strip all emojis and pictographs so speech synthesizers don't say "waving hand", "smile", etc. */
const EMOJI_REGEX = /[\p{Extended_Pictographic}\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu;

/**
 * Prepares a concise, conversational spoken summary from markdown text.
 * Strips code blocks, emojis, and replaces verbose tables with a natural spoken prompt.
 */
export function cleanTextForSpeech(raw: string): string {
  if (!raw) return "";

  let text = raw;

  // 1. Remove code blocks
  text = text.replace(/```[\s\S]*?```/g, "");

  // 2. Detect and replace markdown tables with a natural conversational sentence
  const hasTable =
    /\|[^\n]+\|\n\s*\|?\s*[-:]+[-| :]*\|\n/g.test(text) ||
    /\|.*\|.*\|/g.test(text) ||
    text.includes("|---");
  if (hasTable) {
    text = text.replace(
      /(?:^|\n)\s*\|[^\n]+\|\s*(?:\n\s*\|[^\n]+\|\s*)+/g,
      "\nI have provided the table above, so you can check it out.\n",
    );
  }

  // 3. Remove inline code, links, markdown symbols, and strip emojis
  text = text
    .replace(/`([^`]+)`/g, "$1") // inline code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // link text
    .replace(/[#*_~>|]/g, "") // markdown formatting symbols
    .replace(EMOJI_REGEX, "") // strip all emojis (prevents "waving hand", "sparkles", etc.)
    .trim();

  // 4. Clean up lists and bullet lines
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const bulletLines: string[] = [];
  const normalLines: string[] = [];

  for (const line of lines) {
    if (/^[-•*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      bulletLines.push(line.replace(/^[-•*]\s+/, "").replace(/^\d+\.\s+/, ""));
    } else {
      normalLines.push(line);
    }
  }

  // If there are many bullet points, keep only the first 2-3 to keep spoken summary small and punchy
  let spokenContent = "";
  if (bulletLines.length > 3) {
    const briefBullets = bulletLines.slice(0, 2).join(", ");
    spokenContent =
      normalLines.join(". ") +
      (normalLines.length > 0 ? ". " : "") +
      `Here are the key points: ${briefBullets}. You can review the rest above.`;
  } else if (bulletLines.length > 0) {
    spokenContent =
      normalLines.join(". ") +
      (normalLines.length > 0 ? ". " : "") +
      bulletLines.join(". ");
  } else {
    spokenContent = normalLines.join(". ");
  }

  // 5. Final polish: replace multiple spaces/dots, keep pacing smooth
  let clean = spokenContent
    .replace(/\s+/g, " ")
    .replace(/\.{2,}/g, ".")
    .replace(/\s*([,.;?!])\s*/g, "$1 ")
    .trim();

  // If the text is still excessively long (> 280 chars), take the first 2 clear sentences
  if (clean.length > 280) {
    const sentences = clean.match(/[^.!?]+[.!?]+/g);
    if (sentences && sentences.length >= 2) {
      clean = sentences.slice(0, 2).join(" ").trim() + " You can check the rest in the chat.";
    }
  }

  return clean;
}

/** Priority list of natural, realistic female voice name patterns */
const PREFERRED_FEMALE_VOICES = [
  "aria online (natural)",
  "jenny online (natural)",
  "neerja online (natural)",
  "ava online (natural)",
  "emma online (natural)",
  "ana online (natural)",
  "google uk english female",
  "google us english",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "tessa",
  "serena",
  "microsoft zira",
  "microsoft heera",
  "microsoft veena",
  "zira",
  "heera",
  "veena",
  "female",
  "woman",
];

const MALE_VOICE_HINTS = ["david", "mark", "george", "ravi", "guy", "male", "boy", "man", "richard", "james"];

export function pickFemaleVoice(voices: SpeechSynthesisVoice[], lang?: string): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const langPrefix = lang ? lang.slice(0, 2).toLowerCase() : "";

  // 1. Search for preferred natural female voices matching target language
  if (langPrefix) {
    const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
    for (const hint of PREFERRED_FEMALE_VOICES) {
      const match = langVoices.find((v) => v.name.toLowerCase().includes(hint));
      if (match) return match;
    }
  }

  // 2. Next, search all English voices for preferred natural female voices
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  for (const hint of PREFERRED_FEMALE_VOICES) {
    const match = enVoices.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }

  // 3. Search any available voice across all languages for female hints
  for (const hint of PREFERRED_FEMALE_VOICES) {
    const match = voices.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }

  // 4. Exclude known male voices among English voices
  const nonMale = enVoices.filter((v) => {
    const name = v.name.toLowerCase();
    return !MALE_VOICE_HINTS.some((m) => name.includes(m));
  });
  if (nonMale.length > 0 && nonMale[0]) return nonMale[0];

  return enVoices[0] ?? voices[0] ?? null;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

interface WindowWithSpeechRecognition {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const win = window as unknown as WindowWithSpeechRecognition;
  return win.SpeechRecognition || win.webkitSpeechRecognition;
}

/** Hook for speech-to-text using Browser Web Speech API with MediaRecorder + /api/stt fallback */
export function useSpeechToText({
  onTranscript,
  onAutoSubmit: _onAutoSubmit,
  workspaceId,
}: {
  onTranscript?: (text: string) => void;
  onAutoSubmit?: (text: string) => void;
  workspaceId?: string;
}) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [selectedLanguage, setSelectedLanguage] = useState("en-IN");
  const [voiceMode, setVoiceMode] = useState<"webspeech" | "recorder" | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const sttAbortRef = useRef<AbortController | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const isActiveRef = useRef<boolean>(false);
  const modeRef = useRef<"webspeech" | "recorder" | null>(null);
  const fallbackAttemptedRef = useRef<boolean>(false);
  const finalSoFarRef = useRef<string>("");

  const hasWebSpeech =
    typeof window !== "undefined" && Boolean(getSpeechRecognitionConstructor());
  const hasMediaRecorder =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";
  const isSupported = hasWebSpeech || hasMediaRecorder;

  const cleanupMediaStream = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    isActiveRef.current = false;
    if (modeRef.current === "recorder" && mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        cleanupMediaStream();
      }
      setIsListening(false);
      return;
    }
    modeRef.current = null;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        try {
          recognitionRef.current.abort();
        } catch {
          /* ignore */
        }
      }
    }
    setIsListening(false);
  }, [cleanupMediaStream]);

  const resetTranscript = useCallback(() => {
    isActiveRef.current = false;
    modeRef.current = null;
    if (sttAbortRef.current) {
      sttAbortRef.current.abort();
      sttAbortRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        /* ignore */
      }
    }
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        /* ignore */
      }
      mediaRecorderRef.current = null;
    }
    cleanupMediaStream();
    audioChunksRef.current = [];
    setIsListening(false);
    setIsTranscribing(false);
    setTranscript("");
  }, [cleanupMediaStream]);

  const startMediaRecorder = useCallback(async () => {
    if (!hasMediaRecorder) {
      toast.error("Voice recording is not supported in this browser.");
      isActiveRef.current = false;
      setIsListening(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      setVoiceMode("recorder");

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!isActiveRef.current) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = ((data[i] ?? 128) - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            setMicLevel(Math.min(1, rms * 6));
            meterRafRef.current = requestAnimationFrame(tick);
          };
          meterRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        /* non-fatal if audio meter fails */
      }

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      modeRef.current = "recorder";

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        cleanupMediaStream();
        mediaRecorderRef.current = null;
        modeRef.current = null;
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (chunks.length === 0) {
          setIsListening(false);
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 400) {
          setIsListening(false);
          return;
        }
        const ctrl = new AbortController();
        sttAbortRef.current = ctrl;
        setIsTranscribing(true);
        try {
          const text = await transcribeClip(blob, ctrl.signal, workspaceId);
          if (text) {
            setTranscript(text);
            onTranscriptRef.current?.(text);
          } else {
            toast.info("Could not catch any speech. Please try again.");
          }
        } catch (err) {
          if ((err as Error)?.name !== "AbortError") {
            toast.error((err as Error)?.message || "Voice transcription failed.");
          }
        } finally {
          sttAbortRef.current = null;
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setIsListening(true);
      setTranscript("");
    } catch (err) {
      console.error("[Voice] MediaRecorder start failed", err);
      toast.error("Microphone access denied or unavailable.");
      isActiveRef.current = false;
      modeRef.current = null;
      setIsListening(false);
      cleanupMediaStream();
    }
  }, [hasMediaRecorder, cleanupMediaStream, workspaceId]);

  const startListening = useCallback(
    (langOverride?: string) => {
      if (!isSupported) {
        toast.error("Voice input is not supported in this browser.");
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          /* ignore */
        }
      }

      fallbackAttemptedRef.current = false;
      isActiveRef.current = true;
      finalSoFarRef.current = "";
      setTranscript("");

      const SpeechRecognition = getSpeechRecognitionConstructor();
      if (!SpeechRecognition) {
        void startMediaRecorder();
        return;
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      modeRef.current = "webspeech";
      setVoiceMode("webspeech");
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = langOverride || selectedLanguage;

      let shouldFallbackToRecorder = false;

      recognition.onstart = () => {
        if (!isActiveRef.current) return;
        setIsListening(true);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        if (!isActiveRef.current) return;
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const res = event.results[i];
          if (!res || !res[0]) continue;
          if (res.isFinal) {
            finalSoFarRef.current += res[0].transcript + " ";
          } else {
            interim += res[0].transcript;
          }
        }
        const full = (finalSoFarRef.current + interim).trim();
        if (!isActiveRef.current || !full) return;
        setTranscript(full);
        onTranscriptRef.current?.(full);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === "aborted") return;
        if (event.error === "no-speech") {
          // Keep listening on silence; onend will restart if still active
          return;
        }
        console.warn("[Voice] recognition error", event.error);

        if (
          (event.error === "network" || event.error === "service-not-allowed") &&
          hasMediaRecorder &&
          !fallbackAttemptedRef.current
        ) {
          fallbackAttemptedRef.current = true;
          shouldFallbackToRecorder = true;
          return;
        }

        if (event.error === "not-allowed") {
          toast.error("Microphone access denied. Please allow microphone permissions.");
        } else if (event.error === "audio-capture") {
          toast.error("No microphone detected or microphone is in use.");
        } else {
          toast.error(`Voice recognition error: ${event.error}`);
        }
        isActiveRef.current = false;
        modeRef.current = null;
        setIsListening(false);
      };

      recognition.onend = () => {
        if (shouldFallbackToRecorder && isActiveRef.current) {
          shouldFallbackToRecorder = false;
          void startMediaRecorder();
          return;
        }
        if (isActiveRef.current && modeRef.current === "webspeech") {
          // Browser stopped after a pause; keep session alive while active
          try {
            recognition.start();
            return;
          } catch {
            /* fall through to stop */
          }
        }
        isActiveRef.current = false;
        modeRef.current = null;
        setIsListening(false);
      };

      try {
        setIsListening(true);
        recognition.start();
      } catch (e) {
        console.error("[Voice] start failed", e);
        if (hasMediaRecorder) {
          void startMediaRecorder();
        } else {
          isActiveRef.current = false;
          modeRef.current = null;
          setIsListening(false);
        }
      }
    },
    [isSupported, selectedLanguage, hasMediaRecorder, startMediaRecorder],
  );

  const toggleListening = useCallback(() => {
    if (isTranscribing) return;
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, isTranscribing, startListening, stopListening]);

  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      modeRef.current = null;
      if (sttAbortRef.current) sttAbortRef.current.abort();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          /* ignore */
        }
      }
      if (mediaRecorderRef.current) {
        try {
          mediaRecorderRef.current.ondataavailable = null;
          mediaRecorderRef.current.onstop = null;
          if (mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
        } catch {
          /* ignore */
        }
      }
      cleanupMediaStream();
    };
  }, [cleanupMediaStream]);

  return {
    isSupported,
    isListening,
    isTranscribing,
    voiceMode,
    micLevel,
    transcript,
    selectedLanguage,
    setSelectedLanguage,
    startListening,
    stopListening,
    resetTranscript,
    toggleListening,
  };
}

/** Hook for text-to-speech */
export function useTextToSpeech() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [currentSpeakingId, setCurrentSpeakingId] = useState<string | null>(null);
  const [autoPlay, setAutoPlay] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("nexus_ai_voice_autoplay") === "true";
  });

  const toggleAutoPlay = () => {
    setAutoPlay((prev) => {
      const next = !prev;
      localStorage.setItem("nexus_ai_voice_autoplay", String(next));
      return next;
    });
  };

  const stop = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setCurrentSpeakingId(null);
  }, []);

  const speak = useCallback(
    (text: string, messageId?: string, lang = "en-IN") => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        toast.error("Text to speech is not supported in this browser.");
        return;
      }

      stop();
      const clean = cleanTextForSpeech(text);
      if (!clean) return;

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = lang || "en-US";
      // Natural, fluent pacing (1.0 rate) and bright energetic pitch (1.05)
      utterance.rate = 1.0;
      utterance.pitch = 1.05;
      utterance.volume = 1.0;

      // Select natural, realistic female voice
      const voices = window.speechSynthesis.getVoices();
      const femaleVoice = pickFemaleVoice(voices, lang);
      if (femaleVoice) {
        utterance.voice = femaleVoice;
      }

      utterance.onstart = () => {
        setIsSpeaking(true);
        if (messageId) setCurrentSpeakingId(messageId);
      };

      utterance.onend = () => {
        setIsSpeaking(false);
        setCurrentSpeakingId(null);
      };

      utterance.onerror = () => {
        setIsSpeaking(false);
        setCurrentSpeakingId(null);
      };

      window.speechSynthesis.speak(utterance);
    },
    [stop],
  );

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const preload = () => {
      window.speechSynthesis.getVoices();
    };
    preload();
    window.speechSynthesis.addEventListener("voiceschanged", preload);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", preload);
      window.speechSynthesis.cancel();
    };
  }, []);

  return {
    isSpeaking,
    currentSpeakingId,
    autoPlay,
    toggleAutoPlay,
    speak,
    stop,
  };
}
