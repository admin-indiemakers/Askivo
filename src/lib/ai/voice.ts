// Speech recognition (STT) and voice synthesis (TTS) helper for Nexus AI
import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";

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

/** Hook for speech-to-text using Browser Web Speech API */
export function useSpeechToText({
  onTranscript,
  onAutoSubmit,
}: {
  onTranscript?: (text: string) => void;
  onAutoSubmit?: (text: string) => void;
}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [selectedLanguage, setSelectedLanguage] = useState("en-IN");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isActiveRef = useRef<boolean>(false);
  const isSupported = typeof window !== "undefined" && Boolean(getSpeechRecognitionConstructor());

  const stopListening = useCallback(() => {
    isActiveRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        /* ignore */
      }
    }
    setIsListening(false);
  }, []);

  const resetTranscript = useCallback(() => {
    isActiveRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        /* ignore */
      }
    }
    setIsListening(false);
    setTranscript("");
  }, []);

  const startListening = useCallback(
    (langOverride?: string) => {
      const SpeechRecognition = getSpeechRecognitionConstructor();
      if (!isSupported || !SpeechRecognition) {
        toast.error("Voice input is not supported in this browser. Please use Chrome or Edge.");
        return;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          /* ignore */
        }
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = langOverride || selectedLanguage;

      let finalSoFar = "";

      recognition.onstart = () => {
        isActiveRef.current = true;
        setIsListening(true);
        setTranscript("");
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        if (!isActiveRef.current) return;
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const res = event.results[i];
          if (!res || !res[0]) continue;
          if (res.isFinal) {
            finalSoFar += res[0].transcript + " ";
          } else {
            interim += res[0].transcript;
          }
        }
        const full = (finalSoFar + interim).trim();
        if (!isActiveRef.current) return;
        setTranscript(full);
        onTranscript?.(full);
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error !== "aborted") {
          console.warn("[Voice] recognition error", event.error);
        }
        if (event.error === "not-allowed") {
          toast.error("Microphone access denied. Please allow microphone permissions.");
        }
        isActiveRef.current = false;
        setIsListening(false);
      };

      recognition.onend = () => {
        isActiveRef.current = false;
        setIsListening(false);
      };

      try {
        isActiveRef.current = true;
        recognition.start();
      } catch (e) {
        console.error("[Voice] start failed", e);
        isActiveRef.current = false;
        setIsListening(false);
      }
    },
    [isSupported, selectedLanguage, onTranscript],
  );

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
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
