import { describe, expect, it, vi } from "vitest";
import {
  BrowserSpeechInputProvider,
  BrowserSpeechOutputProvider,
  DeviceCapabilityRegistry,
  resolveSpeechInputRoute,
  type DeviceSpeechEnvironment,
} from "@/lib/noelia/device-speech-adapter";

class FakeRecognition {
  lang = "";
  interimResults = false;
  continuous = false;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null = null;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn(() => setTimeout(() => this.onend?.(), 0));
  abort = vi.fn(() => this.onend?.());
}

function environment(overrides: Record<string, unknown> = {}): DeviceSpeechEnvironment {
  const nav = {
    userAgent: "Mozilla/5.0 (Linux; Android 12) Chrome/120.0",
    platform: "Linux armv8l",
    maxTouchPoints: 1,
    mediaDevices: { getUserMedia: vi.fn() },
    permissions: { query: vi.fn(async () => ({ state: "prompt" as const })) },
    ...((overrides.navigator as object | undefined) ?? {}),
  };
  const win = {
    HTMLAudioElement: class HTMLAudioElement {},
    SpeechRecognition: FakeRecognition,
    ...((overrides.window as object | undefined) ?? {}),
  };
  return { navigator: nav as unknown as Navigator, window: win as unknown as Window };
}

function speechEnvWithRecognition(): DeviceSpeechEnvironment & { recognition: FakeRecognition } {
  let recognition: FakeRecognition | undefined;
  class CaptureRecognition extends FakeRecognition {
    constructor() {
      super();
      recognition = this;
    }
  }
  const env = environment({ window: { SpeechRecognition: CaptureRecognition } });
  Object.defineProperty(env, "recognition", { get: () => recognition, enumerable: true });
  return env as DeviceSpeechEnvironment & { recognition: FakeRecognition };
}

describe("device speech capability and policy", () => {
  it("detects only coarse API/platform capabilities and does not request microphone access", async () => {
    const env = environment();
    const capability = await new DeviceCapabilityRegistry(env).detect();
    expect(capability.platform).toBe("android");
    expect(capability.deviceClass).toBe("mobile");
    expect(capability.browser.family).toBe("chromium");
    expect(capability.recognition.available).toBe(true);
    expect(capability.recognition.offline).toBe("unverified");
    expect(capability.recognition.languages).toEqual([]);
    expect(capability.audio.microphonePermission).toBe("prompt");
    expect((env.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it("keeps unsupported recognition on text fallback and requires explicit consent when privacy is unknown", () => {
    const notInitiated = resolveSpeechInputRoute({ deviceRecognitionAvailable: true, offlineVerified: false, userInitiated: false, consentToPotentialNetworkProcessing: true, selfHostedProviderApproved: false });
    expect(notInitiated).toMatchObject({ allowed: false, provider: "text-only" });
    const noConsent = resolveSpeechInputRoute({ deviceRecognitionAvailable: true, offlineVerified: false, userInitiated: true, consentToPotentialNetworkProcessing: false, selfHostedProviderApproved: false });
    expect(noConsent).toMatchObject({ allowed: false, provider: "text-only" });
    const consented = resolveSpeechInputRoute({ deviceRecognitionAvailable: true, offlineVerified: false, userInitiated: true, consentToPotentialNetworkProcessing: true, selfHostedProviderApproved: false });
    expect(consented).toMatchObject({ allowed: true, provider: "device-native", processing: "may-use-network" });
  });

  it("does not attempt recognition without consent or when the API is absent", async () => {
    const noConsent = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: false, environment: speechEnvWithRecognition() });
    expect((await noConsent.startRecording()).status).toBe("UNAVAILABLE");
    const unsupported = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, environment: environment({ window: { SpeechRecognition: undefined } }) });
    expect((await unsupported.startRecording()).status).toBe("UNAVAILABLE");
  });

  it("handles denied microphone permission without preventing text fallback", async () => {
    class DeniedRecognition extends FakeRecognition {
      start = vi.fn(() => this.onerror?.({ error: "not-allowed" }));
    }
    const env = environment({ window: { SpeechRecognition: DeniedRecognition } });
    const onError = vi.fn();
    const provider = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, environment: env, onError });
    expect((await provider.startRecording()).status).toBe("UNAVAILABLE");
    expect(onError).toHaveBeenCalledWith("not-allowed");
  });

  it("rejects invalid language tags instead of silently selecting another language", async () => {
    const env = speechEnvWithRecognition();
    const provider = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, language: "not a language", environment: env });
    expect((await provider.startRecording()).status).toBe("UNAVAILABLE");
    expect(env.recognition).toBeUndefined();
  });

  it("starts only on explicit invocation and returns a reviewable transcript without submitting it", async () => {
    const env = speechEnvWithRecognition();
    const provider = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, language: "sw-TZ", environment: env });
    expect((await provider.startRecording()).status).toBe("STARTED");
    expect(env.recognition.start).toHaveBeenCalledOnce();
    expect(env.recognition.lang).toBe("sw-TZ");
    env.recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Habari Noelia" } }] });
    const result = await provider.stopRecording();
    expect(result).toMatchObject({ status: "COMPLETED", text: "Habari Noelia" });
    expect(result.message).toContain("has not been submitted");
  });

  it("allows immediate cancellation while the browser permission/start event is pending", async () => {
    class PendingRecognition extends FakeRecognition {
      start = vi.fn();
    }
    const pendingEnv = environment({ window: { SpeechRecognition: PendingRecognition } });
    const provider = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, environment: pendingEnv });
    const startResult = provider.startRecording();
    await provider.cancelRecording();
    expect((await startResult).status).toBe("UNAVAILABLE");
  });

  it("cancels and discards an unsubmitted transcript", async () => {
    const env = speechEnvWithRecognition();
    const provider = new BrowserSpeechInputProvider({ consentToPotentialNetworkProcessing: true, environment: env });
    await provider.startRecording();
    env.recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "discard me" } }] });
    await provider.cancelRecording();
    expect(env.recognition.abort).toHaveBeenCalledOnce();
    expect((await provider.stopRecording()).status).toBe("NOT_CONFIGURED");
  });
});

