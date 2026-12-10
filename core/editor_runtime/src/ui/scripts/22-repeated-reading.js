// Find possible repeated readings in the current timed speech captions.
// This creates audition markers only; it never changes caption text or cuts media.
let repeatedReadingScope = "";

function repeatedReadingCaptionScope(caption, transcriptId, trackId) {
  return String(caption.sourceMediaId || caption.ownerClipId || caption.trackId || trackId || transcriptId || "timeline");
}

function tokenizeRepeatedReadingCaptions(captions, transcriptId, trackId) {
  const result = [];
  for (const caption of [...captions].sort((a, b) => Number(a.start || 0) - Number(b.start || 0))) {
    const sourceKey = repeatedReadingCaptionScope(caption, transcriptId, trackId);
    const sourceWords = Array.isArray(caption.words) ? caption.words : [];
    for (const sourceWord of sourceWords) {
      const raw = String(sourceWord.recognizedDisplay || sourceWord.originalDisplay || sourceWord.display || sourceWord.word || sourceWord.text || "");
      const tokens = raw.normalize("NFKC").match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
      const start = Number(sourceWord.start);
      const end = Number(sourceWord.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !tokens.length) continue;
      tokens.forEach((text, index) => {
        const wordStart = start + (end - start) * index / tokens.length;
        const wordEnd = start + (end - start) * (index + 1) / tokens.length;
        result.push({
          text,
          norm: text.toLocaleLowerCase().replace(/[’]/g, "'"),
          start: wordStart,
          end: Math.max(wordStart + 0.005, wordEnd),
          sourceKey,
          sourceMediaId: caption.sourceMediaId || "",
          ownerClipId: caption.ownerClipId || "",
          captionTrackId: caption.trackId || trackId || "caption",
          transcriptId: caption.transcriptId || transcriptId || "",
        });
      });
    }
  }
  return result.sort((a, b) => a.start - b.start || a.end - b.end);
}

