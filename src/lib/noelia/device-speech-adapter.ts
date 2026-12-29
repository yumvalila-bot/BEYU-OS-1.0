import type { SpeechInputProvider, SpeechOutputProvider, VoiceProfile } from "@/lib/noelia/voice-architecture";

type ProcessingMode = "verified-local" | "may-use-network" | "unknown";
type PermissionStateSummary = "granted" | "denied" | "prompt" | "unknown";
type Platform = "android" | "ios" | "windows" | "macos" | "linux" | "unknown";
type BrowserFamily = "chromium" | "webkit" | "gecko" | "unknown";

export interface DeviceSpeechCapabilities {
  platform: Platform;
  deviceClass: "mobile" | "desktop" | "unknown";
  browser: {
    family: BrowserFamily;
    speechRecognition: boolean;
    speechSynthesis: boolean;
    mediaCaptureApi: boolean;
    mediaRecorder: boolean;
    audioPlayback: boolean;
  };
  recognition: {
    available: boolean;
    processing: ProcessingMode;
    offline: "verified" | "unverified" | "unavailable";
    languages: string[];
  };
  synthesis: {
    available: boolean;
    processing: ProcessingMode;
    languages: string[];
    voiceCount: number;
  };
  audio: {
    input: "unknown" | "available" | "unavailable";
    output: "unknown" | "available" | "unavailable";
    microphonePermission: PermissionStateSummary;
  };
}

export interface DeviceSpeechEnvironment {
  navigator: Navigator;
  window: Window;
}

type RecognitionError = { error?: string; message?: string };
type RecognitionResult = { isFinal: boolean; [index: number]: { transcript: string } };
type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: RecognitionError) => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionConstructor = new () => RecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

type SpeechSynthesisLike = Pick<SpeechSynthesis, "cancel" | "getVoices" | "speak" | "speaking" | "pending" | "paused" | "pause" | "resume">;
type SpeechUtteranceConstructor = new (text?: string) => SpeechSynthesisUtterance;
type SpeechWindowWithTts = Window & {
  speechSynthesis?: SpeechSynthesisLike;
  SpeechSynthesisUtterance?: SpeechUtteranceConstructor;
  HTMLAudioElement?: new () => HTMLAudioElement;
  MediaRecorder?: new (stream: MediaStream, options?: MediaRecorderOptions) => MediaRecorder;
};

const emptyCapabilities = (): DeviceSpeechCapabilities => ({
  platform: "unknown",
  deviceClass: "unknown",
  browser: { family: "unknown", speechRecognition: false, speechSynthesis: false, mediaCaptureApi: false, mediaRecorder: false, audioPlayback: false },
  recognition: { available: false, processing: "unknown", offline: "unavailable", languages: [] },
  synthesis: { available: false, processing: "unknown", languages: [], voiceCount: 0 },
  audio: { input: "unknown", output: "unknown", microphonePermission: "unknown" },
});

function detectBrowserFamily(userAgent: string): BrowserFamily {
  if (/firefox|fxios/i.test(userAgent)) return "gecko";
  if (/edg|opr|chrome|chromium|crios|samsungbrowser/i.test(userAgent)) return "chromium";
  if (/safari|samsungbrowser/i.test(userAgent)) return "webkit";
  return "unknown";
}

function detectPlatform(navigator: Navigator): Platform {
  const ua = navigator.userAgent ?? "";
  const platform = navigator.platform ?? "";
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/i.test(platform) && navigator.maxTouchPoints > 1)) return "ios";
  if (/win/i.test(platform) || /windows/i.test(ua)) return "windows";
  if (/mac/i.test(platform) || /macintosh/i.test(ua)) return "macos";
  if (/linux|x11/i.test(platform) || /linux/i.test(ua)) return "linux";
  return "unknown";
}

function normalizeLanguage(tag: string): string | null {
  const trimmed = tag.trim();
  if (!trimmed || trimmed.length > 35 || !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(trimmed)) return null;
  return trimmed;
}

function readSystemVoices(synthesis?: SpeechSynthesisLike): SpeechSynthesisVoice[] {
  try { return synthesis?.getVoices() ?? []; }
  catch { return []; }
}

/**
 * Browser/device capability inventory. It reads feature availability only:
 * no device identifiers, serials, stable fingerprint, device enumeration,
 * microphone prompt, recording, or permission grant is performed here.
 * Browser SpeechRecognition processing is deliberately reported as unknown.
 */
export class DeviceCapabilityRegistry {
  constructor(private readonly environment?: DeviceSpeechEnvironment) {}

