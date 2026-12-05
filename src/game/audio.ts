import { ControlMode } from './types';

export const CAR_ENGINE_AUDIO_URL = '/audio/car_engine.mp3';

export const CAR_ENGINE_SEGMENTS = {
  start: { startSec: 0.24, endSec: 0.56, targetRms: 0.2 },
  idle: { startSec: 0.48, endSec: 1.24, targetRms: 0.14 },
  mid: { startSec: 6.5, endSec: 6.88, targetRms: 0.19 },
  high: { startSec: 3.72, endSec: 4.02, targetRms: 0.22 },
} as const;

export interface CarEngineMixParams {
  idleGain: number;
  midGain: number;
  highGain: number;
  idleRate: number;
  midRate: number;
  highRate: number;
  filterHz: number;
  masterGain: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function computeCarEngineMix(
  rpmRatio: number,
  throttle: number,
  speedKmh: number,
): CarEngineMixParams {
  const rpm = clamp01(rpmRatio);
  const thr = clamp01(throttle);
  const spd = Math.max(0, Math.min(280, speedKmh));

  const idleToMid = smoothstep(0.18, 0.56, rpm);
  const midToHigh = smoothstep(0.5, 0.86, rpm);

  const idleGain = Math.max(0.06, 1 - idleToMid * 0.92);
  const midGain = idleToMid * (1 - midToHigh * 0.72);
  const highGain = midToHigh * (0.68 + thr * 0.32);

  // Normalize layer sum energy cleanly so crossfading across gears stays balanced
  const norm = Math.max(1, Math.hypot(idleGain, midGain, highGain));

  const speedFactor = spd / 240;
  const idleRate = 0.88 + rpm * 0.54;
  const midRate = 0.76 + rpm * 0.58 + speedFactor * 0.08;
  const highRate = 0.78 + rpm * 0.44 + speedFactor * 0.14;

  const filterHz = Math.min(
    5200,
    720 + rpm * 2450 + thr * 1550 + (spd > 15 ? 250 : 0),
  );
  const masterGain = 0.15 + thr * 0.12 + rpm * 0.1 + speedFactor * 0.04;

  return {
    idleGain: idleGain / norm,
    midGain: midGain / norm,
    highGain: highGain / norm,
    idleRate,
    midRate,
    highRate,
    filterHz,
    masterGain,
  };
}

/**
 * Extracts a clean, DC-free, phase-aligned, equal-power crossfaded seamless loop
 * from raw mono float samples, avoiding clicks, gaps, or loudness jumps.
 */
export function buildSeamlessEngineLoopSamples(
  source: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  targetRms = 0.18,
  fadeSec = 0.06,
): Float32Array {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(source.length, Math.floor(endSec * sampleRate));
  const rawLen = endIdx - startIdx;
  if (rawLen < 64) {
    return new Float32Array(Math.max(64, rawLen));
  }

  // Remove DC offset from the selected slice
  let mean = 0;
  for (let i = startIdx; i < endIdx; i++) {
    mean += source[i];
  }
  mean /= rawLen;

  const maxFade = Math.min(
    Math.floor(fadeSec * sampleRate),
    Math.floor(rawLen * 0.28),
  );
  const minOverlap = Math.max(16, Math.floor(maxFade * 0.55));

  // Search for phase-aligned overlap length so cylinder pulses align seamlessly across loop wrap
  let bestOverlap = maxFade;
  if (maxFade > minOverlap + 8) {
    const searchSpan = Math.min(
      Math.floor(0.025 * sampleRate),
      maxFade - minOverlap,
    );
    let bestScore = -Infinity;
    const stride = Math.max(1, Math.floor(minOverlap / 64));
    for (let ov = maxFade - searchSpan; ov <= maxFade; ov += 2) {
      let dot = 0;
      let normA = 1e-9;
      let normB = 1e-9;
      for (let k = 0; k < ov; k += stride) {
        const a = source[startIdx + k] - mean;
        const b = source[endIdx - ov + k] - mean;
        dot += a * b;
        normA += a * a;
        normB += b * b;
      }
      const score = dot / Math.sqrt(normA * normB);
      if (score > bestScore) {
        bestScore = score;
        bestOverlap = ov;
      }
    }
  }

  const loopLen = Math.max(32, rawLen - bestOverlap);
  const out = new Float32Array(loopLen);

  for (let i = 0; i < bestOverlap; i++) {
    const t = (i + 0.5) / bestOverlap;
    const fadeIn = Math.sin(t * Math.PI * 0.5);
    const fadeOut = Math.cos(t * Math.PI * 0.5);
    const head = source[startIdx + i] - mean;
    const tail = source[endIdx - bestOverlap + i] - mean;
    out[i] = head * fadeIn + tail * fadeOut;
  }

  for (let i = bestOverlap; i < loopLen; i++) {
    out[i] = source[startIdx + i] - mean;
  }

  let sumSq = 0;
  for (let i = 0; i < loopLen; i++) {
    sumSq += out[i] * out[i];
  }
  const rms = Math.sqrt(sumSq / loopLen);
  const gain = rms > 1e-5 ? Math.min(5.5, targetRms / rms) : 1;

  for (let i = 0; i < loopLen; i++) {
    const scaled = out[i] * gain;
    // Soft saturation prevents harsh digital clipping on transient peaks
    out[i] = Math.abs(scaled) > 0.85 ? Math.tanh(scaled) * 0.94 : scaled;
  }

  return out;
}

export function buildEngineOneShotSamples(
  source: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  targetRms = 0.2,
): Float32Array {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(source.length, Math.floor(endSec * sampleRate));
  const len = endIdx - startIdx;
  if (len < 32) return new Float32Array(32);

  let mean = 0;
  for (let i = startIdx; i < endIdx; i++) mean += source[i];
  mean /= len;

  const out = new Float32Array(len);
  const fadeIn = Math.min(Math.floor(0.012 * sampleRate), Math.floor(len * 0.15));
  const fadeOut = Math.min(Math.floor(0.08 * sampleRate), Math.floor(len * 0.35));

  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (i < fadeIn) env = i / Math.max(1, fadeIn);
    else if (i > len - fadeOut) env = (len - i) / Math.max(1, fadeOut);
    const v = (source[startIdx + i] - mean) * env;
    out[i] = v;
    sumSq += v * v;
  }