function findRepeatedReadingMatches(input, { maxGap = 45, maxMatches = 300 } = {}) {
  const words = Array.isArray(input) ? input : [];
  const hits = [];
  const index = new Map();
  const common = new Set((
    "a an the and or to of in on for is are was were be been being you i we he she they it this that these those have has had do does did not no but by with as at from your their our me my us who what how all " +
    "un une des du de d l le la les et ou à au aux en est sont je tu il elle nous vous ils elles ne pas que qui se ce cet cette son sa mes tes mon ma " +
    "el los las del y o en es una unos por para con que yo tu nosotros ellos ella " +
    "mwen ou li nou yo se pa pou ak nan men"
  ).split(/\s+/));
  const add = (firstIndex, secondIndex, length, similarity) => {
    if (!length || firstIndex + length > secondIndex || secondIndex + length > words.length) return;
    const first = words[firstIndex], firstEnd = words[firstIndex + length - 1];
    const second = words[secondIndex], secondEnd = words[secondIndex + length - 1];
    if (first.sourceKey !== second.sourceKey || second.start - firstEnd.end > maxGap) return;
    hits.push({
      start: first.start,
      end: firstEnd.end,
      matchStart: second.start,
      matchEnd: secondEnd.end,
      text: words.slice(firstIndex, firstIndex + length).map(word => word.text).join(" "),
      matchText: words.slice(secondIndex, secondIndex + length).map(word => word.text).join(" "),
      wordCount: length,
      similarity,
      level: length === 1 ? "word" : length < 9 ? "phrase" : "passage",
      sourceMediaId: first.sourceMediaId,
      ownerClipId: first.ownerClipId,
      captionTrackId: first.captionTrackId,
      transcriptId: first.transcriptId,
      needsListening: true,
    });
  };

  for (let secondIndex = 0; secondIndex < words.length; secondIndex++) {
    const word = words[secondIndex];
    if (
      secondIndex > 0 &&
      words[secondIndex - 1].sourceKey === word.sourceKey &&
      words[secondIndex - 1].norm === word.norm &&
      !common.has(word.norm) &&
      word.start - words[secondIndex - 1].end < 2
    ) add(secondIndex - 1, secondIndex, 1, 1);

    if (secondIndex + 2 >= words.length) continue;
    const key = words.slice(secondIndex, secondIndex + 3).map(item => item.norm).join(" ");
    const previous = index.get(key) || [];
    for (const firstIndex of previous.slice(-12)) {
      if (words[firstIndex].sourceKey !== word.sourceKey || word.start - words[firstIndex].end > maxGap * 2) continue;
      const limit = Math.min(100, secondIndex - firstIndex, words.length - secondIndex);
      let mismatches = 0, best = 0;
      for (let offset = 0; offset < limit; offset++) {
        if (words[firstIndex + offset].sourceKey !== word.sourceKey || words[secondIndex + offset].sourceKey !== word.sourceKey) break;
        if (words[firstIndex + offset].norm !== words[secondIndex + offset].norm) mismatches++;
        if (mismatches > Math.max(1, Math.floor((offset + 1) * 0.15))) break;
        const score = 1 - mismatches / (offset + 1);
        if (offset >= 2 && score >= 0.88) best = offset + 1;
        if (offset > 2 && (
          words[firstIndex + offset].start - words[firstIndex + offset - 1].end > 3 ||
          words[secondIndex + offset].start - words[secondIndex + offset - 1].end > 3
        )) break;
      }
      while (best > 0 && words[firstIndex + best - 1].norm !== words[secondIndex + best - 1].norm) best--;
      if (best >= 3) {
        const differences = words.slice(firstIndex, firstIndex + best)
          .filter((item, offset) => item.norm !== words[secondIndex + offset].norm).length;
        add(firstIndex, secondIndex, best, 1 - differences / best);
      }
    }
    index.set(key, [
      ...previous.filter(firstIndex => words[secondIndex].start - words[firstIndex].start < maxGap * 2),
      secondIndex,
    ].slice(-24));
  }

  const selected = [];
  for (const hit of hits.sort((a, b) => b.wordCount - a.wordCount || b.similarity - a.similarity)) {
    if (selected.some(existing =>
      hit.start >= existing.start - 0.03 && hit.end <= existing.end + 0.03 &&
      hit.matchStart >= existing.matchStart - 0.03 && hit.matchEnd <= existing.matchEnd + 0.03
    )) continue;
    selected.push(hit);
    if (selected.length >= maxMatches) break;
  }
  return selected.sort((a, b) => a.start - b.start || a.matchStart - b.matchStart);
}

function renderRepeatedReadingList() {
  const marks = (state.reviewCaptions || []).filter(item =>
    item.type === "repeat-detected" && item.detectorScope === repeatedReadingScope
  );
  const summary = $("repeatedReadingSummary");
  if (summary) summary.textContent = marks.length
    ? `发现 ${marks.length} 处可能重复。相似度只用于找线索；请分别试听两处，确认后再手动处理，不会自动剪切或替换。`
    : "没有找到符合条件的重复片段。此功能只作试听提示，不会自动剪切或替换。";
  const list = $("repeatedReadingList");
  if (!list) return;
  const labels = { word: "词语重复", phrase: "短句重复", passage: "长句 / 多句重复" };
  list.innerHTML = marks.length ? marks.map(mark => `
    <article class="repeat-hit">
      <b>${escapeHtml(labels[mark.level] || "疑似重复")} · ${Math.round(Number(mark.similarity || 0) * 100)}% 词面相似</b>
      <p>前一处：${escapeHtml(mark.text || "")}</p>
      <p>后续：${escapeHtml(mark.matchText || "")}</p>
      <p class="small">${formatTime(mark.start, false)} – ${formatTime(mark.end, false)}；后续 ${formatTime(mark.matchStart, false)} – ${formatTime(mark.matchEnd, false)}</p>
      <div class="row">
        <button class="btn small" type="button" data-repeat-audition="${escapeHtml(mark.id)}" data-side="first">试听前一处</button>
        <button class="btn small" type="button" data-repeat-audition="${escapeHtml(mark.id)}" data-side="next">试听后一处</button>
        <button class="btn small" type="button" data-repeat-ignore="${escapeHtml(mark.id)}">忽略此标记</button>
      </div>
    </article>`).join("") : '<p class="small">当前识别字幕里没有符合条件的重复片段。</p>';
}