  async detect(): Promise<DeviceSpeechCapabilities> {
    const env = this.environment ?? (typeof window !== "undefined" && typeof navigator !== "undefined" ? { window, navigator } : undefined);
    if (!env) return emptyCapabilities();

    const speechWindow = env.window as SpeechWindow & SpeechWindowWithTts;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    const synthesis = speechWindow.speechSynthesis;
    const voices = readSystemVoices(synthesis);
    let microphonePermission: PermissionStateSummary = "unknown";
    try {
      const permission = await env.navigator.permissions?.query({ name: "microphone" as PermissionName });
      if (permission) microphonePermission = permission.state;
    } catch {
      // Permission querying is optional and must never trigger a permission prompt.
    }

    const languages = [...new Set(voices.map((voice) => normalizeLanguage(voice.lang)).filter((tag): tag is string => tag !== null))];
    const speechRecognition = typeof Recognition === "function";
    const speechSynthesis = typeof synthesis !== "undefined" && typeof speechWindow.SpeechSynthesisUtterance === "function";
    const mediaCaptureApi = typeof env.navigator.mediaDevices?.getUserMedia === "function";
    const audioPlayback = typeof speechWindow.HTMLAudioElement === "function";
    const platform = detectPlatform(env.navigator);
    const mobile = platform === "android" || platform === "ios";

    return {
      platform,
      deviceClass: platform === "unknown" ? "unknown" : mobile ? "mobile" : "desktop",
      browser: { family: detectBrowserFamily(env.navigator.userAgent ?? ""), speechRecognition, speechSynthesis, mediaCaptureApi, mediaRecorder: typeof speechWindow.MediaRecorder === "function", audioPlayback },
      recognition: {
        available: speechRecognition,
        processing: "unknown",
        // Standard browser APIs do not reliably expose or prove offline behavior.
        offline: speechRecognition ? "unverified" : "unavailable",
        languages: [],
      },
      synthesis: {
        available: speechSynthesis,
        processing: "unknown",
        languages,
        voiceCount: voices.length,
      },
      audio: {
        input: mediaCaptureApi ? "unknown" : "unavailable",
        output: audioPlayback ? "available" : "unavailable",
        microphonePermission,
      },
    };
  }
}

export interface SpeechRoutingDecision {
  allowed: boolean;
  provider: "device-native" | "self-hosted" | "text-only";
  reason: string;
  processing: ProcessingMode;
}

/** No automatic fallback to self-hosted or paid services is performed. */
export function resolveSpeechInputRoute(input: {
  deviceRecognitionAvailable: boolean;
  offlineVerified: boolean;
  userInitiated: boolean;
  consentToPotentialNetworkProcessing: boolean;
  selfHostedProviderApproved: boolean;
}): SpeechRoutingDecision {
  if (!input.userInitiated) return { allowed: false, provider: "text-only", reason: "Voice input requires an explicit user action.", processing: "unknown" };
  if (input.deviceRecognitionAvailable && input.offlineVerified) {
    return { allowed: true, provider: "device-native", reason: "Verified local device recognition is available.", processing: "verified-local" };
  }
  if (input.deviceRecognitionAvailable && input.consentToPotentialNetworkProcessing) {
    return { allowed: true, provider: "device-native", reason: "Browser recognition may use network processing; user consent was given for this session.", processing: "may-use-network" };
  }
  if (input.selfHostedProviderApproved) {
    return { allowed: true, provider: "self-hosted", reason: "An approved self-hosted provider is available.", processing: "unknown" };
  }
  return { allowed: false, provider: "text-only", reason: input.deviceRecognitionAvailable
    ? "Browser speech processing is not verified offline; use text or explicitly consent for this session."
    : "No approved speech-recognition provider is available; use text input.", processing: "unknown" };
}

interface BrowserRecognitionOptions {
  consentToPotentialNetworkProcessing: boolean;
  language?: string;
  environment?: DeviceSpeechEnvironment;
  onEnded?: () => void;
  onError?: (reason: string) => void;
}

