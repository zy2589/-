export function exportSpeed(config = {}) {
  const rate = Number(config.exportSpeed ?? 1);
  if (!Number.isFinite(rate) || rate <= 0)
    throw new Error('导出倍速必须是大于 0 的有效数值。');
  return rate;
}

function exportAtempoChain(value) {
  let speed = value;
  const stages = [];
  while (speed > 2) { stages.push(2); speed /= 2; }
  while (speed < 0.5) { stages.push(0.5); speed /= 0.5; }
  if (Math.abs(speed - 1) > 0.000001) stages.push(speed);
  return stages.length ? stages.map(stage => `atempo=${stage}`).join(',') : 'anull';
}

// Retime the completed composition so captions, overlays and the mixed audio
// share one clock. Timeline/source coordinates remain unchanged.
export function applyExportSpeed(built, config) {
  const rate = exportSpeed(config);
  if (rate === 1) return built;
  const filters = [built.graph];
  const result = {...built, duration: built.duration / rate};
  if (!Number.isFinite(result.duration) || result.duration <= 0)
    throw new Error('导出倍速超出当前视频可处理的数值范围。');
  if (built.videoLabel) {
    result.frameCount = Math.max(1, Math.ceil(result.duration * built.fps - 1e-6));
    filters.push(`${built.videoLabel}setpts=(PTS-STARTPTS)/${rate},fps=${built.fps},trim=end_frame=${result.frameCount}[speedv]`);
    result.videoLabel = '[speedv]';
  }
  if (built.audioLabel) {
    filters.push(`${built.audioLabel}${exportAtempoChain(rate)},apad,atrim=duration=${result.duration},asetpts=PTS-STARTPTS[speeda]`);
    result.audioLabel = '[speeda]';
  }
  result.graph = filters.join(';');
  return result;
}
