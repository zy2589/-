import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { createVad } from "@fluidinference/fluidvad";
import { displayWords } from "./alignment.mjs";

const SAMPLE_RATE = 16_000;
const WINDOW_SECONDS = 30;
const WINDOW_OVERLAP_SECONDS = 1;
const SPEECH_JOIN_GAP_SECONDS = 1.8;
const COMPACT_GAP_SECONDS = 0.16;

function runFfmpeg(ffmpeg, args, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("cancelled"));
    const child = spawn(ffmpeg, args, {
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    const abort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", abort, { once: true });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-4_000);
    });
    child.once("error", (error) => {
      signal?.removeEventListener("abort", abort);
      reject(error);
    });
    child.once("close", (code) => {
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) return reject(new Error("cancelled"));
      if (code === 0) return resolve();
      reject(new Error(stderr.trim() || "FFmpeg 无法准备 VAD 音频。"));
    });
  });
}

async function readExact(handle, buffer, position, byteCount) {
  let offset = 0;
  while (offset < byteCount) {
    const { bytesRead } = await handle.read(buffer, offset, byteCount - offset, position + offset);
    if (!bytesRead) throw new Error("VAD 音频文件意外结束。");
    offset += bytesRead;
  }
}

function makeWavHeader(dataBytes) {
  if (dataBytes > 0xffff_ffff - 36) throw new Error("VAD 临时音频超过 WAV 文件大小上限。");
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

async function writeAll(handle, buffer, position) {
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesWritten } = await handle.write(buffer, offset, buffer.length - offset, position + offset);
    if (!bytesWritten) throw new Error("无法写入 VAD 临时音频。");
    offset += bytesWritten;
  }
}

function mergeSpeechRanges(segments, duration) {
  const ranges = (segments || [])
    .map((segment) => ({
      start: Math.max(0, Number(segment.start) - 0.04),
      end: Math.min(duration, Number(segment.end) + 0.04),
    }))
    .filter((range) => Number.isFinite(range.start) && Number.isFinite(range.end) && range.end - range.start >= 0.12)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end + SPEECH_JOIN_GAP_SECONDS) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

async function writeCompactSpeechWav(rawPath, outputPath, ranges, sampleCount) {
  const gapSamples = Math.round(COMPACT_GAP_SECONDS * SAMPLE_RATE);
  const normalized = ranges.map((range) => ({
    startSample: Math.max(0, Math.floor(range.start * SAMPLE_RATE)),
    endSample: Math.min(sampleCount, Math.ceil(range.end * SAMPLE_RATE)),
  })).filter((range) => range.endSample > range.startSample);
  if (!normalized.length) throw new Error("VAD 没有可写入的人声区间。");

  const speechSamples = normalized.reduce((sum, range) => sum + range.endSample - range.startSample, 0);
  const totalSamples = speechSamples + gapSamples * Math.max(0, normalized.length - 1);
  const dataBytes = totalSamples * 2;
  const mapping = [];
  let compactCursor = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    if (index) compactCursor += gapSamples;
    const range = normalized[index];
    const length = range.endSample - range.startSample;
    mapping.push({
      compactStart: compactCursor / SAMPLE_RATE,
      compactEnd: (compactCursor + length) / SAMPLE_RATE,
      sourceStart: range.startSample / SAMPLE_RATE,
      sourceEnd: range.endSample / SAMPLE_RATE,
    });
    compactCursor += length;
  }

  const source = await fs.open(rawPath, "r");
  let output = null;
  try {
    output = await fs.open(outputPath, "w");
    await writeAll(output, makeWavHeader(dataBytes), 0);
    let outputPosition = 44;
    const gap = Buffer.alloc(gapSamples * 2);
    const sourceChunkSamples = SAMPLE_RATE * 12;
    const floatBuffer = Buffer.allocUnsafe(sourceChunkSamples * 4);
    const pcmBuffer = Buffer.allocUnsafe(sourceChunkSamples * 2);
    for (let index = 0; index < normalized.length; index += 1) {
      if (index && gap.length) {
        await writeAll(output, gap, outputPosition);
        outputPosition += gap.length;
      }
      const range = normalized[index];
      let sourceSample = range.startSample;
      while (sourceSample < range.endSample) {
        const count = Math.min(sourceChunkSamples, range.endSample - sourceSample);
        const floatBytes = count * 4;
        await readExact(source, floatBuffer, sourceSample * 4, floatBytes);
        for (let sample = 0; sample < count; sample += 1) {
          const value = Math.max(-1, Math.min(1, floatBuffer.readFloatLE(sample * 4)));
          pcmBuffer.writeInt16LE(Math.round(value * (value < 0 ? 32768 : 32767)), sample * 2);
        }
        const pcmBytes = count * 2;
        await writeAll(output, pcmBuffer.subarray(0, pcmBytes), outputPosition);
        sourceSample += count;
        outputPosition += pcmBytes;
      }
    }
  } finally {
    await Promise.allSettled([source.close(), output?.close()].filter(Boolean));
  }

  return {
    audioPath: outputPath,
    duration: totalSamples / SAMPLE_RATE,
    speechDuration: speechSamples / SAMPLE_RATE,
    mapping,
  };
}

