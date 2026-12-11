let openProjectTabs = [];
let projectTabSwitchBusy = false;
let openTabsMatchBusy = false;
let openTabsMatchPreparing = false;
let openTabsExportBusy = false;
const openProjectBackgroundExportJobs = window.openProjectBackgroundExportJobs || new Map();
window.openProjectBackgroundExportJobs = openProjectBackgroundExportJobs;
const openProjectBackgroundMatchJobs = window.openProjectBackgroundMatchJobs || new Map();
window.openProjectBackgroundMatchJobs = openProjectBackgroundMatchJobs;

function cloneProjectMatchData(data) {
  try { return structuredClone(data || {}); }
  catch { return JSON.parse(JSON.stringify(data || {})); }
}

function withIsolatedProjectMatchState(projectData, callback) {
  const activeState = { ...state };
  const data = cloneProjectMatchData(projectData);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, data, {
    videoLayers: data.videoLayers || [],
    libraryAssets: data.libraryAssets || [],
    hiddenLibraryPaths: data.hiddenLibraryPaths || [],
    audioAssets: data.audioAssets || [],
    images: data.images || [],
    titles: data.titles || [],
    captions: data.captions || [],
    reviewCaptions: data.reviewCaptions || [],
    issues: data.issues || [],
    matchIssues: data.matchIssues || data.issues || [],
    removals: data.removals || [],
    manualCuts: data.manualCuts || [],
    audioCuts: data.audioCuts || [],
    mainAudioRemovals: data.mainAudioRemovals || data.removals || [],
    mainAudioManualCuts: data.mainAudioManualCuts || data.manualCuts || [],
    mainVideoClipOffsets: data.mainVideoClipOffsets || {},
    mainAudioClipOffsets: data.mainAudioClipOffsets || {},
    mainAudioTrackMap: data.mainAudioTrackMap || {},
    trackLocks: data.trackLocks || {},
    trackSyncLocks: data.trackSyncLocks || {},
    captionLines: data.captionLines || 1,
    captionStyle: data.captionStyle || {},
    captionTransform: data.captionTransform || { scale: 1, width: Number(data.width) || 1080 },
    audio: { speed: 1, ...(data.audio || {}) },
    avLinked: data.avLinked !== false,
    sourceDuration: Number(data.sourceDuration || 0),
    width: Number(data.width || 1080),
    height: Number(data.height || 1920),
    naturalCaptionPunctuation: typeof window.__captionWorkflowPreferences?.naturalCaptionPunctuation === 'boolean'
      ? window.__captionWorkflowPreferences.naturalCaptionPunctuation
      : data.naturalCaptionPunctuation !== false,
  });
  try {
    return callback();
  } finally {
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, activeState);
  }
}

function backgroundMatchMediaSignature(items = []) {
  return (items || []).map(item => [
    item.id || '', item.path || '', item.sourceMediaId || '', item.trackId || '',
    Number(item.start || 0), Number(item.end || 0), Number(item.sourceStart || 0),
    Number(item.sourceEnd || 0), Number(item.playbackRate || 0),
  ]);
}

function backgroundMatchContextSignature(data = {}) {
  const workflowPunctuation = window.__captionWorkflowPreferences?.naturalCaptionPunctuation;
  return JSON.stringify({
    script: String(data.script || data.autoCaptionScript || '').trim(),
    manuscriptLanguage: String(data.manuscriptLanguage || 'en'),
    video: [data.video?.path || '', Number(data.sourceDuration || 0)],
    timeline: [data.avLinked, data.audio?.speed, data.removals, data.manualCuts,
      data.mainAudioRemovals, data.mainAudioManualCuts, data.audioCuts,
      data.mainTimelineOffset, data.mainAudioTimelineOffset,
      data.mainVideoClipOffsets, data.mainAudioClipOffsets,
      backgroundMatchMediaSignature(data.videoLayers),
      backgroundMatchMediaSignature(data.audioAssets)],
    captions: [data.captions || [], data.autoTranscript || null,
      data.reviewCaptions || [], data.issues || [], data.matchIssues || []],
    settings: [data.captionLines,
      typeof workflowPunctuation === 'boolean' ? workflowPunctuation : data.naturalCaptionPunctuation,
      data.captionStyle,
      data.captionTransform, data.width, data.height, data.trackLocks, data.trackSyncLocks],
  });
}