/** Browser Web Speech recognition adapter. Call start only from an explicit user gesture. */
export class BrowserSpeechInputProvider implements SpeechInputProvider {
  private recognition: RecognitionLike | null = null;
  private transcript = "";
  private active = false;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveStartup: ((result: { status: "STARTED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }) => void) | null = null;
  private readonly environment?: DeviceSpeechEnvironment;

  constructor(private readonly options: BrowserRecognitionOptions) {
    this.environment = options.environment;
  }

  async startRecording(): Promise<{ status: "STARTED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }> {
    if (!this.options.consentToPotentialNetworkProcessing) {
      return { status: "UNAVAILABLE", message: "Explicit consent is required because browser recognition may process audio over a network." };
    }
    const env = this.environment ?? (typeof window !== "undefined" ? { window, navigator } : undefined);
    if (!env) return { status: "UNAVAILABLE", message: "Browser speech recognition is unavailable in this environment." };
    const speechWindow = env.window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) return { status: "UNAVAILABLE", message: "This browser does not expose SpeechRecognition. Use text input instead." };
    const language = normalizeLanguage(this.options.language ?? "en-US");
    if (!language) return { status: "UNAVAILABLE", message: "The selected recognition language tag is invalid. No substitute language was selected." };
    if (this.active) return { status: "STARTED", message: "Speech recognition is already active." };

    this.transcript = "";
    let recognition: RecognitionLike;
    try { recognition = new Recognition(); }
    catch { return { status: "UNAVAILABLE", message: "Speech recognition could not initialize. You can continue by typing." }; }
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result?.isFinal) this.transcript += result[0]?.transcript ?? "";
      }
    };
    recognition.onerror = (event) => {
      this.active = false;
      this.options.onError?.(event.error ?? "recognition-error");
    };
    recognition.onend = () => {
      const wasActive = this.active;
      this.active = false;
      if (wasActive) this.options.onEnded?.();
    };
    this.recognition = recognition;

    return new Promise((resolve) => {
      let settled = false;
      const settle = (result: { status: "STARTED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }) => {
        if (settled) return;
        settled = true;
        if (this.startupTimer) clearTimeout(this.startupTimer);
        this.startupTimer = null;
        this.resolveStartup = null;
        resolve(result);
      };
      this.resolveStartup = settle;
      this.startupTimer = setTimeout(() => {
        try { recognition.abort(); } catch { /* Permission prompt or service already ended. */ }
        this.recognition = null;
        settle({ status: "UNAVAILABLE", message: "Speech recognition did not start. Text input remains available." });
      }, 8000);
      recognition.onstart = () => {
        if (settled) return;
        this.active = true;
        settle({ status: "STARTED", message: "Listening. Browser speech processing may use network services; cancel any time." });
      };
      const priorError = recognition.onerror;
      recognition.onerror = (event) => {
        priorError?.(event);
        if (settled) return;
        this.recognition = null;
        settle({ status: "UNAVAILABLE", message: event.error === "not-allowed"
          ? "Microphone permission was denied. You can continue by typing."
          : "Speech recognition could not start. You can continue by typing." });
      };
      try {
        // This is reached synchronously from the user-click handler before the
        // first await. The browser/OS owns its permission prompt and indicator.
        recognition.start();
      } catch {
        this.recognition = null;
        settle({ status: "UNAVAILABLE", message: "Speech recognition could not start. You can continue by typing." });
      }
    });
  }

  async stopRecording(): Promise<{ status: "COMPLETED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string; text?: string }> {
    const recognition = this.recognition;
    if (!recognition) return { status: "NOT_CONFIGURED", message: "No speech recognition session is active." };
    if (this.active) {
      try { recognition.stop(); } catch { /* A concurrent OS stop is already terminal. */ }
      await new Promise<void>((resolve) => {
        const original = recognition.onend;
        const timer = setTimeout(resolve, 1500);
        recognition.onend = () => { clearTimeout(timer); original?.(); resolve(); };
      });
    }
    this.active = false;
    this.recognition = null;
    const text = this.transcript.trim();
    this.transcript = "";
    return text
      ? { status: "COMPLETED", message: "Transcript is ready for your review; it has not been submitted.", text }
      : { status: "COMPLETED", message: "No final speech was recognized. You can type your request." };
  }

  async cancelRecording(): Promise<void> {
    try { this.recognition?.abort(); } catch { /* Ignore OS/browser teardown races. */ }
    this.resolveStartup?.({ status: "UNAVAILABLE", message: "Voice input cancelled before recognition started." });
    if (this.startupTimer) clearTimeout(this.startupTimer);
    this.startupTimer = null;
    this.resolveStartup = null;
    this.recognition = null;
    this.transcript = "";
    this.active = false;
  }

  stream(): Promise<{ status: "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }> {
    return Promise.resolve({ status: "UNAVAILABLE", message: "Streaming recognition is not implemented by this adapter." });
  }

  dispose(): void { void this.cancelRecording(); }
  getCapabilities() {
    // Recognition language support is not exposed reliably by this API.
    return { streamingSupported: false, languagesSupported: [], realTimeSupported: false };
  }
}

/** Browser SpeechSynthesis adapter. It selects only a compatible installed
 * system voice; installed voices may themselves rely on remote services. */
export class BrowserSpeechOutputProvider implements SpeechOutputProvider {
  constructor(private readonly environment?: DeviceSpeechEnvironment) {}

