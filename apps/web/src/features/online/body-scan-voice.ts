"use client";

import type { BodyAssessmentReport, OnlineGender } from "@masar/domain";

const VOICE_COOLDOWN_MS = 3200;
const HALF_DIVISOR = 2;
const VOICE_RATE = 0.98;
const MALE_PITCH = 0.94;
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

export function createArabicVoiceDirector(
  isEnabled: () => boolean,
  gender: OnlineGender = "male",
): ArabicVoiceDirector {
  let lastSpokenAt = 0;
  let lastText = "";

  const say = (text: string) => {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ar-SA";
      utterance.rate = VOICE_RATE;
      utterance.pitch = gender === "female" ? FEMALE_PITCH : MALE_PITCH;
      utterance.volume = 1;
      const chosen = pickBestSaudiVoice(gender);
      if (chosen) utterance.voice = chosen;
      window.speechSynthesis.speak(utterance);
      lastSpokenAt = Date.now();
      lastText = text;
    } catch {
      // ignore browser speech synthesis restrictions
    }
  };

  return {
    unlock() {
      if (!hasSpeechSupport()) return;
      // Warm up voice list & unlock audio channel inside user gesture
      window.speechSynthesis.getVoices();
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    },
    speak(text: string, force = false) {
      if (!isEnabled() || !hasSpeechSupport() || !text.trim()) return;
      const elapsed = Date.now() - lastSpokenAt;
      const throttled =
        !force &&
        (elapsed < VOICE_COOLDOWN_MS / HALF_DIVISOR ||
          (text === lastText && elapsed < VOICE_COOLDOWN_MS));
      if (throttled) return;
      say(text);
    },
    stop() {
      if (!hasSpeechSupport()) return;
      try {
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