const backgroundMatchSavedFields = [
  'recognizedText', 'recognizedTextCleared', 'issues', 'matchIssues',
  'alignmentOperations', 'alignmentDuration', 'captions', 'autoTranscript', 'reviewCaptions',
];

function mergeBackgroundMatchResult(projectData, result, groupedCaptions, sourceClips) {
  return withIsolatedProjectMatchState(projectData, () => {
    state.recognizedText = result.transcript || '';
    state.recognizedTextCleared = false;
    const targetTrack = state.autoTranscript?.trackId || 'caption';
    const targetCaptions = state.captions.filter(caption => (caption.trackId || 'caption') === targetTrack);
    const deletedSources = targetCaptions.length ? state.autoTranscript?.deletedSources || [] : [];
    const otherCaptions = state.captions.filter(caption => (caption.trackId || 'caption') !== targetTrack);
    const otherReviews = state.reviewCaptions.filter(review => review.captionTrackId && review.captionTrackId !== targetTrack);
    const otherReviewIds = new Set(otherReviews.map(review => review.issueId || review.id));
    const otherIssues = (state.issues || []).filter(issue => otherReviewIds.has(issue.id));
    state.issues = [...otherIssues, ...(result.issues || [])];
    state.matchIssues = (result.issues || []).map(issue => ({ ...issue }));
    state.alignmentOperations = result.operations || [];
    state.alignmentDuration = Number(result.outputDuration || state.sourceDuration || 0);
    const reconciliation = reconcileCaptionAdditions(
      bindMatchedCaptionSources(groupedCaptions, sourceClips),
      targetCaptions,
      state.autoTranscript?.additionBaseline || [],
      state.autoTranscript?.editBaseline || [],
      deletedSources,
    );
    const binding = bindGeneratedTranscript(reconciliation.captions, targetTrack);
    state.captions = [...otherCaptions, ...reconciliation.captions];
    state.autoTranscript = {
      ...binding,
      deletedSources,
      additionBaseline: reconciliation.baseline,
      editBaseline: reconciliation.editBaseline,
      trackId: state.autoTranscript?.trackId || 'caption',
      text: state.recognizedText,
      sourcePath: state.video.path,
      sourceSegments: result.sourceSegments || [],
      scriptAssisted: true,
      panelOpen: true,
    };
    state.reviewCaptions = (result.reviewCaptions || []).filter(review =>
      ['missing', 'mismatch', 'repeat'].includes(review.type),
    ).filter(review => !reconciliation.resolvedIssueIds.has(review.issueId || review.id));
    state.reviewCaptions = [...otherReviews, ...bindMatchedReviewSources(state.reviewCaptions, sourceClips)
      .map(review => ({ ...review, transcriptId: binding.id, captionTrackId: state.autoTranscript.trackId }))];
    state.issues = state.issues.filter(issue => !reconciliation.resolvedIssueIds.has(issue.id));
    state.matchIssues = state.matchIssues.filter(issue => !reconciliation.resolvedIssueIds.has(issue.id));
    return Object.fromEntries(backgroundMatchSavedFields.map(key => [key, cloneProjectMatchData(state[key])]));
  });
}

async function readOpenProjectMatchData(projectId) {
  if (state.editorActive && state.projectId === projectId) {
    await flushAutoSave();
    return { id: projectId, name: state.projectName, data: projectData() };
  }
  return nativeCall('loadProject', projectId);
}

async function applyBackgroundMatchResult(job, result) {
  const beforeGrouping = await readOpenProjectMatchData(job.id);
  const beforeData = beforeGrouping?.data || beforeGrouping || {};
  if (backgroundMatchContextSignature(beforeData) !== job.contextSignature)
    return { state: 'stale', name: job.name };
  let groupedCaptions = result.captions || [];
  if (groupedCaptions.length) {
    try {
      const layout = withIsolatedProjectMatchState(beforeData, () => captionLayoutPayload(beforeData.captionLines));
      groupedCaptions = unwrap(await window.native.regroupCaptions({ captions: groupedCaptions, ...layout })) || groupedCaptions;
    } catch { /* Keep the analysis captions if grouping is unavailable. */ }
  }
  const latestRecord = await readOpenProjectMatchData(job.id);
  const latestData = latestRecord?.data || latestRecord || {};
  if (backgroundMatchContextSignature(latestData) !== job.contextSignature)
    return { state: 'stale', name: job.name };
  const updates = mergeBackgroundMatchResult(latestData, result, groupedCaptions, job.sourceClips);
  const savedData = { ...latestData, ...updates };
  await nativeCall('saveProjectSnapshot', {
    projectId: job.id,
    projectName: latestRecord?.name || job.name,
    data: savedData,
  });
  if (state.editorActive && state.projectId === job.id &&
      backgroundMatchContextSignature(projectData()) === job.contextSignature) {
    snapshot();
    Object.assign(state, updates);
    renderAll();
    queueAutosave();
  }
  return { state: 'completed', name: job.name };
}