  const rms = Math.sqrt(sumSq / len);
  const gain = rms > 1e-5 ? Math.min(5.0, targetRms / rms) : 1;
  for (let i = 0; i < len; i++) {
    const scaled = out[i] * gain;
    out[i] = Math.abs(scaled) > 0.88 ? Math.tanh(scaled) * 0.94 : scaled;
  }
  return out;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenFilter: BiquadFilterNode | null = null;
  private sirenGain: GainNode | null = null;

  // Optimized multi-layer car sample engine
  private carEngineLoading = false;
  private carEngineReady = false;
  private carStartBuf: AudioBuffer | null = null;
  private carIdleSrc: AudioBufferSourceNode | null = null;
  private carMidSrc: AudioBufferSourceNode | null = null;
  private carHighSrc: AudioBufferSourceNode | null = null;
  private carIdleGain: GainNode | null = null;
  private carMidGain: GainNode | null = null;
  private carHighGain: GainNode | null = null;
  private carLowpassFilter: BiquadFilterNode | null = null;
  private carMasterGain: GainNode | null = null;
  private prevRpmRatio = 0.14;
  private shiftDipTimer = 0;

  public muted = false;
  private started = false;
  private disposed = false;

  public unlock() {
    if (this.started || this.disposed || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 54;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 108;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      const bufferSize = ctx.sampleRate * 1.5;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1450;
      screechFilter.Q.value = 4.5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;

      noise.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(ctx.destination);
      noise.start();

      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'sawtooth';
      sirenOsc.frequency.value = 720;

      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 950;
      sirenFilter.Q.value = 1.4;

      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;

      sirenOsc.connect(sirenFilter);
      sirenFilter.connect(sirenGain);
      sirenGain.connect(ctx.destination);
      sirenOsc.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = filter;
      this.engineGain = engineGain;
      this.screechFilter = screechFilter;
      this.screechGain = screechGain;
      this.sirenOsc = sirenOsc;
      this.sirenFilter = sirenFilter;
      this.sirenGain = sirenGain;
      this.started = true;

      void this.loadCarEngineSamples(ctx);
    } catch {
      // ignore
    }
  }