/**
 * Run local Silero VAD on 16 kHz mono audio and write a compact speech-only
 * WAV. The returned mapping restores every ASR timestamp to the source clock.
 */
export async function prepareSpeechAudioWithVad({
  audioPath,
  rawPath,
  outputPath,
  ffmpeg,
  signal = null,
  onProgress = null,
} = {}) {
  if (!audioPath || !rawPath || !outputPath || !ffmpeg) throw new Error("缺少 VAD 音频路径。");
  await runFfmpeg(ffmpeg, [
    "-y", "-hide_banner", "-loglevel", "error", "-nostdin",
    "-i", audioPath, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", String(SAMPLE_RATE),
    "-c:a", "pcm_f32le", "-f", "f32le", rawPath,
  ], signal);

  const rawInfo = await fs.stat(rawPath);
  if (rawInfo.size < 4 || rawInfo.size % 4 !== 0) throw new Error("VAD 音频数据格式无效。");
  const sampleCount = Math.floor(rawInfo.size / 4);
  const duration = sampleCount / SAMPLE_RATE;
  const windowSamples = WINDOW_SECONDS * SAMPLE_RATE;
  const overlapSamples = WINDOW_OVERLAP_SECONDS * SAMPLE_RATE;
  const stepSamples = windowSamples - overlapSamples;
  const source = await fs.open(rawPath, "r");
  let vad = null;
  const found = [];
  try {
    vad = await createVad({
      threshold: 0.42,
      negativeThreshold: 0.3,
      minSpeechDuration: 0.12,
      minSilenceDuration: 0.45,
      maxSpeechDuration: 24,
      speechPadding: 0.22,
    });
    for (let startSample = 0; startSample < sampleCount; startSample += stepSamples) {
      if (signal?.aborted) throw new Error("cancelled");
      const count = Math.min(windowSamples, sampleCount - startSample);
      if (count <= 0) break;
      const bytes = Buffer.allocUnsafe(count * 4);
      await readExact(source, bytes, startSample * 4, bytes.length);
      const samples = new Float32Array(count);
      for (let sample = 0; sample < count; sample += 1) samples[sample] = bytes.readFloatLE(sample * 4);
      vad.reset();
      const segments = vad.segment(samples);
      for (const segment of segments) {
        try {
          found.push({
            start: startSample / SAMPLE_RATE + Number(segment.startTime || 0),
            end: startSample / SAMPLE_RATE + Number(segment.endTime || 0),
          });
        } finally {
          segment.free?.();
        }
      }
      onProgress?.(Math.min(1, (startSample + count) / sampleCount));
      if (startSample + count >= sampleCount) break;
    }
  } finally {
    await Promise.allSettled([source.close(), Promise.resolve().then(() => vad?.free?.())]);
  }

  const ranges = mergeSpeechRanges(found, duration);
  if (!ranges.length) return { applied: false, reason: "no-speech", duration, speechDuration: 0, rangeCount: 0 };
  const speechDuration = ranges.reduce((sum, range) => sum + range.end - range.start, 0);
  const speechRatio = speechDuration / Math.max(0.04, duration);
  // Avoid re-encoding/remapping nearly continuous speech when VAD would save
  // less than about 1.5% of the clip. Dense speech is more reliable as-is.
  if (speechRatio >= 0.985) {
    return { applied: false, reason: "continuous-speech", duration, speechDuration, rangeCount: ranges.length };
  }

  const compact = await writeCompactSpeechWav(rawPath, outputPath, ranges, sampleCount);
  return {
    applied: true,
    reason: "speech-only",
    ...compact,
    sourceDuration: duration,
    speechRatio,
    rangeCount: ranges.length,
  };
}

