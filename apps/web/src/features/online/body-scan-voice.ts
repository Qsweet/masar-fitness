"use client";

import type { BodyAssessmentReport } from "@masar/domain";

const VOICE_COOLDOWN_MS = 3200;
const VOICE_RATE = 1.02;
const STORAGE_KEY = "yalla_start_body_scan_v1";

export interface ArabicVoiceDirector {
  speak(text: string, force?: boolean): void;
  stop(): void;
}

function hasSpeechSupport(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function createArabicVoiceDirector(isEnabled: () => boolean): ArabicVoiceDirector {
  let lastSpokenAt = 0;
  let lastText = "";

  return {
    speak(text: string, force = false) {
      if (!isEnabled() || !hasSpeechSupport()) return;
      const elapsed = Date.now() - lastSpokenAt;
      const throttled = !force && (elapsed < VOICE_COOLDOWN_MS / 2 || (text === lastText && elapsed < VOICE_COOLDOWN_MS));
      if (throttled) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "ar-SA";
        utterance.rate = VOICE_RATE;
        window.speechSynthesis.speak(utterance);
        lastSpokenAt = Date.now();
        lastText = text;
      } catch {
        // ignore speech synthesis restrictions
      }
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