function renderOpenProjectTabs() {
  const bar = $('openProjectTabs');
  const strip = $('projectTabStrip');
  if (!bar || !strip) return;
  bar.replaceChildren();
  bar.hidden = !openProjectTabs.length;
  strip.hidden = !openProjectTabs.length;
  const matchAll = $('matchAllOpenProjects');
  if (matchAll) {
    matchAll.hidden = openProjectTabs.length < 2;
    matchAll.disabled = openTabsMatchBusy || openTabsExportBusy || projectTabSwitchBusy;
  }
  const exportAll = $('exportAllOpenProjects');
  if (exportAll) {
    exportAll.hidden = openProjectTabs.length < 2;
    exportAll.disabled = openTabsExportBusy || openTabsMatchBusy || projectTabSwitchBusy;
  }
  for (const project of openProjectTabs) {
    const active = state.editorActive && state.projectId === project.id;
    const wrapper = document.createElement('div');
    wrapper.className = `project-tab${active ? ' active' : ''}`;
    wrapper.setAttribute('role', 'presentation');
    const select = document.createElement('button');
    select.className = 'project-tab-select';
    select.type = 'button';
    select.setAttribute('role', 'tab');
    select.setAttribute('aria-selected', String(active));
    select.title = project.name;
    select.disabled = projectTabSwitchBusy || openTabsExportBusy || (openTabsMatchBusy && openTabsMatchPreparing);
    const name = document.createElement('span');
    name.className = 'project-tab-name';
    name.textContent = project.name || '未命名工程';
    select.append(name);
    select.onclick = () => { void activateOpenProjectTab(project.id); };
    const close = document.createElement('button');
    close.className = 'project-tab-close';
    close.type = 'button';
    close.textContent = '×';
    close.title = '关闭标签（不会删除工程）';
    close.setAttribute('aria-label', `关闭工程标签：${project.name || '未命名工程'}`);
    close.disabled = projectTabSwitchBusy || openTabsExportBusy || openProjectBackgroundMatchJobs.has(project.id);
    close.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      void closeOpenProjectTab(project.id);
    };
    wrapper.append(select, close);
    bar.append(wrapper);
  }
  updateProjectTabScrollControls();
  const reveal = bar.querySelector('.project-tab.active') || bar.lastElementChild;
  if (reveal) requestAnimationFrame(() => {
    if (!bar.clientWidth || !reveal.isConnected) return;
    const barRect = bar.getBoundingClientRect();
    const tabRect = reveal.getBoundingClientRect();
    if (tabRect.left < barRect.left) bar.scrollBy({ left: tabRect.left - barRect.left - 8, behavior: 'smooth' });
    else if (tabRect.right > barRect.right) bar.scrollBy({ left: tabRect.right - barRect.right + 8, behavior: 'smooth' });
    updateProjectTabScrollControls();
  });
}

function updateProjectTabScrollControls() {
  const bar = $('openProjectTabs');
  const previous = $('projectTabsPrev');
  const next = $('projectTabsNext');
  if (!bar || !previous || !next) return;
  const canScroll = bar.scrollWidth > bar.clientWidth + 1;
  previous.hidden = !canScroll || bar.scrollLeft <= 1;
  next.hidden = !canScroll || bar.scrollLeft + bar.clientWidth >= bar.scrollWidth - 1;
}

