import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEngineOneShotSamples,
  buildSeamlessEngineLoopSamples,
  CAR_ENGINE_AUDIO_URL,
  CAR_ENGINE_SEGMENTS,
  computeCarEngineMix,
} from './audio';

test('CAR_ENGINE_AUDIO_URL and segment boundaries point to valid slices of the uploaded MP3', () => {
  assert.equal(CAR_ENGINE_AUDIO_URL, '/audio/car_engine.mp3');
  assert.ok(CAR_ENGINE_SEGMENTS.start.endSec > CAR_ENGINE_SEGMENTS.start.startSec);
  assert.ok(CAR_ENGINE_SEGMENTS.idle.endSec > CAR_ENGINE_SEGMENTS.idle.startSec);
  assert.ok(CAR_ENGINE_SEGMENTS.mid.endSec > CAR_ENGINE_SEGMENTS.mid.startSec);
  assert.ok(CAR_ENGINE_SEGMENTS.high.endSec > CAR_ENGINE_SEGMENTS.high.startSec);
});

test('buildSeamlessEngineLoopSamples removes DC offset, phase-aligns loop seam, and normalizes RMS without clipping', () => {
  const sr = 24000;
  const durSec = 1.0;
  const len = sr * durSec;
  const src = new Float32Array(len);
  const dcBias = 0.35;
  const f0 = 48; // ~48 Hz idle fundamental matching the car recording

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    src[i] = dcBias + 0.08 * Math.sin(2 * Math.PI * f0 * t) + 0.03 * Math.sin(2 * Math.PI * 2 * f0 * t);
  }

  const targetRms = 0.18;
  const loop = buildSeamlessEngineLoopSamples(src, sr, 0.1, 0.85, targetRms, 0.06);
  assert.ok(loop.length > sr * 0.5);

  let mean = 0;
  let sumSq = 0;
  let maxAbs = 0;
  for (let i = 0; i < loop.length; i++) {
    mean += loop[i];
    sumSq += loop[i] * loop[i];
    maxAbs = Math.max(maxAbs, Math.abs(loop[i]));
  }
  mean /= loop.length;
  const rms = Math.sqrt(sumSq / loop.length);

  assert.ok(Math.abs(mean) < 0.015, `Expected DC offset removed (< 0.015), got ${mean}`);
  assert.ok(Math.abs(rms - targetRms) < 0.025, `Expected RMS near ${targetRms}, got ${rms}`);
  assert.ok(maxAbs <= 0.96, `Expected soft-limited peak <= 0.96, got ${maxAbs}`);

  // Seam jump between end of loop and start of loop must be tiny (click-free)
  const seamJump = Math.abs(loop[0] - loop[loop.length - 1]);
  assert.ok(seamJump < 0.08, `Expected smooth phase-aligned loop seam, got jump=${seamJump}`);
});

test('buildEngineOneShotSamples fades edges smoothly and prevents digital clipping', () => {
  const sr = 24000;
  const src = new Float32Array(sr);
  for (let i = 0; i < src.length; i++) {
    src[i] = 0.9 * Math.sin((2 * Math.PI * 60 * i) / sr);
  }

  const shot = buildEngineOneShotSamples(src, sr, 0.2, 0.55, 0.2);
  assert.ok(Math.abs(shot[0]) < 0.02, 'Start of ignition clip should fade in smoothly');
  assert.ok(Math.abs(shot[shot.length - 1]) < 0.03, 'Tail of ignition clip should fade out cleanly');
  for (let i = 0; i < shot.length; i++) {
    assert.ok(Math.abs(shot[i]) <= 0.96);
  }
});

test('computeCarEngineMix crossfades idle -> mid -> high layers smoothly and responds to throttle/RPM', () => {
  const idle = computeCarEngineMix(0.14, 0, 0);
  const cruise = computeCarEngineMix(0.54, 0.5, 95);
  const redline = computeCarEngineMix(0.95, 1, 210);

  assert.ok(idle.idleGain > idle.midGain && idle.idleGain > idle.highGain);
  assert.ok(cruise.midGain > idle.midGain);
  assert.ok(redline.highGain > cruise.highGain && redline.highGain > redline.idleGain);

  assert.ok(redline.idleRate > idle.idleRate);
  assert.ok(redline.midRate > cruise.midRate);
  assert.ok(redline.highRate > cruise.highRate);
  assert.ok(redline.filterHz > cruise.filterHz && cruise.filterHz > idle.filterHz);
  assert.ok(redline.masterGain > idle.masterGain);
});
