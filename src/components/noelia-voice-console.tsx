"use client";

/**
 * NOELIA VOICE CONSOLE — the visible surface of the shared multimodal
 * interaction layer.
 *
 * Behaviour (feature-flagged with NEXT_PUBLIC_NOELIA_VOICE_UI):
 *   - Visible microphone status and phase at all times (never hidden).
 *   - "Hey NOELIA" wake phrase before every turn unless the user explicitly
 *     enables continuous conversation (default OFF).
 *   - Energy VAD drives the level meter and barge-in: talking while NOELIA
 *     speaks interrupts the speech through the shared session state machine.
 *   - Chained Mode A: capture → browser STT → /api/v1/ai/noelia/multimodal
 *     (guarded + HIVE) → answer → browser TTS.
 *   - Text fallback always available; STT/provider failures surface as
 *     UNAVAILABLE with an explicit recovery control.
 *   - No data retention: audio frames live in the analyser loop only; the
 *     transcript is sent once, as UNTRUSTED_DATA, to the governed surface.
 *
 * All state transitions come from NoeliaVoiceSession (src/lib/noelia/
 * voice/session.ts) — the same engine the unit tests drive. This component
 * only adapts browser APIs to that engine.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  NoeliaVoiceSession,
  type MicStatus,
  type VoicePhase,
  type VoiceSessionEvent,
} from "@/lib/noelia/voice/session";
import { createTurnAssembler, type TurnAssembler } from "@/lib/noelia/voice/turn-assembler";

const FLAG = process.env.NEXT_PUBLIC_NOELIA_VOICE_UI === "1";

type PhaseTone = "off" | "idle" | "active" | "busy" | "warn";

const PHASE_LABEL: Record<VoicePhase, string> = {
  OFFLINE: "Voice offline",
  IDLE: "Idle — say “Hey NOELIA”",
  LISTENING: "Listening…",
  AWAITING_TRANSCRIPT: "Transcribing…",
  THINKING: "Thinking…",
  SPEAKING: "Speaking — interrupt by talking",
  UNAVAILABLE: "Voice unavailable — use text",
};

const PHASE_TONE: Record<VoicePhase, PhaseTone> = {
  OFFLINE: "off",
  IDLE: "idle",
  LISTENING: "active",
  AWAITING_TRANSCRIPT: "busy",
  THINKING: "busy",
  SPEAKING: "active",
  UNAVAILABLE: "warn",
};

const TONE_CLASS: Record<PhaseTone, string> = {
  off: "bg-slate-500",
  idle: "bg-slate-400",
  active: "bg-emerald-500",
  busy: "bg-amber-500",
  warn: "bg-rose-500",
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function NoeliaVoiceConsole() {
  const [mic, setMic] = useState<MicStatus>("OFF");
  const [phase, setPhase] = useState<VoicePhase>("OFFLINE");
  const [level, setLevel] = useState(0);
  const [language, setLanguage] = useState<"en" | "sw">("en");
  const [continuous, setContinuous] = useState(false);
  const [partial, setPartial] = useState("");
  const [exchange, setExchange] = useState<Array<{ role: "you" | "noelia"; text: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const sessionRef = useRef<NoeliaVoiceSession | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);
  const speakingRef = useRef(false);
  /** Holds an endpointed-but-possibly-unfinished thought between recognition
   *  cycles — a pause mid-sentence is not the end of the sentence. */
  const assemblerRef = useRef<TurnAssembler | null>(null);

  const sync = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    setMic(session.micStatus());
    setPhase(session.getState().phase);
  }, []);

  const submitQuestion = useCallback(async (question: string, modality: "VOICE" | "TEXT") => {
    const session = sessionRef.current;
    setError(null);
    setExchange((prev) => [...prev, { role: "you", text: question }]);
    try {
      const res = await fetch("/api/v1/ai/noelia/multimodal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          transcript: question,
          modality,
          language,
          microphoneGranted: modality === "TEXT" ? true : session?.micStatus() === "ACTIVE",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { answer?: { headline?: string; narrative?: string } };
        error?: { code?: string; message?: string };
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error?.message ?? `Request failed (${res.status}).`);
      }
      const answer = [json.data?.answer?.headline, json.data?.answer?.narrative]
        .filter(Boolean)
        .join(" — ");
      const text = answer || "The governed runtime returned no narrative for this request.";
      setExchange((prev) => [...prev, { role: "noelia", text }]);
      // Chained Mode A: TTS of the governed answer, then back to listening.
      if (session && modality === "VOICE" && "speechSynthesis" in window) {
        session.speak(text);
        sync();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = language === "sw" ? "sw-KE" : "en-GB";
        utterance.onend = () => {
          session.speechEnded();
          sync();
        };
        utterance.onerror = () => {
          session.speechEnded();
          sync();
        };
        speakingRef.current = true;
        window.speechSynthesis.speak(utterance);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "The request could not be completed.";
      setError(message);
      if (session) {
        session.failProvider("PROVIDER_UNAVAILABLE");
        sync();
      }
    }
  }, [language, sync]);

  /* Wire session events once. */
  useEffect(() => {
    const session = new NoeliaVoiceSession();
    sessionRef.current = session;
    const off = session.on((event: VoiceSessionEvent) => {
      if (event.type === "PHASE_CHANGED" || event.type === "MIC_STATUS") sync();
      if (event.type === "WAKE_DETECTED") setError(null);
      if (event.type === "SUBMIT") void submitQuestion(event.question, "VOICE");
      if (event.type === "FALLBACK_TEXT") {
        setError("Voice processing failed — the text input below stays available.");
        sync();
      }
      if (event.type === "INTERRUPT" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        speakingRef.current = false;
      }
    });
    return () => {
      off();
      session.dispose();
      sessionRef.current = null;
    };
  }, [submitQuestion, sync]);

  const stopEverything = useCallback(() => {
    const recognition = recognitionRef.current;
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        /* already stopped */
      }
      recognitionRef.current = null;
    }
    // Standing down throws away any half-held thought — it must never
    // surface as the opening of the next conversation.
    assemblerRef.current?.cancel();
    assemblerRef.current = null;
    cancelAnimationFrame(rafRef.current);
    analyserRef.current = null;
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    speakingRef.current = false;
    sessionRef.current?.setMicStatus("OFF");
    sync();
  }, [sync]);

  const startVoice = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || starting) return;
    setStarting(true);
    setError(null);
    session.setMicStatus("REQUESTING");
    sync();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      session.setMicStatus("ACTIVE");
      sync();

      const buf = new Float32Array(analyser.fftSize);
      const tick = () => {
        const active = analyserRef.current;
        if (!active || !sessionRef.current) return;
        active.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        sessionRef.current.pushVadFrame(rms, performance.now());
        setLevel(sessionRef.current.meter().level);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      const Recognition = getSpeechRecognition();
      if (Recognition) {
        // Endpointed segments are NOT turns yet — the assembler decides when
        // the thought is finished (pause mid-sentence ≠ end of sentence).
        const assembler = createTurnAssembler({
          emit: (utterance) => {
            sessionRef.current?.onTranscript({ text: utterance, final: true, language, delivery: "snapshot" });
            setPartial("");
          },
          partial: (held) => setPartial(held),
        });
        assemblerRef.current = assembler;
        const recognition = new Recognition();
        recognition.lang = language === "sw" ? "sw-KE" : "en-GB";
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.onresult = (event: unknown) => {
          const e = event as {
            results: Array<{ isFinal: boolean; 0?: { transcript?: string } }>;
          };
          let text = "";
          let final = false;
          for (let i = 0; i < e.results.length; i++) {
            const result = e.results[i];
            text += result[0]?.transcript ?? "";
            if (result.isFinal) final = true;
          }
          if (final) {
            // Wake detection runs immediately on the snapshot — reacting to
            // "Hey NOELIA" only after a hold window would feel dead — while
            // turn assembly decides when the words form a complete thought.
            sessionRef.current?.onTranscript({ text, final: false, language, delivery: "snapshot" });
            assembler.feed(text);
            setPartial(assembler.held());
          } else {
            // Cumulative interim: snapshot delivery replaces, never appends.
            setPartial(text);
            sessionRef.current?.onTranscript({ text, final: false, language, delivery: "snapshot" });
          }
        };
        recognition.onerror = (event: unknown) => {
          const e = event as { error?: string };
          if (e.error === "not-allowed" || e.error === "service-not-allowed") {
            sessionRef.current?.setMicStatus("DENIED");
            setError("Microphone access denied — voice input is unavailable.");
          } else if (e.error !== "no-speech" && e.error !== "aborted") {
            sessionRef.current?.failTranscript("STT_UNAVAILABLE");
          }
          sync();
        };
        recognition.onend = () => {
          // Browser STT engines stop silently; restart while the mic is live.
          if (sessionRef.current?.micStatus() === "ACTIVE" && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              /* restarting during a result callback; next loop retries */
            }
          }
        };
        recognitionRef.current = recognition;
        recognition.start();
      } else {
        setError("This browser has no speech recognition — the text fallback below is active.");
      }
    } catch (err) {
      const denied = err instanceof DOMException && err.name === "NotAllowedError";
      sessionRef.current?.setMicStatus(denied ? "DENIED" : "ERROR");
      setError(denied ? "Microphone access denied — voice input is unavailable." : "No microphone available.");
    } finally {
      setStarting(false);
      sync();
    }
  }, [language, starting, sync]);

  useEffect(() => stopEverything, [stopEverything]);

  const toggleMic = () => {
    if (mic === "ACTIVE") stopEverything();
    else void startVoice();
  };

  const toggleContinuous = () => {
    const next = !continuous;
    setContinuous(next);
    sessionRef.current?.setContinuous(next);
    sync();
  };

  const recover = () => {
    sessionRef.current?.recover();
    setError(null);
    sync();
  };

  if (!FLAG) return null;

  // Derived from state (never from a ref during render).
  const listening = phase === "LISTENING" || phase === "AWAITING_TRANSCRIPT";

  return (
    <section
      className="rounded-xl border border-slate-700/60 bg-slate-950/60 p-4 text-slate-100"
      aria-label="NOELIA voice console"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${TONE_CLASS[PHASE_TONE[phase]]}`}
            aria-hidden="true"
          />
          <span className="text-sm font-medium text-slate-200">{PHASE_LABEL[phase]}</span>
          <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">
            mic {mic.toLowerCase()}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <label className="flex items-center gap-1">
            <span>Lang</span>
            <select
              className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-slate-200"
              value={language}
              onChange={(event) => setLanguage(event.target.value === "sw" ? "sw" : "en")}
            >
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-1" title="Continuous conversation is off by default">
            <input type="checkbox" checked={continuous} onChange={toggleContinuous} />
            <span>Continuous</span>
          </label>
        </div>
      </header>

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={toggleMic}
          disabled={starting || phase === "UNAVAILABLE"}
          className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
            mic === "ACTIVE"
              ? "bg-rose-600 hover:bg-rose-500"
              : "bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50"
          }`}
        >
          {mic === "ACTIVE" ? "Stop microphone" : "Start microphone"}
        </button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
          <div
            className="h-full rounded-full bg-emerald-400 transition-[width] duration-100"
            style={{ width: `${Math.round(level * 100)}%` }}
          />
        </div>
        {phase === "UNAVAILABLE" && (
          <button
            type="button"
            onClick={recover}
            className="rounded border border-amber-500/60 px-2 py-1 text-xs text-amber-300 hover:bg-amber-500/10"
          >
            Recover voice
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-slate-400">
        Wake phrase: <span className="text-slate-200">“Hey NOELIA”</span>
        {listening && partial ? (
          <span className="ml-2 text-slate-300">· hearing: “{partial}”</span>
        ) : null}
        {" · "}talk over NOELIA to interrupt.
      </p>

      {error && (
        <p className="mt-2 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs text-rose-300" role="alert">
          {error}
        </p>
      )}

      <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
        {exchange.map((entry, index) => (
          <p
            key={`${entry.role}-${index}`}
            className={`rounded px-2 py-1 text-sm ${
              entry.role === "you"
                ? "bg-slate-800/80 text-slate-200"
                : "bg-emerald-950/60 text-emerald-100"
            }`}
          >
            <span className="mr-1 text-[10px] uppercase tracking-wide text-slate-400">{entry.role}</span>
            {entry.text}
          </p>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const input = form.elements.namedItem("fallback") as HTMLInputElement;
          const text = input.value.trim();
          if (text.length < 3) return;
          input.value = "";
          void submitQuestion(text, "TEXT");
        }}
      >
        <input
          name="fallback"
          type="text"
          placeholder="Text fallback — ask NOELIA anything"
          className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none"
          autoComplete="off"
        />
        <button
          type="submit"
          className="rounded bg-slate-800 px-3 py-2 text-sm text-slate-200 hover:bg-slate-700"
        >
          Send
        </button>
      </form>
    </section>
  );
}