describe("device speech synthesis", () => {
  it("speaks with a matching installed voice and reports that it is not identical to NOELIA", async () => {
    class Utterance {
      lang = "";
      rate = 1;
      pitch = 1;
      volume = 1;
      voice?: SpeechSynthesisVoice;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text = "") {}
    }
    const voice = { name: "System English", voiceURI: "system-en", lang: "en-US" } as SpeechSynthesisVoice;
    let spoken: Utterance | undefined;
    const runtime = {
      getVoices: () => [voice],
      speak: (utterance: Utterance) => { spoken = utterance; utterance.onend?.(); },
      cancel: vi.fn(), speaking: false, pending: false, paused: false,
      pause: vi.fn(), resume: vi.fn(),
    };
    const env = environment({ window: { speechSynthesis: runtime, SpeechSynthesisUtterance: Utterance } });
    const provider = new BrowserSpeechOutputProvider(env);
    const result = await provider.speak("Hello", { voice_id: "noelia-original-compatible", language: "en-US", speaking_rate: 0.96, pitch: 1.02, volume: 0.4 });
    expect(result.status).toBe("COMPLETED");
    expect(spoken).toMatchObject({ rate: 0.96, pitch: 1.02, volume: 0.4 });
    expect(result.message).toContain("not a claim of identical NOELIA");
  });

  it("does not silently speak in a different language when no compatible voice is installed", async () => {
    class Utterance {
      lang = ""; rate = 1; pitch = 1; volume = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text = "") {}
    }
    const runtime = { getVoices: () => [{ name: "English", voiceURI: "en", lang: "en-US" } as SpeechSynthesisVoice], speak: vi.fn(), cancel: vi.fn(), speaking: false, pending: false, paused: false, pause: vi.fn(), resume: vi.fn() };
    const env = environment({ window: { speechSynthesis: runtime, SpeechSynthesisUtterance: Utterance } });
    const result = await new BrowserSpeechOutputProvider(env).speak("Habari", { voice_id: "noelia-original-compatible", language: "sw-TZ" });
    expect(result.status).toBe("UNAVAILABLE");
    expect(runtime.speak).not.toHaveBeenCalled();
    expect(result.message).toContain("no other language was substituted");
  });
});
