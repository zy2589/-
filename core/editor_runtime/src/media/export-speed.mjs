export function exportSpeed(config = {}) {
  const rate = Number(config.exportSpeed ?? 1);
  if (!Number.isFinite(rate) || rate <= 0)
    throw new Error('导出倍速必须是大于 0 的有效数值。');
  return rate;
}

function atempoChain(rate) {
  let remaining = rate;
  const factors = [];
  while (remaining > 2) {
    factors.push(2);
    remaining /= 2;
  }
  while (remaining < 0.5) {
    factors.push(0.5);
    remaining *= 2;
  }
  factors.push(remaining);
  return factors.map((factor) => `atempo=${factor}`).join(',');
}

// Retime the completed composition so captions, overlays and the mixed audio
// share one clock. Timeline/source coordinates remain unchanged.
export function applyExportSpeed(built, config) {
  const rate = exportSpeed(config);
  if (rate === 1) return built;
  const filters = [built.graph];
  const result = {...built, duration: built.duration / rate};
  if (built.videoLabel) {
    result.frameCount = Math.max(1, Math.ceil(result.duration * built.fps - 1e-6));
    filters.push(`${built.videoLabel}setpts=(PTS-STARTPTS)/${rate},fps=${built.fps},trim=end_frame=${result.frameCount}[speedv]`);
    result.videoLabel = '[speedv]';
  }
  if (built.audioLabel) {
    filters.push(`${built.audioLabel}${atempoChain(rate)},apad,atrim=duration=${result.duration},asetpts=PTS-STARTPTS[speeda]`);
    result.audioLabel = '[speeda]';
  }
  result.graph = filters.join(';');
  return result;
}