const openProjectTabScroller = $('openProjectTabs');
openProjectTabScroller?.addEventListener('scroll', updateProjectTabScrollControls, { passive: true });
window.addEventListener('resize', updateProjectTabScrollControls);
$('projectTabsPrev')?.addEventListener('click', () => {
  const bar = $('openProjectTabs');
  if (bar) bar.scrollBy({ left: -Math.max(200, Math.round(bar.clientWidth * 0.72)), behavior: 'smooth' });
});
$('projectTabsNext')?.addEventListener('click', () => {
  const bar = $('openProjectTabs');
  if (bar) bar.scrollBy({ left: Math.max(200, Math.round(bar.clientWidth * 0.72)), behavior: 'smooth' });
});
openProjectTabScroller?.addEventListener('wheel', event => {
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && openProjectTabScroller.scrollWidth > openProjectTabScroller.clientWidth) {
    openProjectTabScroller.scrollLeft += event.deltaY;
    event.preventDefault();
  }
}, { passive: false });

function syncOpenProjectTab(id, name) {
  if (!id) return;
  const existing = openProjectTabs.find(project => project.id === id);
  if (existing) existing.name = name || existing.name || '未命名工程';
  else openProjectTabs.push({ id, name: name || '未命名工程' });
  renderOpenProjectTabs();
}

async function activateOpenProjectTab(id, { allowBatch = false } = {}) {
  if ((openTabsExportBusy || (openTabsMatchBusy && openTabsMatchPreparing)) && !allowBatch) return;
  if (!id || id === state.projectId || projectTabSwitchBusy) return;
  if (!openProjectTabs.some(project => project.id === id)) return;
  if (state.exportPreparing) {
    toast('导出任务正在准备，后台任务启动后即可切换工程标签');
    return;
  }
  if (window.mediaOperationBusy) {
    toast('请先完成当前素材处理，再切换工程');
    return;
  }
  projectTabSwitchBusy = true;
  renderOpenProjectTabs();
  try {
    if (state.playing && typeof togglePlay === 'function') await togglePlay();
    await flushAutoSave();
    if (state.exportPreparing) {
      toast('导出任务正在准备，后台任务启动后即可切换工程标签');
      return;
    }
    const record = await nativeCall('loadProject', id);
    await enterProject(record);
  } catch (error) {
    toast(`切换工程失败：${error.message || error}`);
  } finally {
    projectTabSwitchBusy = false;
    renderOpenProjectTabs();
  }
}

async function closeOpenProjectTab(id) {
  if (projectTabSwitchBusy || openTabsExportBusy) return;
  const index = openProjectTabs.findIndex(project => project.id === id);
  if (index < 0) return;
  if (openProjectBackgroundMatchJobs.has(id)) {
    toast('该工程正在后台匹配，完成前不能关闭它');
    return;
  }
  const isActive = state.editorActive && state.projectId === id;
  if ((state.exportPreparing && state.exportPreparingProjectId === id) ||
      (state.exportJobId && state.exportProjectId === id) ||
      [...openProjectBackgroundExportJobs.values()].some(job => job.projectId === id)) {
    toast('该工程正在后台导出，导出完成前不能关闭它');
    return;
  }
  if (isActive) {
    if (window.mediaOperationBusy) {
      toast('请先完成当前素材处理，再关闭工程标签');
      return;
    }
    const next = openProjectTabs[index + 1] || openProjectTabs[index - 1];
    try {
      if (next) {
        await activateOpenProjectTab(next.id);
        if (state.projectId === id) return;
      } else {
        await backToHome();
      }
    } catch (error) {
      toast(`关闭工程标签失败：${error.message || error}`);
      return;
    }
  }
  openProjectTabs = openProjectTabs.filter(project => project.id !== id);
  renderOpenProjectTabs();
}