async function detectRepeatedReadingOnTimeline(button) {
  if (!state.editorActive) { toast("请先打开或新建工程"); return; }
  const transcript = state.autoTranscript || {};
  const transcriptId = String(transcript.id || "");
  const trackId = String(transcript.trackId || "");
  const captionIds = new Set(Array.isArray(transcript.captionIds) ? transcript.captionIds : []);
  let captions = (state.captions || []).filter(caption =>
    (!trackId || (caption.trackId || "caption") === trackId) &&
    (captionIds.size ? captionIds.has(caption.id) : !transcriptId || !caption.transcriptId || caption.transcriptId === transcriptId)
  );
  if (!captions.length) captions = (state.captions || []).filter(caption =>
    !trackId || (caption.trackId || "caption") === trackId
  );
  const words = tokenizeRepeatedReadingCaptions(captions, transcriptId, trackId || "caption");
  if (words.length < 3) {
    toast("没有找到带字级时间码的口播字幕。请先点“单独识别口播字幕”或“一键识别并匹配”。");
    return;
  }

  const previousText = button?.textContent || "检测重复朗读…";
  if (button) { button.disabled = true; button.textContent = "正在检查…"; }
  try {
    const scope = `${state.projectId || "project"}:${transcriptId || trackId || "caption"}`;
    const hits = findRepeatedReadingMatches(words);
    snapshot();
    state.reviewCaptions = (state.reviewCaptions || []).filter(item =>
      item.type !== "repeat-detected" || item.detectorScope !== scope
    );
    state.reviewCaptions.push(...hits.map(hit => ({
      ...hit,
      id: uid(),
      type: "repeat-detected",
      action: "review",
      detectorScope: scope,
      confirmedCut: false,
      start: Number(hit.start),
      end: Number(hit.end),
    })));
    repeatedReadingScope = scope;
    renderAll();
    renderRepeatedReadingList();
    $("repeatedReadingModal")?.classList.add("on");
    queueAutosave();
  } catch (error) {
    toast(error?.message || "重复朗读检测失败");
  } finally {
    if (button) { button.disabled = false; button.textContent = previousText; }
  }
}

$("closeRepeatedReading")?.addEventListener("click", () => $("repeatedReadingModal")?.classList.remove("on"));
$("clearRepeatedReading")?.addEventListener("click", () => {
  const before = state.reviewCaptions?.length || 0;
  const next = (state.reviewCaptions || []).filter(item =>
    item.type !== "repeat-detected" || item.detectorScope !== repeatedReadingScope
  );
  if (next.length !== before) snapshot();
  state.reviewCaptions = next;
  renderAll();
  renderRepeatedReadingList();
  queueAutosave();
});
$("stopRepeatedReadingAudition")?.addEventListener("click", () => {
  if (state.playing) void togglePlay();
});
$("repeatedReadingList")?.addEventListener("click", event => {
  const auditionButton = event.target.closest("[data-repeat-audition]");
  if (auditionButton) {
    const mark = state.reviewCaptions.find(item => item.id === auditionButton.dataset.repeatAudition);
    if (!mark) return;
    const next = auditionButton.dataset.side === "next";
    void auditionTimeRange(next ? mark.matchStart : mark.start, next ? mark.matchEnd : mark.end);
    return;
  }
  const ignoreButton = event.target.closest("[data-repeat-ignore]");
  if (ignoreButton) {
    snapshot();
    state.reviewCaptions = state.reviewCaptions.filter(item => item.id !== ignoreButton.dataset.repeatIgnore);
    renderAll();
    renderRepeatedReadingList();
    queueAutosave();
  }
});