  private buildAudioBufferFromProcessor(
    ctx: AudioContext,
    decoded: AudioBuffer,
    processor: (chData: Float32Array, sr: number) => Float32Array,
  ): AudioBuffer {
    const chCount = Math.min(2, Math.max(1, decoded.numberOfChannels));
    const firstCh = processor(decoded.getChannelData(0), decoded.sampleRate);
    const outBuf = ctx.createBuffer(chCount, firstCh.length, decoded.sampleRate);
    outBuf.copyToChannel(new Float32Array(firstCh), 0);
    if (chCount > 1) {
      const secondCh = processor(decoded.getChannelData(1), decoded.sampleRate);
      const copyLen = Math.min(firstCh.length, secondCh.length);
      outBuf.copyToChannel(new Float32Array(secondCh.subarray(0, copyLen)), 1);
    }
    return outBuf;
  }

  private async loadCarEngineSamples(ctx: AudioContext) {
    if (this.carEngineLoading || this.carEngineReady || this.disposed) return;
    if (typeof fetch === 'undefined') return;
    this.carEngineLoading = true;

    try {
      const resp = await fetch(CAR_ENGINE_AUDIO_URL);
      if (!resp.ok || this.disposed) return;
      const arr = await resp.arrayBuffer();
      if (this.disposed || (ctx.state as string) === 'closed') return;

      const decoded = await ctx.decodeAudioData(arr);
      if (this.disposed || (ctx.state as string) === 'closed') return;

      const { start, idle, mid, high } = CAR_ENGINE_SEGMENTS;
      this.carStartBuf = this.buildAudioBufferFromProcessor(ctx, decoded, (ch, sr) =>
        buildEngineOneShotSamples(ch, sr, start.startSec, start.endSec, start.targetRms),
      );
      const idleBuf = this.buildAudioBufferFromProcessor(ctx, decoded, (ch, sr) =>
        buildSeamlessEngineLoopSamples(ch, sr, idle.startSec, idle.endSec, idle.targetRms, 0.065),
      );
      const midBuf = this.buildAudioBufferFromProcessor(ctx, decoded, (ch, sr) =>
        buildSeamlessEngineLoopSamples(ch, sr, mid.startSec, mid.endSec, mid.targetRms, 0.055),
      );
      const highBuf = this.buildAudioBufferFromProcessor(ctx, decoded, (ch, sr) =>
        buildSeamlessEngineLoopSamples(ch, sr, high.startSec, high.endSec, high.targetRms, 0.05),
      );

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 950;
      lowpass.Q.value = 0.85;

      const warmth = ctx.createBiquadFilter();
      warmth.type = 'lowshelf';
      warmth.frequency.value = 115;
      warmth.gain.value = 3.8;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 16;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      lowpass.connect(warmth);
      warmth.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      const mkLoopLayer = (buf: AudioBuffer) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g);
        g.connect(lowpass);
        src.start();
        return { src, gain: g };
      };

      const idleLayer = mkLoopLayer(idleBuf);
      const midLayer = mkLoopLayer(midBuf);
      const highLayer = mkLoopLayer(highBuf);