$('matchAllOpenProjects')?.addEventListener('click', async () => {
  if (openTabsMatchBusy || openTabsExportBusy || openProjectTabs.length < 2) return;
  if (state.exportPreparing || state.exportJobId || window.mediaOperationBusy || captionAnalysisActive) {
    toast('请先完成当前字幕或素材处理，再使用一键匹配');
    return;
  }
  openTabsMatchBusy = true;
  openTabsMatchPreparing = true;
  const projectIds = openProjectTabs.map(project => project.id);
  const button = $('matchAllOpenProjects');
  const originalButtonText = button?.textContent || '所有打开工程一键匹配';
  let skipped = 0;
  let failed = 0;
  let updated = 0;
  for (const project of openProjectTabs) openProjectBackgroundMatchJobs.set(project.id, { state: 'preparing' });
  renderOpenProjectTabs();
  try {
    if (button) button.textContent = '准备后台匹配…';
    await flushAutoSave();
    const records = await Promise.all(projectIds.map(async id => {
      try { return { id, record: await nativeCall('loadProject', id) }; }
      catch (error) { return { id, error }; }
    }));
    const currentProjectSnapshot = state.editorActive
      ? { id: state.projectId, name: state.projectName, data: projectData() }
      : null;
    const candidates = [];
    for (const { id, record, error } of records) {
      if (error || !record) {
        failed += 1;
        openProjectBackgroundMatchJobs.delete(id);
        continue;
      }
      const sourceRecord = currentProjectSnapshot?.id === id ? currentProjectSnapshot : record;
      const data = cloneProjectMatchData(sourceRecord.data || sourceRecord);
      data.projectId = record.id || data.projectId || id;
      data.projectName = sourceRecord.name || record.name || data.projectName || openProjectTabs.find(project => project.id === id)?.name || '未命名工程';
      const script = String(data.script || data.autoCaptionScript || '').trim();
      if (!data.video?.path || !script) {
        skipped += 1;
        openProjectBackgroundMatchJobs.delete(id);
        continue;
      }
      const locked = withIsolatedProjectMatchState(data, () =>
        !!data.autoTranscript?.trackId && isTrackLocked(data.autoTranscript.trackId),
      );
      if (locked) {
        skipped += 1;
        openProjectBackgroundMatchJobs.delete(id);
        continue;
      }
      const sourceClips = withIsolatedProjectMatchState(data, () => manuscriptSourceClips());
      if (!sourceClips.length) {
        skipped += 1;
        openProjectBackgroundMatchJobs.delete(id);
        continue;
      }
      candidates.push({
        id,
        name: data.projectName,
        data,
        script,
        sourceClips,
        contextSignature: backgroundMatchContextSignature(data),
      });
    }
    if (!candidates.length) {
      toast(`没有工程可以匹配：${skipped} 个跳过，${failed} 个读取失败`);
      return;
    }
    const model = unwrap(await window.native.modelStatus());
    if (!model.ready && !model.installed) {
      const preferred = model.preferredEngine || model.engine;
      if (preferred === 'gemini') throw new Error('请保存 Gemini API Key，或配置 Vertex Key / 服务账号');
      if (preferred === 'deepgram') throw new Error('请先保存 Deepgram API Key');
      if (preferred === 'local') throw new Error('请先下载当前选的本地 Whisper 模型');
      throw new Error('请先保存 Groq API Key，或把听写改成本地 / Deepgram / Gemini');
    }
    const started = await Promise.all(candidates.map(async job => {
      try {
        const { jobId } = unwrap(await window.native.startScriptAnalysis({
          inputPath: job.data.video.path,
          duration: job.data.sourceDuration,
          script: job.script,
          scriptLanguage: job.data.manuscriptLanguage || '',
          removals: [],
          sourceClips: job.sourceClips,
          alignmentOnly: false,
          forceRecognition: false,
          captionLines: job.data.captionLines || 1,
          naturalPunctuation: typeof window.__captionWorkflowPreferences?.naturalCaptionPunctuation === 'boolean'
            ? window.__captionWorkflowPreferences.naturalCaptionPunctuation
            : job.data.naturalCaptionPunctuation !== false,
        }));
        job.jobId = jobId;
        openProjectBackgroundMatchJobs.set(job.id, { state: 'running', jobId });
        return { job };
      } catch (error) {
        failed += 1;
        openProjectBackgroundMatchJobs.delete(job.id);
        return { job, error };
      }
    }));
    const runningJobs = started.filter(item => item.jobId || item.job?.jobId).map(item => item.job);
    openTabsMatchPreparing = false;
    renderOpenProjectTabs();
    if (button) button.textContent = `后台匹配 0/${runningJobs.length}`;
    if (!runningJobs.length) {
      toast(`后台匹配未能启动：${failed} 个失败，${skipped} 个跳过`);
      return;
    }
    let finished = 0;
    const results = await Promise.all(runningJobs.map(async job => {
      try {
        while (true) {
          await new Promise(resolve => setTimeout(resolve, 600));
          const status = unwrap(await window.native.scriptAnalysisStatus(job.jobId));
          const marker = openProjectBackgroundMatchJobs.get(job.id);
          if (marker) marker.progress = Number(status.progress || 0);
          if (status.state === 'completed') return await applyBackgroundMatchResult(job, status.result || {});
          if (status.state === 'failed') throw new Error(status.error || '匹配失败');
          if (status.state === 'cancelled') throw new Error('匹配任务已取消');
        }
      } catch (error) {
        return { state: 'failed', name: job.name, error: error.message || String(error) };
      } finally {
        finished += 1;
        if (button) button.textContent = `后台匹配 ${finished}/${runningJobs.length}`;
        openProjectBackgroundMatchJobs.delete(job.id);
        renderOpenProjectTabs();
      }
    }));
    updated = results.filter(result => result.state === 'completed').length;
    skipped += results.filter(result => result.state === 'stale').length;
    failed += results.filter(result => result.state === 'failed').length;
    const details = results.filter(result => result.state === 'failed').slice(0, 2)
      .map(result => `${result.name}：${result.error}`).join('；');
    toast(`后台并行匹配完成：${updated} 个已更新，${skipped} 个跳过，${failed} 个失败${details ? `（${details}）` : ''}`);
  } catch (error) {
    toast(error.message || String(error));
  } finally {
    openTabsMatchPreparing = false;
    for (const id of projectIds) openProjectBackgroundMatchJobs.delete(id);
    openTabsMatchBusy = false;
    if (button) button.textContent = originalButtonText;
    renderOpenProjectTabs();
  }
});

