/**
 * Reading the final answer and each question aloud with this computer's own voice (#72).
 * Local only: a voice the webview reports as on this computer (`localService`), never one it
 * may fetch over the network, and never a cloud voice. Where no such voice matches the
 * language, nothing is spoken and the answer stays on screen as today.
 */
export interface AnswerSpeaker {
  /** True when a local voice is reading; `onEnd` runs when it finishes or is stopped. */
  speak(text: string, lang: string, onEnd: () => void): boolean;
  stop(): void;
}

/** The part of a speech voice this uses, so tests can stand in for it. */
export interface SpeechVoice {
  lang: string;
  localService: boolean;
  default?: boolean;
}

/** The part of an utterance this uses. */
export interface SpeechUtterance {
  text: string;
  lang: string;
  voice: SpeechVoice | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

/** The part of the webview's speech synthesis this uses, so tests can stand in for it. */
export interface SpeechSynth {
  speak(utterance: SpeechUtterance): void;
  cancel(): void;
  getVoices(): SpeechVoice[];
}

/** The local voice for a language: an exact tag first, then the same language, the default among equals. */
export function localVoice(voices: SpeechVoice[], lang: string): SpeechVoice | null {
  const wanted = lang.toLowerCase().replace("_", "-");
  const local = voices.filter((voice) => voice.localService);
  const tag = (voice: SpeechVoice): string => voice.lang.toLowerCase().replace("_", "-");
  const exact = local.filter((voice) => tag(voice) === wanted);
  const same = local.filter((voice) => tag(voice).split("-")[0] === wanted.split("-")[0]);
  const pool = exact.length > 0 ? exact : same;
  return pool.find((voice) => voice.default) ?? pool[0] ?? null;
}

export function systemSpeaker(
  synth: SpeechSynth | undefined = (globalThis as { speechSynthesis?: SpeechSynth }).speechSynthesis,
  utterance: (text: string) => SpeechUtterance = (text) => new SpeechSynthesisUtterance(text) as unknown as SpeechUtterance,
): AnswerSpeaker {
  return {
    speak(text, lang, onEnd) {
      const words = text.trim();
      if (synth === undefined || words === "") return false;
      const voice = localVoice(synth.getVoices(), lang);
      if (voice === null) return false; // no voice on this computer for it: stay silent rather than go online
      synth.cancel(); // a newer answer or question replaces what is being read
      const said = utterance(words);
      said.lang = lang;
      said.voice = voice;
      said.onend = onEnd;
      said.onerror = onEnd;
      synth.speak(said);
      return true;
    },
    stop() {
      synth?.cancel();
    },
  };
}