      this.carIdleSrc = idleLayer.src;
      this.carIdleGain = idleLayer.gain;
      this.carMidSrc = midLayer.src;
      this.carMidGain = midLayer.gain;
      this.carHighSrc = highLayer.src;
      this.carHighGain = highLayer.gain;
      this.carLowpassFilter = lowpass;
      this.carMasterGain = masterGain;
      this.carEngineReady = true;
    } catch {
      // Fall back cleanly to built-in synth engine if audio decode/fetch fails
    } finally {
      this.carEngineLoading = false;
    }
  }

  public playCarStart() {
    if (!this.ctx || !this.carStartBuf || this.muted || this.disposed) return;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.carStartBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + this.carStartBuf.duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {
      // ignore
    }
  }

  public updateLoop(
    active: boolean,
    mode: ControlMode,
    rpmRatio: number,
    throttle: number,
    isDrifting: boolean,
    speedKmh: number,
  ) {
    if (
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.screechGain ||
      !this.screechFilter
    ) {
      return;
    }
    if (this.ctx.state === 'suspended' && active && !this.muted) {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const silenceCarLayers = () => {
      if (this.carMasterGain) {
        this.carMasterGain.gain.setTargetAtTime(0, now, 0.05);
      }
    };

    if (!active || this.muted || mode === 'foot') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      silenceCarLayers();
      return;
    }

    if (mode === 'plane') {
      silenceCarLayers();
      const jetFreq = 95 + (speedKmh / 400) * 160;
      this.engineOsc1.frequency.setTargetAtTime(jetFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(jetFreq * 1.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(420 + throttle * 1100, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.04 + throttle * 0.05, now, 0.06);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    if (mode === 'boat') {
      silenceCarLayers();
      const boatFreq = 42 + (speedKmh / 120) * 85;
      this.engineOsc1.frequency.setTargetAtTime(boatFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(boatFreq * 1.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(280 + throttle * 520, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.03 + throttle * 0.04, now, 0.06);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    // Subtle upshift envelope dip when rpm drops across a gear boundary at speed
    if (speedKmh > 25 && this.prevRpmRatio - rpmRatio > 0.14) {
      this.shiftDipTimer = 0.14;
    }
    this.prevRpmRatio = rpmRatio;
    if (this.shiftDipTimer > 0) {
      this.shiftDipTimer = Math.max(0, this.shiftDipTimer - 1 / 60);
    }
    const shiftMult = this.shiftDipTimer > 0 ? 0.74 : 1.0;

    if (
      this.carEngineReady &&
      this.carIdleSrc &&
      this.carMidSrc &&
      this.carHighSrc &&
      this.carIdleGain &&
      this.carMidGain &&
      this.carHighGain &&
      this.carLowpassFilter &&
      this.carMasterGain
    ) {
      const mix = computeCarEngineMix(rpmRatio, throttle, speedKmh);
      this.carIdleGain.gain.setTargetAtTime(mix.idleGain, now, 0.05);
      this.carMidGain.gain.setTargetAtTime(mix.midGain, now, 0.05);
      this.carHighGain.gain.setTargetAtTime(mix.highGain, now, 0.05);

      this.carIdleSrc.playbackRate.setTargetAtTime(mix.idleRate, now, 0.04);
      this.carMidSrc.playbackRate.setTargetAtTime(mix.midRate, now, 0.04);
      this.carHighSrc.playbackRate.setTargetAtTime(mix.highRate, now, 0.04);

      this.carLowpassFilter.frequency.setTargetAtTime(
        mix.filterHz * shiftMult,
        now,
        0.045,
      );
      this.carMasterGain.gain.setTargetAtTime(
        mix.masterGain * shiftMult,
        now,
        0.05,
      );

      // Keep subtle low-end sub-harmonic warmth beneath real engine recordings
      const subFreq = 44 + rpmRatio * 88;
      this.engineOsc1.frequency.setTargetAtTime(subFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(subFreq * 1.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(140 + throttle * 160, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.008 + throttle * 0.009, now, 0.06);
    } else {
      const baseFreq = 46 + rpmRatio * 120 + (speedKmh / 240) * 35;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(
        200 + rpmRatio * 900 + throttle * 450,
        now,
        0.05,
      );
      this.engineGain.gain.setTargetAtTime(
        0.03 + throttle * 0.04 + rpmRatio * 0.02,
        now,
        0.06,
      );
    }

    const targetScreech = isDrifting ? Math.min(0.055, (speedKmh / 120) * 0.045) : 0;
    this.screechFilter.frequency.setTargetAtTime(1250 + speedKmh * 4, now, 0.05);
    this.screechGain.gain.setTargetAtTime(targetScreech, now, 0.05);
  }

  public updateSiren(active: boolean, elapsed: number, distanceM: number) {
    if (!this.ctx || !this.sirenOsc || !this.sirenFilter || !this.sirenGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    // Alternating hi-lo / yelp wail characteristic of city police sirens
    const hiLo = Math.sin(elapsed * Math.PI * 2.2) >= 0 ? 1 : 0;
    const yelp = Math.sin(elapsed * Math.PI * 5.0) * 45;
    const freq = (hiLo ? 890 : 670) + yelp;
    const distAtten = Math.max(0.22, Math.min(1.0, 1 - Math.max(0, distanceM - 15) / 140));
    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.035);
    this.sirenFilter.frequency.setTargetAtTime(freq * 1.15, now, 0.04);
    this.sirenGain.gain.setTargetAtTime(0.052 * distAtten, now, 0.05);
  }

  public playCheckpoint() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      gain.gain.setValueAtTime(0.08, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.25);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.26);
    });
  }

  public playCollision(impactSpeed: number) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    const vol = Math.min(0.22, 0.04 + impactSpeed * 0.012);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playHandcuff() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 2200 : 2850, now + offset);
      osc.frequency.exponentialRampToValueAtTime(900, now + offset + 0.055);
      gain.gain.setValueAtTime(0.16, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    });
  }

  public playPlaneCrash() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.85);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  public playCarHorn(
    distanceM: number,
    pattern: 'short' | 'double' | 'angry' = 'short',
    pitchSeed = 0,
  ) {
    if (!this.ctx || this.muted) return;
    if (distanceM > 75) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const distAtten = Math.max(0.18, Math.min(1.0, 1 - Math.max(0, distanceM - 8) / 70));
    const vol = 0.085 * distAtten;
    const detuneFactor = 1 + ((pitchSeed % 5) - 2) * 0.035;
    const f1 = 385 * detuneFactor;
    const f2 = 482 * detuneFactor;

    const bursts: [number, number][] =
      pattern === 'double'
        ? [
            [0, 0.16],
            [0.22, 0.24],
          ]
        : pattern === 'angry'
          ? [
              [0, 0.2],
              [0.25, 0.55],
            ]
          : [[0, 0.28]];

    bursts.forEach(([offset, dur]) => {
      if (!this.ctx) return;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 920;
      filter.Q.value = 1.1;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(vol, now + offset + 0.02);
      gain.gain.setValueAtTime(vol, now + offset + Math.max(0.04, dur - 0.04));
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

      [f1, f2].forEach((freq) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + offset);
        osc.connect(filter);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      });

      filter.connect(gain);
      gain.connect(this.ctx.destination);
    });
  }

  public playEzan() {
    if (!this.ctx || this.muted) return;
    // Melodic Saba/Hicaz-inspired call to prayer notes (D4, Eb4, F#4, G4, F#4, Eb4, D4)
    const now = this.ctx.currentTime;
    const phrase: [number, number, number][] = [
      [293.66, 0.0, 0.7],
      [311.13, 0.72, 0.55],
      [369.99, 1.3, 0.95],
      [392.0, 2.35, 0.65],
      [369.99, 3.05, 0.75],
      [311.13, 3.85, 0.6],
      [293.66, 4.5, 1.15],
    ];
    phrase.forEach(([freq, offset, dur]) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.075, now + offset + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    });
  }

  public playBloodSplat() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playSpoonDig(progress = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Metallic scrape + stone chip
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const baseFreq = 680 + Math.min(1, progress) * 280;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.2);
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 2.5;
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public dispose() {
    this.disposed = true;
    try {
      this.carIdleSrc?.stop();
      this.carMidSrc?.stop();
      this.carHighSrc?.stop();
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.sirenOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
  }
}
