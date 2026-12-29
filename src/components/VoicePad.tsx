"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import type { Dict } from "@/lib/i18n";
import {
  cleanTranscript,
  configureRecognition,
  fallbackSpeechLang,
  getSpeechRecognition,
  mergeSpoken,
  openListenChain,
  pickBestTranscript,
  readListenMeter,
  resolveSpeechLang,
  type ListenChain,
  type RecognitionLike,
  type SpeechLang,
} from "@/lib/voice/speech";
import { cn } from "@/lib/utils";

interface VoicePadProps {
  dict: Dict;
  locale: "bn" | "en";
  disabled?: boolean;
  /** Full spoken text while listening. */
  onLive: (text: string) => void;
  /** Final text when the user inserts. */
  onInsert: (text: string) => void;
  /** Called when dictation starts. */
  onStart: () => void;
  /** Called when the user cancels. */
  onCancel: () => void;
}

function pickRecorderMime(): string {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const type of types) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export default function VoicePad({
  dict,
  locale,
  disabled,
  onLive,
  onInsert,
  onStart,
  onCancel,
}: VoicePadProps) {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [speechLang, setSpeechLang] = useState<SpeechLang>("auto");
  const [voiceHeard, setVoiceHeard] = useState(false);
  const [liveText, setLiveText] = useState("");
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: 16 }, () => 0.16));
  const [error, setError] = useState<string | null>(null);

  const wantListenRef = useRef(false);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const finalRef = useRef("");
  const interimRef = useRef("");
  const langRef = useRef<SpeechLang>("auto");
  const localeRef = useRef(locale);
  const chainRef = useRef<ListenChain | null>(null);
  const rafRef = useRef<number>(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const whisperRef = useRef(false);
  const continuousRef = useRef(true);
  const audioStartedRef = useRef(false);
  const instantEndsRef = useRef(0);
  const networkRetryRef = useRef(0);
  const onLiveRef = useRef(onLive);

  useEffect(() => {
    langRef.current = speechLang;
  }, [speechLang]);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    onLiveRef.current = onLive;
  }, [onLive]);

  const publishLive = (text: string) => {
    const next = cleanTranscript(text);
    setLiveText(next);
    onLiveRef.current(next);
  };

  const stopMeter = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    chainRef.current?.stop();
    chainRef.current = null;
    setLevels(Array.from({ length: 16 }, () => 0.16));
    setVoiceHeard(false);
  };

  const stopRecognition = () => {
    wantListenRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already be idle.
    }
    recognitionRef.current = null;
    setListening(false);
  };

  const stopAll = () => {
    stopRecognition();
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive")
        recorderRef.current.stop();
    } catch {
      // Recorder may already be idle.
    }
    recorderRef.current = null;
    stopMeter();
  };

  useEffect(() => {
    return () => {
      wantListenRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // Recognition may already be idle.
      }
      chainRef.current?.stop();
    };
  }, []);

  const startMeter = (chain: ListenChain) => {
    const tick = () => {
      const meter = readListenMeter(chain.analyser);
      setLevels(meter.levels);
      if (meter.heard) setVoiceHeard(true);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  };

  const startRecorder = (stream: MediaStream) => {
    if (typeof MediaRecorder === "undefined") return;
    const mime = pickRecorderMime();
    chunksRef.current = [];
    try {
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128000 })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start(200);
      recorderRef.current = recorder;
    } catch {
      recorderRef.current = null;
    }
  };

  const startRecognition = (langOverride?: string) => {
    const Ctor = getSpeechRecognition();
    if (!Ctor) {
      if (!whisperRef.current) setError(dict.voiceUnsupported);
      setListening(false);
      wantListenRef.current = false;
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      // Ignore a stale instance.
    }

    const recognition = new Ctor();
    const lang = langOverride ?? resolveSpeechLang(langRef.current, localeRef.current);
    configureRecognition(recognition, lang, continuousRef.current);
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const chunk = pickBestTranscript(event.results[i], lang);
        if (!chunk.text) continue;
        if (chunk.isFinal) {
          finalRef.current = mergeSpoken(finalRef.current, chunk.text);
        } else {
          interim = mergeSpoken(interim, chunk.text);
        }
      }
      interimRef.current = cleanTranscript(interim);
      publishLive(mergeSpoken(finalRef.current, interimRef.current));
      setVoiceHeard(true);
      setError(null);
      instantEndsRef.current = 0;
      networkRetryRef.current = 0;
    };
    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      audioStartedRef.current = true;
      setListening(true);
      setError(null);
    };
    recognition.onspeechstart = () => setVoiceHeard(true);
    recognition.onsoundstart = () => setVoiceHeard(true);
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      if (event.error === "no-speech" || event.error === "aborted") return;
      if (event.error === "language-not-supported") {
        const next = fallbackSpeechLang(lang);
        if (next && wantListenRef.current) {
          window.setTimeout(() => startRecognition(next), 80);
          return;
        }
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError(dict.voiceMicDenied);
        stopAll();
        return;
      }
      if (event.error === "audio-capture") {
        if (whisperRef.current) return;
        setError(dict.voiceCapture);
        stopAll();
        return;
      }
      if (event.error === "network") {
        networkRetryRef.current += 1;
        if (!whisperRef.current && networkRetryRef.current >= 3) {
          setError(dict.voiceNetwork);
          stopAll();
        }
        return;
      }
      if (!whisperRef.current) {
        setError(dict.voiceError);
        stopAll();
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      if (!wantListenRef.current) {
        setListening(false);
        return;
      }
      if (!audioStartedRef.current) {
        instantEndsRef.current += 1;
        if (instantEndsRef.current >= 2) continuousRef.current = false;
        if (instantEndsRef.current >= 6) {
          setError(dict.voiceError);
          wantListenRef.current = false;
          setListening(false);
          return;
        }
      } else {
        instantEndsRef.current = 0;
      }
      window.setTimeout(() => {
        if (!wantListenRef.current) return;
        startRecognition(lang);
      }, 70);
    };
    recognitionRef.current = recognition;
    wantListenRef.current = true;
    audioStartedRef.current = false;
    try {
      recognition.start();
      setListening(true);
    } catch {
      window.setTimeout(() => {
        if (!wantListenRef.current) return;
        try {
          recognition.start();
          setListening(true);
        } catch {
          if (!whisperRef.current) {
            setError(dict.voiceError);
            stopAll();
          }
        }
      }, 120);
    }
  };

  const start = async () => {
    setError(null);
    setOpen(true);
    setListening(true);
    onStart();
    setVoiceHeard(false);
    setFinishing(false);
    setLiveText("");
    networkRetryRef.current = 0;
    finalRef.current = "";
    interimRef.current = "";
    chunksRef.current = [];
    continuousRef.current = true;
    instantEndsRef.current = 0;

    // No server transcription target is configured; do not delay opening the
    // microphone with a request that cannot enable another recognition path.
    whisperRef.current = false;
    const hasRecognition = Boolean(getSpeechRecognition());
    if (!hasRecognition && !whisperRef.current) {
      setError(dict.voiceUnsupported);
      setListening(false);
      return;
    }

    if (whisperRef.current) {
      try {
        const chain = await openListenChain();
        chainRef.current = chain;
        startMeter(chain);
      } catch {
        setError(dict.voiceCapture);
        setListening(false);
        return;
      }
      const raw = chainRef.current?.raw;
      if (!raw) {
        setError(dict.voiceCapture);
        setListening(false);
        return;
      }
      startRecorder(raw);
      setListening(true);
      return;
    }

    // Start from the button's activation before awaiting mic and meter setup.
    startRecognition();
    try {
      const chain = await openListenChain();
      if (!wantListenRef.current) {
        chain.stop();
        return;
      }
      chainRef.current = chain;
      startMeter(chain);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setError(dict.voiceMicDenied);
        stopAll();
      }
    }
  };

  const blobFromRecorder = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        resolve(
          chunksRef.current.length
            ? new Blob(chunksRef.current, { type: recorder?.mimeType || "audio/webm" })
            : null,
        );
        return;
      }
      recorder.onstop = () => {
        resolve(
          chunksRef.current.length
            ? new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" })
            : null,
        );
      };
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });
  };

  const transcribeBlob = async (blob: Blob): Promise<string> => {
    const form = new FormData();
    form.set("audio", blob, "speech.webm");
    form.set("language", resolveSpeechLang(langRef.current, localeRef.current));
    const response = await fetch("/api/transcribe", { method: "POST", body: form });
    if (!response.ok) return "";
    const payload = (await response.json()) as { text?: string };
    return cleanTranscript(payload.text ?? "");
  };

  const waitForFinal = (): Promise<void> => {
    return new Promise((resolve) => {
      let waited = 0;
      const poll = () => {
        if (waited > 1600) {
          resolve();
          return;
        }
        if (!recognitionRef.current) {
          resolve();
          return;
        }
        waited += 80;
        window.setTimeout(poll, 80);
      };
      waited = 220;
      window.setTimeout(poll, 220);
    });
  };

  const insertAndClose = async () => {
    setFinishing(true);
    wantListenRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already be idle.
    }
    await waitForFinal();
    recognitionRef.current = null;

    let text = mergeSpoken(finalRef.current, interimRef.current);
    if (whisperRef.current) {
      const blob = await blobFromRecorder();
      if (blob) {
        const spoken = await transcribeBlob(blob);
        if (spoken) text = spoken;
      }
    }

    stopAll();
    setOpen(false);
    setFinishing(false);
    setLiveText("");
    if (text) onInsert(text);
    else onCancel();
  };

  const cancel = () => {
    stopAll();
    setOpen(false);
    setFinishing(false);
    setLiveText("");
    finalRef.current = "";
    interimRef.current = "";
    onCancel();
  };

  return (
    <>
      <span className="relative inline-flex shrink-0">
        {open && listening && (
          <>
            <span
              aria-hidden="true"
              className="rike-mic-ring pointer-events-none absolute inset-0 rounded-xl border-2 border-accent/60"
            />
            <span
              aria-hidden="true"
              className="rike-mic-ring pointer-events-none absolute inset-0 rounded-xl border-2 border-accent-2/50"
              style={{ animationDelay: "760ms" }}
            />
          </>
        )}
        <button
          type="button"
          className={cn(
            "icon-btn relative transition-all duration-200",
            open
              ? "bg-gradient-to-br from-accent to-accent-2 text-accent-fg shadow-[0_10px_22px_-12px_color-mix(in_srgb,var(--accent)_90%,transparent)]"
              : listening && "bg-accent-soft text-accent",
          )}
          onClick={() => {
            if (disabled) return;
            if (open) cancel();
            else void start();
          }}
          disabled={disabled}
          aria-label={dict.voiceStart}
          title={dict.voiceStart}
          aria-pressed={listening}
        >
          <Mic size={18} className={cn(listening && "rike-vibe")} />
        </button>
      </span>

      {open && (
        <div
          className="rike-sheet-in absolute inset-x-1 bottom-[calc(100%+0.625rem)] z-40 rounded-[1.6rem] bg-gradient-to-br from-accent/70 via-accent-2/55 to-accent-violet/60 p-[1.5px] shadow-[var(--shadow-panel)] sm:inset-x-2"
          role="dialog"
          aria-label={dict.voiceStart}
        >
          <div className="rike-voice-panel relative overflow-hidden rounded-[calc(1.6rem-1.5px)] p-3 sm:p-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-14 left-1/2 h-28 w-64 -translate-x-1/2 rounded-full bg-accent/25 blur-2xl"
            />

            <div className="relative flex items-center gap-2.5">
              <span
                className={cn(
                  "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-accent-fg shadow-[0_10px_24px_-12px_color-mix(in_srgb,var(--accent)_90%,transparent)] transition-all duration-300",
                  listening
                    ? "bg-gradient-to-br from-accent via-accent to-accent-2"
                    : "bg-gradient-to-br from-border-strong to-subtle",
                )}
              >
                {listening && (
                  <span
                    aria-hidden="true"
                    className="rike-mic-ring absolute inset-0 rounded-full border-2 border-accent/60"
                  />
                )}
                <Mic size={18} className={cn("relative", listening && "rike-vibe")} />
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold tracking-tight text-fg">
                  {finishing
                    ? dict.voiceFinishing
                    : listening
                      ? voiceHeard
                        ? dict.voiceDetected
                        : dict.voiceListening
                      : dict.voiceIdle}
                </p>
                <p className="truncate text-[11px] text-subtle">{dict.voiceHint}</p>
              </div>

              <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-border bg-surface/70 p-0.5 backdrop-blur">
                {(
                  [
                    ["auto", dict.languageAuto],
                    ["bn-BD", dict.languageBangla],
                    ["en-US", dict.languageEnglish],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setSpeechLang(value);
                      langRef.current = value;
                      if (open && !whisperRef.current) {
                        wantListenRef.current = true;
                        window.setTimeout(() => startRecognition(), 80);
                      }
                    }}
                    aria-pressed={speechLang === value}
                    className={cn(
                      "rounded-full px-2 py-1 text-[11px] transition-all duration-200",
                      speechLang === value
                        ? "bg-gradient-to-r from-accent to-accent-2 font-semibold text-accent-fg shadow-sm"
                        : "font-medium text-muted hover:bg-surface-2 hover:text-fg",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="relative mt-3 flex h-11 items-center justify-center gap-[3px] overflow-hidden rounded-xl border border-border/60 bg-gradient-to-r from-accent-soft/50 via-surface/60 to-accent-2/10 px-2"
              aria-hidden="true"
            >
              {levels.map((height, index) => (
                <span
                  key={index}
                  className={cn(
                    "w-[3px] rounded-full bg-gradient-to-t from-accent via-accent-2 to-accent-violet transition-[height] duration-75 sm:w-1",
                    !listening && "opacity-35",
                    voiceHeard &&
                      "shadow-[0_0_8px_-2px_color-mix(in_srgb,var(--accent)_80%,transparent)]",
                  )}
                  style={{ height: `${Math.max(8, Math.round(height * 100))}%` }}
                />
              ))}
            </div>

            {liveText && (
              <p className="relative mt-2 max-h-16 overflow-y-auto rounded-lg bg-surface/70 px-2.5 py-1.5 text-[12px] leading-5 text-fg">
                {liveText}
              </p>
            )}

            {error && (
              <p
                className="rike-pop-in relative mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11px] font-medium text-danger"
                role="alert"
              >
                {error}
              </p>
            )}

            <div className="relative mt-3 flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-subtle">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    listening ? "bg-accent" : "bg-border-strong",
                  )}
                />
                <span className="truncate">
                  {finishing
                    ? dict.voiceFinishing
                    : listening
                      ? dict.voiceListening
                      : dict.voiceIdle}
                </span>
              </span>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={cancel}
                  className="rounded-xl border border-border bg-surface/80 px-3 py-1.5 text-xs font-semibold text-muted transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface-2 hover:text-fg"
                >
                  {dict.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => void insertAndClose()}
                  disabled={finishing}
                  className="rike-cta inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-accent-fg shadow-[var(--shadow-soft)] transition-transform duration-200 hover:-translate-y-0.5 disabled:opacity-60"
                >
                  <Square size={11} fill="currentColor" aria-hidden="true" />
                  {dict.voiceInsert}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