$('exportAllOpenProjects')?.addEventListener('click', async () => {
  if (openTabsExportBusy || openTabsMatchBusy || openProjectTabs.length < 2) return;
  if (state.exportPreparing || state.exportJobId || window.mediaOperationBusy || captionAnalysisActive) {
    toast('请先完成当前导出、字幕或素材处理，再使用一键导出');
    return;
  }
  openTabsExportBusy = true;
  const originalProjectId = state.projectId;
  const projectIds = openProjectTabs.map(project => project.id);
  let started = 0;
  let skipped = 0;
  renderOpenProjectTabs();
  try {
    for (const id of projectIds) {
      if (!openProjectTabs.some(project => project.id === id)) continue;
      if (state.projectId !== id) {
        await activateOpenProjectTab(id, { allowBatch: true });
        if (state.projectId !== id) continue;
      }
      const projectName = openProjectTabs.find(project => project.id === id)?.name || '未命名工程';
      if (!state.video) {
        skipped += 1;
        toast(`工程「${projectName}」没有主视频，已跳过`);
        continue;
      }
      try {
        updateExportProgressIndicator(`准备导出：${projectName}`, true);
        restoreExportDevice();
        await restoreAllExportPreferences();
        $('exportName').value = `${state.video.name.replace(/\.[^.]+$/, '')}-Edited`;
        $('exportResolution').value = 'current';
        const result = await exportVideo({ direct: true, background: true, projectName });
        if (result?.ok) started += 1;
        else {
          skipped += 1;
          toast(`工程「${projectName}」未能启动导出：${result?.error || '请检查工程素材和导出设置'}`);
        }
      } catch (error) {
        skipped += 1;
        toast(`工程「${projectName}」导出失败：${error?.message || error}`);
      }
    }
  } finally {
    if (originalProjectId && state.projectId !== originalProjectId && openProjectTabs.some(project => project.id === originalProjectId)) {
      await activateOpenProjectTab(originalProjectId, { allowBatch: true });
    }
    openTabsExportBusy = false;
    renderOpenProjectTabs();
    renderOpenProjectBackgroundExports();
    if (started) toast(`已启动 ${started} 个后台导出任务${skipped ? `，${skipped} 个工程跳过` : ''}`);
  }
});

function removeOpenProjectTab(id) {
  if (state.editorActive && state.projectId === id) return;
  openProjectTabs = openProjectTabs.filter(project => project.id !== id);
  renderOpenProjectTabs();
}

window.syncOpenProjectTab = syncOpenProjectTab;
window.removeOpenProjectTab = removeOpenProjectTab;