  private getRuntime() {
    const env = this.environment ?? (typeof window !== "undefined" ? { window, navigator } : undefined);
    if (!env) return null;
    const speechWindow = env.window as SpeechWindowWithTts;
    const synthesis = speechWindow.speechSynthesis;
    const Utterance = speechWindow.SpeechSynthesisUtterance;
    return synthesis && Utterance ? { synthesis, Utterance } : null;
  }

  async speak(text: string, profile: VoiceProfile): Promise<{ status: "COMPLETED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }> {
    const runtime = this.getRuntime();
    if (!runtime) return { status: "UNAVAILABLE", message: "Device speech synthesis is unavailable; the text response remains available." };
    if (!text.trim()) return { status: "UNAVAILABLE", message: "There is no response text to speak." };
    let utterance: SpeechSynthesisUtterance;
    try { utterance = new runtime.Utterance(text); }
    catch { return { status: "UNAVAILABLE", message: "A speech utterance could not be prepared; the text response remains available." }; }
    const voices = readSystemVoices(runtime.synthesis);
    const requestedCandidate = profile.voice_id && profile.voice_id !== "noelia-original-compatible"
      ? voices.find((voice) => voice.name === profile.voice_id || voice.voiceURI === profile.voice_id)
      : undefined;
    const language = normalizeLanguage(profile.language);
    if (!language) return { status: "UNAVAILABLE", message: "The requested TTS language tag is invalid; text remains available and no substitute language was selected." };
    const matchesLanguage = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase() === language.toLowerCase()
      || voice.lang.split("-")[0]?.toLowerCase() === language.split("-")[0]?.toLowerCase();
    const requested = requestedCandidate && matchesLanguage(requestedCandidate) ? requestedCandidate : undefined;
    const compatible = voices.find((voice) => voice.lang.toLowerCase() === language.toLowerCase())
      ?? voices.find((voice) => voice.lang.split("-")[0]?.toLowerCase() === language.split("-")[0]?.toLowerCase());
    if (!requested && voices.length > 0 && !compatible) {
      return { status: "UNAVAILABLE", message: `No installed system voice advertises ${language}; text remains available and no other language was substituted.` };
    }
    if (requested) utterance.voice = requested;
    else if (compatible) utterance.voice = compatible;
    else return { status: "UNAVAILABLE", message: `No system voice language could be verified for ${language}; text remains available.` };
    utterance.lang = language;
    utterance.rate = Math.min(2, Math.max(0.5, profile.speaking_rate ?? 0.96));
    utterance.pitch = Math.min(2, Math.max(0, profile.pitch ?? 1.02));
    utterance.volume = Math.min(1, Math.max(0, profile.volume ?? 1));

    return new Promise((resolve) => {
      utterance.onend = () => resolve({ status: "COMPLETED", message: compatible || requested
        ? "Spoken using an installed compatible system voice; this is not a claim of identical NOELIA voice quality."
        : "Spoken using the system default voice; the NOELIA voice design may sound different." });
      utterance.onerror = () => resolve({ status: "UNAVAILABLE", message: "Speech playback failed; the text response remains available." });
      try { runtime.synthesis.speak(utterance); }
      catch { resolve({ status: "UNAVAILABLE", message: "Speech playback could not start; the text response remains available." }); }
    });
  }

  async stream(): Promise<{ status: "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }> {
    return { status: "UNAVAILABLE", message: "Streaming synthesis is not implemented by this adapter." };
  }

  async stop(): Promise<{ status: "COMPLETED" | "NOT_CONFIGURED" | "UNAVAILABLE"; message: string }> {
    const runtime = this.getRuntime();
    if (!runtime) return { status: "UNAVAILABLE", message: "Device speech synthesis is unavailable." };
    runtime.synthesis.cancel();
    return { status: "COMPLETED", message: "Device speech playback cancelled." };
  }

  dispose(): void { void this.stop(); }
  getCapabilities() {
    const runtime = this.getRuntime();
    const voices = readSystemVoices(runtime?.synthesis);
    return {
      languagesSupported: [...new Set(voices.map((voice) => normalizeLanguage(voice.lang)).filter((tag): tag is string => tag !== null))],
      voicesAvailable: voices.length,
      streamingSupported: false,
      interruptionSupported: Boolean(runtime),
    };
  }
}

export const NOELIA_ORIGINAL_DEVICE_PROFILE: VoiceProfile = {
  voice_id: "noelia-original-compatible",
  language: "en-US",
  gender: "feminine",
  speaking_rate: 0.96,
  pitch: 1.02,
  use_case: "conversational",
};
