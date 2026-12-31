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
  addEventListener?(type: "voiceschanged", listener: () => void): void;
  removeEventListener?(type: "voiceschanged", listener: () => void): void;
}

/** The language of a text, by script first and common words after; `fallback` when unsure. */
export function detectLanguage(text: string, fallback: string): string {
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af]/.test(text)) return "ko";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh-CN";
  if (/[\u0400-\u04ff]/.test(text)) return "ru";
  if (/[\u0600-\u06ff]/.test(text)) return "ar";
  const words = new Set(text.toLowerCase().match(/[a-zà-ÿ]+/g) ?? []);
  const common: Record<string, string[]> = {
    de: ["der","die","das","und","ist","nicht","ein","eine","wurde","bericht"],
    fr: ["le","la","les","et","est","une","des","rapport","terminé"],
    es: ["el","la","los","las","una","informe","terminado"],
    pt: ["o","a","os","as","uma","relatório","concluído"],
    it: ["il","lo","gli","una","rapporto","completato"],
    nl: ["het","een","van","rapport","klaar"],
    sv: ["och","det","en","rapporten","klar"],
    tr: ["bir","ve","rapor","tamamlandı"],
    id: ["yang","dan","laporan","selesai"],
  };
  let best = fallback, score = 1;
  for (const [lang, list] of Object.entries(common)) {
    const hits = list.filter((w) => words.has(w)).length;
    if (hits > score) { best = lang; score = hits; }
  }
  return best;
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
  // macOS WebKit lists no voices on the first call: load them from startup, not at the first answer.
  let voices = synth?.getVoices() ?? [];
  const refresh = (): void => { voices = synth?.getVoices() ?? voices; };
  synth?.addEventListener?.("voiceschanged", refresh);
  let pending: (() => void) | null = null;
  const start = (words: string, lang: string, onEnd: () => void): boolean => {
    if (synth === undefined) return false;
    refresh();
    const voice = localVoice(voices, lang);
    if (voice === null) return false;
    synth.cancel();
    const said = utterance(words);
    said.lang = lang;
    said.voice = voice;
    said.onend = onEnd;
    said.onerror = onEnd;
    synth.speak(said);
    return true;
  };
  return {
    speak(text, lang, onEnd) {
      const words = text.trim();
      if (synth === undefined || words === "") return false;
      refresh();
      if (voices.length > 0) return start(words, lang, onEnd);
      if (synth.addEventListener === undefined) return false;
      // Voices not loaded yet: wait for them once, then read (or stay silent if none matches).
      const wait = (): void => {
        synth.removeEventListener?.("voiceschanged", wait);
        if (pending === wait) pending = null;
        if (!start(words, lang, onEnd)) onEnd();
      };
      pending = wait;
      synth.addEventListener("voiceschanged", wait);
      return true;
    },
    stop() {
      if (pending !== null) { synth?.removeEventListener?.("voiceschanged", pending); pending = null; }
      synth?.cancel();
    },
  };
}