function lexicalTokens(text) {
  return displayWords(String(text || "")).map((token) => String(token?.display || token?.text || token || "")).filter(Boolean);
}

/** Map compact-audio ASR timestamps back onto their original media clock. */
export function restoreVadTranscriptTimes(segments = [], mapping = []) {
  if (!Array.isArray(mapping) || !mapping.length) return segments;
  const output = [];
  for (const segment of segments || []) {
    const start = Math.max(0, Number(segment?.start || 0));
    const end = Math.max(start + 0.001, Number(segment?.end || start));
    const overlaps = mapping.map((range) => ({
      range,
      start: Math.max(start, Number(range.compactStart)),
      end: Math.min(end, Number(range.compactEnd)),
    })).filter((item) => item.end > item.start + 0.001);
    if (!overlaps.length) continue;

    const tokens = lexicalTokens(segment.text);
    if (overlaps.length === 1 || tokens.length <= 1) {
      const midpoint = (start + end) / 2;
      const selected = overlaps.find((item) => midpoint >= item.start && midpoint <= item.end) || overlaps[0];
      const sourceStart = Number(selected.range.sourceStart);
      const from = Math.max(0, Math.min(selected.end - selected.start, start - selected.range.compactStart));
      const to = Math.max(from + 0.001, Math.min(selected.end - selected.start, end - selected.range.compactStart));
      output.push({
        ...segment,
        start: sourceStart + from,
        end: Math.max(sourceStart + from + 0.001, sourceStart + to),
      });
      continue;
    }

    const minimum = Math.min(tokens.length, overlaps.length);
    const counts = overlaps.map(() => 0);
    for (let index = 0; index < minimum; index += 1) counts[index] = 1;
    let remaining = tokens.length - minimum;
    const weights = overlaps.map((item) => item.end - item.start);
    const totalWeight = weights.reduce((sum, value) => sum + value, 0) || 1;
    const fractions = [];
    for (let index = 0; index < overlaps.length && remaining > 0; index += 1) {
      const exact = remaining * weights[index] / totalWeight;
      const whole = Math.floor(exact);
      counts[index] += whole;
      fractions.push({ index, fraction: exact - whole });
    }
    for (const item of fractions.sort((a, b) => b.fraction - a.fraction)) {
      if (counts.reduce((sum, value) => sum + value, 0) >= tokens.length) break;
      counts[item.index] += 1;
    }
    let tokenIndex = 0;
    for (let rangeIndex = 0; rangeIndex < overlaps.length; rangeIndex += 1) {
      const overlap = overlaps[rangeIndex];
      const count = Math.min(counts[rangeIndex], tokens.length - tokenIndex);
      if (!count) continue;
      const group = tokens.slice(tokenIndex, tokenIndex + count);
      tokenIndex += count;
      const sourceStart = Number(overlap.range.sourceStart) + (overlap.start - Number(overlap.range.compactStart));
      const sourceEnd = Number(overlap.range.sourceStart) + (overlap.end - Number(overlap.range.compactStart));
      const duration = Math.max(0.02, sourceEnd - sourceStart);
      group.forEach((token, index) => {
        const tokenStart = sourceStart + duration * index / group.length;
        const tokenEnd = sourceStart + duration * (index + 1) / group.length;
        output.push({
          ...segment,
          text: token,
          start: tokenStart,
          end: Math.max(tokenStart + 0.001, tokenEnd),
          vadTimingRecovered: true,
        });
      });
    }
    if (tokenIndex < tokens.length) {
      const last = overlaps.at(-1);
      const sourceStart = Number(last.range.sourceStart) + Math.max(0, last.start - Number(last.range.compactStart));
      const sourceEnd = Number(last.range.sourceStart) + Math.max(0.02, last.end - Number(last.range.compactStart));
      const rest = tokens.slice(tokenIndex);
      rest.forEach((token, index) => {
        const tokenStart = sourceStart + (sourceEnd - sourceStart) * index / rest.length;
        const tokenEnd = sourceStart + (sourceEnd - sourceStart) * (index + 1) / rest.length;
        output.push({ ...segment, text: token, start: tokenStart, end: Math.max(tokenStart + 0.001, tokenEnd), vadTimingRecovered: true });
      });
    }
  }
  return output.sort((a, b) => Number(a.start) - Number(b.start));
}
