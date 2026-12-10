let openProjectTabs = [];
let projectTabSwitchBusy = false;
let openTabsMatchBusy = false;
let openTabsExportBusy = false;
const openProjectBackgroundExportJobs = window.openProjectBackgroundExportJobs || new Map();
window.openProjectBackgroundExportJobs = openProjectBackgroundExportJobs;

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
    select.disabled = projectTabSwitchBusy || openTabsMatchBusy || openTabsExportBusy;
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
    close.disabled = projectTabSwitchBusy || openTabsMatchBusy || openTabsExportBusy;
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
  if ((openTabsMatchBusy || openTabsExportBusy) && !allowBatch) return;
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
  if (projectTabSwitchBusy || openTabsMatchBusy || openTabsExportBusy) return;
  const index = openProjectTabs.findIndex(project => project.id === id);
  if (index < 0) return;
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
  const originalProjectId = state.projectId;
  const projectIds = openProjectTabs.map(project => project.id);
  renderOpenProjectTabs();
  try {
    for (const id of projectIds) {
      if (!openProjectTabs.some(project => project.id === id)) continue;
      if (state.projectId !== id) {
        await activateOpenProjectTab(id, { allowBatch: true });
        if (state.projectId !== id) continue;
      }
      try { await matchScript(); } catch { /* Continue to the next open project. */ }
    }
  } finally {
    if (originalProjectId && state.projectId !== originalProjectId && openProjectTabs.some(project => project.id === originalProjectId)) {
      await activateOpenProjectTab(originalProjectId, { allowBatch: true });
    }
    openTabsMatchBusy = false;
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
