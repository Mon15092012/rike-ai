export type SpeechLang = "auto" | "bn-BD" | "en-US";

export interface SpeechChunk {
  text: string;
  isFinal: boolean;
  confidence: number;
}

interface RecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: { transcript: string; confidence: number };
}

interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<RecognitionResultLike>;
}

interface RecognitionErrorLike {
  error: string;
}

export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  quality?: string;
  unspokenPunctuation?: boolean;
  start: (audioTrack?: MediaStreamTrack) => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: RecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onsoundstart: (() => void) | null;
}

type RecognitionCtor = new () => RecognitionLike;

export interface ListenChain {
  raw: MediaStream;
  track: MediaStreamTrack;
  analyser: AnalyserNode;
  context: AudioContext;
  stop: () => void;
}

export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
  sampleRate: { ideal: 48000 },
};

export function getSpeechRecognition(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function resolveSpeechLang(pref: SpeechLang, locale: "bn" | "en"): string {
  if (pref === "bn-BD" || pref === "en-US") return pref;
  return locale === "bn" ? "bn-BD" : "en-US";
}

export function fallbackSpeechLang(lang: string): string | null {
  if (lang === "bn-BD") return "bn-IN";
  if (lang === "bn-IN") return "bn";
  return null;
}

export function configureRecognition(
  recognition: RecognitionLike,
  lang: string,
  continuous: boolean,
): void {
  recognition.lang = lang;
  recognition.continuous = continuous;
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;
  // Chrome 150 defaults quality to "command", which drops free dictation.
  recognition.quality = "dictation";
  recognition.unspokenPunctuation = true;
}

function scriptBias(text: string, lang: string): number {
  const bangla = (text.match(/[\u0980-\u09FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (lang.startsWith("bn")) return bangla * 4 + latin;
  if (lang.startsWith("en")) return latin * 4 + bangla;
  return bangla + latin;
}

function scoreTranscript(text: string, confidence: number, lang: string): number {
  const trimmed = text.trim();
  const letters = (trimmed.match(/[\u0980-\u09FFa-zA-Z]/g) ?? []).length;
  return letters * 2 + trimmed.length + (confidence || 0) * 8 + scriptBias(trimmed, lang);
}

export function pickBestTranscript(result: RecognitionResultLike, lang = ""): SpeechChunk {
  let best = result[0] ?? { transcript: "", confidence: 0 };
  let bestScore = scoreTranscript(best.transcript, best.confidence || 0, lang);
  for (let i = 1; i < result.length; i += 1) {
    const alt = result[i];
    if (!alt) continue;
    const score = scoreTranscript(alt.transcript, alt.confidence || 0, lang);
    if (score > bestScore) {
      best = alt;
      bestScore = score;
    }
  }
  return {
    text: best.transcript.replace(/\s+/g, " ").trim(),
    isFinal: result.isFinal,
    confidence: best.confidence || 0,
  };
}

export function cleanTranscript(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?।])/g, "$1")
    .replace(/([।!?]){2,}/g, "$1")
    .trim();
}

export function mergeSpoken(base: string, next: string): string {
  const head = cleanTranscript(base);
  const tail = cleanTranscript(next);
  if (!tail) return head;
  if (!head) return tail;
  if (head.endsWith(tail)) return head;
  const headWords = head.split(" ");
  const tailWords = tail.split(" ");
  const max = Math.min(6, headWords.length, tailWords.length);
  for (let size = max; size >= 1; size -= 1) {
    const left = headWords.slice(-size).join(" ").toLowerCase();
    const right = tailWords.slice(0, size).join(" ").toLowerCase();
    if (left === right) {
      return cleanTranscript(`${head} ${tailWords.slice(size).join(" ")}`);
    }
  }
  return cleanTranscript(`${head} ${tail}`);
}

export async function openListenChain(): Promise<ListenChain> {
  const raw = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
  const context = new AudioContext();
  if (context.state === "suspended") await context.resume();

  const source = context.createMediaStreamSource(raw);
  const highpass = context.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 85;
  highpass.Q.value = 0.7;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -32;
  compressor.knee.value = 20;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.002;
  compressor.release.value = 0.16;

  const gain = context.createGain();
  gain.gain.value = 1.55;

  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.52;

  const dest = context.createMediaStreamDestination();
  source.connect(highpass);
  highpass.connect(compressor);
  compressor.connect(gain);
  gain.connect(analyser);
  gain.connect(dest);

  const track = dest.stream.getAudioTracks()[0];
  if (!track) {
    raw.getTracks().forEach((item) => item.stop());
    void context.close().catch(() => undefined);
    throw new Error("No processed audio track");
  }

  return {
    raw,
    track,
    analyser,
    context,
    stop() {
      raw.getTracks().forEach((item) => item.stop());
      dest.stream.getTracks().forEach((item) => item.stop());
      void context.close().catch(() => undefined);
    },
  };
}

export function readListenMeter(analyser: AnalyserNode): { levels: number[]; heard: boolean } {
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const wave = new Uint8Array(analyser.fftSize);
  analyser.getByteFrequencyData(bins);
  analyser.getByteTimeDomainData(wave);

  let sum = 0;
  for (let i = 0; i < wave.length; i += 1) {
    const value = ((wave[i] ?? 128) - 128) / 128;
    sum += value * value;
  }
  const rms = Math.sqrt(sum / wave.length);
  const levels = Array.from({ length: 16 }, (_, index) => {
    const value = bins[index + 1] ?? 0;
    return Math.max(0.12, Math.min(1, value / 140 + rms * 1.8));
  });
  const peak = levels.reduce((max, value) => Math.max(max, value), 0);
  return { levels, heard: rms > 0.028 || peak > 0.24 };
}
