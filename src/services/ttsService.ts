export interface TtsSettings {
  rate: number; // 0.6 to 1.6
  pitch: number; // 0.7 to 1.4
  wolofPhoneticAdaptation: boolean;
  voiceURI: string;
}

const STORAGE_KEY = 'keman_tts_settings_v1';

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  rate: 1.0,
  pitch: 1.0,
  wolofPhoneticAdaptation: true,
  voiceURI: '',
};

export function loadTtsSettings(): TtsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TTS_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      rate: typeof parsed.rate === 'number' ? Math.min(1.6, Math.max(0.6, parsed.rate)) : 1.0,
      pitch: typeof parsed.pitch === 'number' ? Math.min(1.4, Math.max(0.7, parsed.pitch)) : 1.0,
      wolofPhoneticAdaptation:
        typeof parsed.wolofPhoneticAdaptation === 'boolean'
          ? parsed.wolofPhoneticAdaptation
          : true,
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
    };
  } catch {
    return DEFAULT_TTS_SETTINGS;
  }
}

export function saveTtsSettings(settings: TtsSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

// Dictionnaire phonétique FR-WO pour prononciation naturelle par un moteur TTS français hors-ligne
const WOLOF_PHONETIC_LEXICON: Array<[RegExp, string]> = [
  [/\bj[aà]mm\s+rekk\b/gi, 'diamm rèk'],
  [/\bj[aà]mm\b/gi, 'diamm'],
  [/\bnanga\s+def\b/gi, 'nannga dèf'],
  [/\bmangi\s+fi\b/gi, 'manngui fi'],
  [/\bwaxtaan\b/gi, 'wakhtaan'],
  [/\bxalaat\b/gi, 'khalaat'],
  [/\bligg[eé]ey\b/gi, 'liguéy'],
  [/\bteranga\b/gi, 'téranga'],
  [/\bmbootaay\b/gi, 'mbootaay'],
  [/\bcosaani\b/gi, 'tchossaani'],
  [/\bg[eë]stu\b/gi, 'gueustou'],
  [/\bndaje\b/gi, 'ndadjé'],
  [/\bkersa\b/gi, 'kèrsa'],
  [/\btassu\b/gi, 'tassou'],
  [/\bmbokk\b/gi, 'mbok'],
  [/\bk[eë]r\b/gi, 'keur'],
  [/\bndaw\b/gi, 'ndaaw'],
  [/ñ/g, 'gn'],
  [/Ñ/g, 'Gn'],
  [/ŋ/g, 'ng'],
  [/Ŋ/g, 'Ng'],
];

export function prepareBilingualSpeechText(
  rawMarkdown: string,
  enableWolofAdaptation: boolean
): string {
  // Strip Markdown formatting & technical markers while keeping natural pauses
  let clean = rawMarkdown
    .replace(/```[\s\S]*?```/g, ' extrait de code. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  if (enableWolofAdaptation) {
    for (const [pattern, replacement] of WOLOF_PHONETIC_LEXICON) {
      clean = clean.replace(pattern, replacement);
    }
  }

  return clean;
}

export function getAvailableFrenchVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  const french = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
  // Prioritize local / offline voices first
  const sorted = [...(french.length > 0 ? french : voices)].sort((a, b) => {
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return sorted;
}

class OfflineTtsController {
  private currentMessageId: string | null = null;
  private listeners = new Set<(activeId: string | null, isPaused: boolean) => void>();

  subscribe(cb: (activeId: string | null, isPaused: boolean) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify(isPaused = false) {
    for (const cb of this.listeners) {
      cb(this.currentMessageId, isPaused);
    }
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  stop(): void {
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
    this.currentMessageId = null;
    this.notify(false);
  }

  togglePause(): void {
    if (!this.isSupported() || !this.currentMessageId) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      this.notify(false);
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      this.notify(true);
    }
  }

  speakMessage(messageId: string, rawText: string, settings: TtsSettings): boolean {
    if (!this.isSupported()) return false;

    if (this.currentMessageId === messageId) {
      this.stop();
      return false;
    }

    this.stop();

    const prepared = prepareBilingualSpeechText(rawText, settings.wolofPhoneticAdaptation);
    if (!prepared) return false;

    const utterance = new SpeechSynthesisUtterance(prepared);
    utterance.lang = 'fr-FR';
    utterance.rate = settings.rate;
    utterance.pitch = settings.pitch;

    const voices = getAvailableFrenchVoices();
    const chosenVoice =
      voices.find((v) => v.voiceURI === settings.voiceURI) ??
      voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('fr')) ??
      voices[0];

    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    this.currentMessageId = messageId;
    this.notify(false);

    utterance.onend = () => {
      if (this.currentMessageId === messageId) {
        this.currentMessageId = null;
        this.notify(false);
      }
    };

    utterance.onerror = () => {
      if (this.currentMessageId === messageId) {
        this.currentMessageId = null;
        this.notify(false);
      }
    };

    window.speechSynthesis.speak(utterance);
    return true;
  }
}

export const ttsController = new OfflineTtsController();
