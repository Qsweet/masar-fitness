"use client";

import type { BodyAssessmentReport, OnlineGender } from "@masar/domain";

const VOICE_COOLDOWN_MS = 3200;
const HALF_DIVISOR = 2;
const CANCEL_SETTLE_MS = 35;
const VOICE_RATE = 0.96;
const MALE_PITCH = 0.92;
const FEMALE_PITCH = 1.02;
const STORAGE_KEY = "yalla_start_body_scan_v1";

const MALE_VOICE_HINTS = ["hamed", "naayf", "maged", "tarik", "bassel", "hamdan", "omar"];
const FEMALE_VOICE_HINTS = ["zariyah", "laila", "mariam", "fatima", "salma", "amina"];

export interface ArabicVoiceDirector {
  unlock(): void;
  speak(text: string, force?: boolean): void;
  stop(): void;
}

function hasSpeechSupport(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function pickBestSaudiVoice(gender: OnlineGender): SpeechSynthesisVoice | null {
  if (!hasSpeechSupport()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const hints = gender === "female" ? FEMALE_VOICE_HINTS : MALE_VOICE_HINTS;
  const saudi = voices.filter((v) => v.lang.toLowerCase().startsWith("ar-sa"));
  const arabic = voices.filter((v) => v.lang.toLowerCase().startsWith("ar"));

  const preferredSaudi = saudi.find((v) => hints.some((h) => v.name.toLowerCase().includes(h)));
  if (preferredSaudi) return preferredSaudi;
  if (saudi[0]) return saudi[0];

  const preferredAr = arabic.find((v) => hints.some((h) => v.name.toLowerCase().includes(h)));
  return preferredAr ?? arabic[0] ?? null;
}

function buildUtterance(
  text: string,
  gender: OnlineGender,
  voice: SpeechSynthesisVoice | null,
): SpeechSynthesisUtterance {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ar-SA";
  utterance.rate = VOICE_RATE;
  utterance.pitch = gender === "female" ? FEMALE_PITCH : MALE_PITCH;
  utterance.volume = 1;
  if (voice) utterance.voice = voice;
  return utterance;
}

function speakWithSettle(
  synth: SpeechSynthesis,
  utterance: SpeechSynthesisUtterance,
  setTimer: (t: ReturnType<typeof setTimeout> | null) => void,
): void {
  if (synth.speaking || synth.pending) {
    synth.cancel();
    setTimer(
      setTimeout(() => {
        setTimer(null);
        try {
          synth.speak(utterance);
        } catch {
          // ignore browser speech synthesis restrictions
        }
      }, CANCEL_SETTLE_MS),
    );
  } else {
    synth.speak(utterance);
  }
}

function primeSpeechChannel(): void {
  try {
    const synth = window.speechSynthesis;
    synth.resume();
    if (!synth.speaking && !synth.pending) {
      const primer = new SpeechSynthesisUtterance(" ");
      primer.lang = "ar-SA";
      primer.volume = 0;
      synth.speak(primer);
    }
  } catch {
    // ignore
  }
}

export function createArabicVoiceDirector(
  isEnabled: () => boolean,
  gender: OnlineGender = "male",
): ArabicVoiceDirector {
  let lastSpokenAt = 0;
  let lastText = "";
  let cachedVoice: SpeechSynthesisVoice | null = pickBestSaudiVoice(gender);
  let speakTimer: ReturnType<typeof setTimeout> | null = null;
  const onVoicesChanged = () => {
    cachedVoice = pickBestSaudiVoice(gender);
  };
  if (hasSpeechSupport()) window.speechSynthesis.addEventListener("voiceschanged", onVoicesChanged);

  const clearTimer = () => {
    if (speakTimer !== null) {
      clearTimeout(speakTimer);
      speakTimer = null;
    }
  };

  const say = (text: string) => {
    try {
      clearTimer();
      const chosen = cachedVoice ?? pickBestSaudiVoice(gender);
      if (chosen) cachedVoice = chosen;
      lastSpokenAt = Date.now();
      lastText = text;
      speakWithSettle(window.speechSynthesis, buildUtterance(text, gender, chosen), (t) => {
        speakTimer = t;
      });
    } catch {
      // ignore browser speech synthesis restrictions
    }
  };

  return {
    unlock() {
      if (!hasSpeechSupport()) return;
      cachedVoice = pickBestSaudiVoice(gender);
      primeSpeechChannel();
    },
    speak(text: string, force = false) {
      if (!isEnabled() || !hasSpeechSupport() || !text.trim()) return;
      const elapsed = Date.now() - lastSpokenAt;
      if (
        !force &&
        (elapsed < VOICE_COOLDOWN_MS / HALF_DIVISOR ||
          (text === lastText && elapsed < VOICE_COOLDOWN_MS))
      ) {
        return;
      }
      say(text);
    },
    stop() {
      clearTimer();
      if (!hasSpeechSupport()) return;
      try {
        window.speechSynthesis.removeEventListener("voiceschanged", onVoicesChanged);
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    },
  };
}

export function saveBodyAssessmentLocally(report: BodyAssessmentReport): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(report));
  } catch {
    // ignore storage quota
  }
}

export function clearSavedBodyAssessment(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // التخزين غير متاح: لا شيء محفوظ
  }
}

export function loadSavedBodyAssessment(): BodyAssessmentReport | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BodyAssessmentReport;
  } catch {
    return null;
  }
}
