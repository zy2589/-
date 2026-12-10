function syncReviewCaptionTimesFromWords() {
  let aligned = 0;
  for (const review of state.reviewCaptions || []) {
    if (review.type !== 'mismatch') continue;
    const issueId = String(review.issueId || review.id || '');
    if (!issueId) continue;
    let entries = (state.captions || []).filter(caption =>
      (!review.captionTrackId || (caption.trackId || 'caption') === review.captionTrackId) &&
      (!review.sourceMediaId || !caption.sourceMediaId || caption.sourceMediaId === review.sourceMediaId))
      .flatMap(caption => (caption.words || []).map(word => ({caption,word})))
      .filter(entry => String(entry.word.issueId || '') === issueId && !entry.word.reviewDismissed && !entry.word.userKept);
    if (!entries.length) continue;
    const sameOwner = entries.filter(entry => entry.caption.ownerClipId === review.ownerClipId);
    if (sameOwner.length) entries = sameOwner;
    if (Number.isFinite(Number(review.sourceStart)) && Number.isFinite(Number(review.sourceEnd)) &&
        Number(review.sourceEnd) > Number(review.sourceStart)) {
      const sourceMatches = entries.filter(({word}) => Number.isFinite(Number(word.sourceStart)) &&
        Number.isFinite(Number(word.sourceEnd)) &&
        Math.min(Number(word.sourceEnd),Number(review.sourceEnd)) -
          Math.max(Number(word.sourceStart),Number(review.sourceStart)) > .001);
      if (sourceMatches.length) entries = sourceMatches;
    }
    const owners = new Set(entries.map(entry => entry.caption.ownerClipId || ''));
    if (owners.size > 1) continue;
    entries.sort((a,b)=>Number(a.word.start)-Number(b.word.start));
    const first = entries[0], last = entries.at(-1);
    const oldStart = Number(review.start), oldEnd = Number(review.end);
    review.start = Number(first.word.start);
    review.end = Number(last.word.end);
    review.words = entries.map(({word})=>({...word}));
    review.spokenText = entries.map(({word})=>word.recognizedDisplay || word.originalDisplay || word.display || '').join(' ').trim();
    review.text = review.spokenText;
    if (owners.size === 1 && first.caption.ownerClipId) {
      review.ownerClipId = first.caption.ownerClipId;
      review.ownerClipType = first.caption.ownerClipType || review.ownerClipType;
    }
    const sourceWords = entries.map(({word})=>word).filter(word=>
      Number.isFinite(Number(word.sourceStart)) && Number.isFinite(Number(word.sourceEnd)));
    if (sourceWords.length) {
      review.sourceStart = Math.min(...sourceWords.map(word=>Number(word.sourceStart)));
      review.sourceEnd = Math.max(...sourceWords.map(word=>Number(word.sourceEnd)));
    }
    if (Math.abs(oldStart-review.start)>.002 || Math.abs(oldEnd-review.end)>.002) aligned += 1;
  }
  if (aligned) console.warn('[caption-review] aligned stale mismatch timecodes to linked caption words', {count:aligned});
}

function deduplicateReviewCaptionMarkers() {
  const keyText = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const round = value => Number.isFinite(Number(value)) ? Number(value).toFixed(3) : '';
  const seen = new Map(), aliases = new Map(), unique = [];
  let removed = 0;
  for (const review of state.reviewCaptions || []) {
    const sourceRange = Number.isFinite(Number(review.sourceStart)) && Number.isFinite(Number(review.sourceEnd)) &&
      Number(review.sourceEnd) > Number(review.sourceStart)
      ? `src:${round(review.sourceStart)}:${round(review.sourceEnd)}`
      : `owner:${review.ownerClipId || ''}`;
    const key = [review.type || '',review.captionTrackId || '',review.sourceMediaId || '',sourceRange,
      round(review.start),round(review.end),keyText(review.spokenText || review.text),keyText(review.expectedText)].join('|');
    const existing = seen.get(key);
    if (!existing) { seen.set(key,review); unique.push(review); continue; }
    removed += 1;
    const keepIssueId = String(existing.issueId || existing.id || '');
    for (const oldId of [review.issueId,review.id].filter(Boolean))
      if (String(oldId) !== keepIssueId) aliases.set(String(oldId),keepIssueId);
    const words = new Map([...(existing.words || []),...(review.words || [])].map(word=>[
      [round(word.start),round(word.end),word.sourceStart == null ? '' : round(word.sourceStart),word.display || word.text || ''].join('|'),word,
    ]));
    if (words.size) existing.words = [...words.values()].sort((a,b)=>Number(a.start)-Number(b.start));
    existing.start = Math.min(Number(existing.start || 0),Number(review.start || 0));
    existing.end = Math.max(Number(existing.end || 0),Number(review.end || 0));
    if (!existing.spokenText && review.spokenText) existing.spokenText = review.spokenText;
    if (!existing.expectedText && review.expectedText) existing.expectedText = review.expectedText;
  }
  state.reviewCaptions = unique;
  if (aliases.size) for (const caption of state.captions || []) for (const word of caption.words || []) {
    const canonical = aliases.get(String(word.issueId || ''));
    if (canonical) word.issueId = canonical;
  }
  for (const field of ['issues','matchIssues']) {
    const seenIssues = new Set();
    state[field] = (state[field] || []).map(issue => {
      const canonical = aliases.get(String(issue.issueId || issue.id || ''));
      return canonical ? {...issue,id:canonical,issueId:canonical} : issue;
    }).filter(issue => {
      const id = String(issue.issueId || issue.id || '');
      if (!id) return true;
      if (seenIssues.has(id)) return false;
      seenIssues.add(id);
      return true;
    });
  }
  if (removed) console.warn('[caption-review] removed duplicate review markers', {count:removed,aliases:aliases.size});
}

// Keep every unresolved lexical difference visible on the review track,
// including older projects whose CC words did not have review clips.
function syncCaptionCorrectionReviews() {
  state.reviewCaptions ||= [];
  state.issues ||= [];
  syncReviewCaptionTimesFromWords();
  normalizeCaptionPhraseReviews();
  const resolved = new Set(correctExpandedCaptionWords(state.captions));
  const cosmetic = new Set();
  const repeatKey=text=>String(text||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const mild=correctHarmlessCaptionWords((state.captions||[]).flatMap(c=>c.words||[]),state.reviewCaptions);
  let mildIndex=0;for(const c of state.captions||[]){const previous=c.words||[];c.words=previous.map(()=>mild.words[mildIndex++]);if(c.words.some((word,index)=>word.display!==previous[index].display))c.text=joinCaptionWords(c.words);}
  for(const id of mild.resolvedIssueIds)resolved.add(id);
  for(const review of state.reviewCaptions){
    if(review.type!=='repeat' || /\s/.test(String(review.spokenText||'').trim()) || !repeatKey(review.spokenText))continue;
    const nearby=(state.captions||[]).filter(c=>(!review.sourceMediaId || !c.sourceMediaId || c.sourceMediaId===review.sourceMediaId) && (!review.captionTrackId || (c.trackId||'caption')===review.captionTrackId)).flatMap(c=>c.words||[]).filter(w=>w.end>review.start-1.2 && w.start<review.end+1.2).sort((a,b)=>a.start-b.start);
    const at=nearby.findIndex(w=>w.issueId===(review.issueId||review.id) && w.start<review.end && w.end>review.start);
    if(at<0)continue;
    const key=repeatKey(review.spokenText);
    const fragments=new Set([nearby[at-1],nearby[at+1]].filter(w=>w && repeatKey(w.display)===key && Number.isFinite(w.sourceStart) && Number.isFinite(w.sourceEnd) && w.sourceEnd-w.sourceStart<.06 && [...(state.videoLayers||[]),...(state.audioAssets||[])].some(media=>Math.abs(Number(media.sourceEnd)-w.sourceEnd)<.002 && w.start<media.end && w.end>media.end)));
    for(const caption of state.captions||[])if((caption.words||[]).some(w=>fragments.has(w))){caption.words=caption.words.filter(w=>!fragments.has(w));caption.text=joinCaptionWords(caption.words);if(caption.words.length){caption.start=caption.words[0].start;caption.end=caption.words.at(-1).end;}}
    const neighbors=[nearby[at-1],nearby[at+1]].filter(w=>w && !fragments.has(w));
    if(neighbors.length && !neighbors.some(w=>repeatKey(w.display)===key && Math.max(0,Math.max(w.start,nearby[at].start)-Math.min(w.end,nearby[at].end))<.6)) {
      resolved.add(review.issueId||review.id);
      for(const w of (state.captions||[]).flatMap(c=>c.words||[]))if(w.issueId===(review.issueId||review.id)){w.issueId='';w.issueType='';w.action='';w.reviewDismissed=true;}
    }
  }
  for (const caption of state.captions || []) {
    const contraction=correctContractionCaptionWords(caption.words || [],[...state.reviewCaptions,...state.issues]);
    const correction = correctNumericCaptionWords(contraction.words, [...state.reviewCaptions,...state.issues]);
    caption.words = correction.words;
    if (correction.words.some(w=>w.autoNumericCorrected || w.autoContractionCorrected || w.scriptureRestored)) caption.text = joinCaptionWords(correction.words);
    for (const id of contraction.resolvedIssueIds) resolved.add(id);
    for (const id of correction.resolvedIssueIds) resolved.add(id);
  }
  for (const word of (state.captions || []).flatMap(c=>c.words || [])) if (word.issueId) resolved.delete(word.issueId);
  // Older analyses sometimes kept additions only in the review lane.
  // Preserve that speech as green subtitle words before dropping its hint.
  for (const review of state.reviewCaptions) {
    if (!['addition','extra'].includes(review.type) || !review.pendingCaption || review.alreadyDisplayed) continue;
    const words = (review.words || []).map(word => ({...word,issueType:'addition',matchType:'spoken_addition',issueId:'',action:''}));
    if (!words.length) continue;
    const present = (state.captions || []).some(c => (c.words || []).some(w =>
      w.start < review.end && w.end > review.start && words.some(v => v.display === w.display)));
    if (!present) state.captions.push({id:uid(),start:review.start,end:review.end,
      text:words.map(w=>w.display).join(' '),words,trackId:review.captionTrackId || 'caption',
      ownerClipId:review.ownerClipId,ownerClipType:review.ownerClipType,
      sourceMediaId:review.sourceMediaId,sourceStart:review.sourceStart,sourceEnd:review.sourceEnd,
      transcriptId:review.transcriptId});
  }
  state.reviewCaptions = state.reviewCaptions.filter(review => {
    if (review.meaningImpact === 'same') { resolved.add(review.issueId || review.id); return false; }
    if (resolved.has(review.issueId || review.id)) return false;
    if (['addition','extra'].includes(review.type)) { resolved.add(review.issueId || review.id); return false; }
    if (review.type === 'mismatch' && captionCorrectionKey(review.spokenText) && captionCorrectionKey(review.expectedText) &&
        !captionCorrectionDiffers(review.spokenText, review.expectedText)) {
      resolved.add(review.issueId || review.id); cosmetic.add(review.issueId || review.id); return false;
    }
    if (!review.captionCorrectionReview) return true;
    const exists = (state.captions || []).some(caption => (caption.words || []).some(word =>
      word.issueId === review.issueId && !word.userKept && word.matchType !== 'edited' &&
      word.start < review.end && word.end > review.start));
    if (!exists) resolved.add(review.issueId);
    return exists;
  });
  state.issues = state.issues.filter(issue => !resolved.has(issue.id) && !['addition','extra'].includes(issue.type));
  state.matchIssues = (state.matchIssues || []).filter(issue => !resolved.has(issue.id) && !['addition','extra'].includes(issue.type));
  for (const caption of state.captions || []) {
    for (const word of caption.words || []) {
      if (cosmetic.has(word.issueId)) { if(word.acronymReviewId)word.reviewDismissed=true; word.issueId = ''; word.issueType = ''; word.action = ''; }
      if (word.semanticVariant || word.meaningReview?.meaningImpact === 'same' || word.autoMildCorrected || word.autoContractionCorrected || word.autoNumericCorrected || word.reviewDismissed || word.userKept || word.matchType === 'edited' || word.issueType === 'edited-timing') continue;
      const recognized = word.recognizedDisplay || word.originalDisplay || word.display || '';
      const expected = word.referenceExpected || word.expectedDisplay || '';
      const addition = ['addition','extra'].includes(word.issueType) || word.matchType === 'spoken_addition';
      if (addition) { word.issueType = 'addition'; word.matchType = 'spoken_addition'; word.issueId = ''; word.action = ''; continue; }
      if (!captionCorrectionDiffers(recognized, expected)) {
        if (word.issueType === 'mismatch') { word.issueType = ''; word.issueId = ''; word.action = ''; }
        continue;
      }
      if (word.issueType === 'repeat') continue;
      const existing = state.reviewCaptions.find(review =>
        (word.issueId && (review.issueId || review.id) === word.issueId) &&
        (!review.ownerClipId || review.ownerClipId === caption.ownerClipId) &&
        word.start < review.end && word.end > review.start);
      if (existing) continue;
      const id = word.issueId || uid();
      word.issueId = id;
      word.issueType = addition ? 'addition' : 'mismatch';
      word.expectedDisplay = expected;
      word.action = 'review';
      const review = {
        id: uid(), issueId: id, start: word.start, end: word.end,
        sourceStart: word.sourceStart, sourceEnd: word.sourceEnd,
        ownerClipId: caption.ownerClipId, ownerClipType: caption.ownerClipType,
        sourceMediaId: caption.sourceMediaId, captionTrackId: caption.trackId || 'caption',
        transcriptId: caption.transcriptId, trackId: 'review', type: word.issueType,
        action: 'review', spokenText: recognized, expectedText: expected,
        text: recognized, words: [{...word, display: recognized}],
        scripture: !!word.scriptureReference, alreadyDisplayed: true,
        needsAudioReview: true, confirmedCut: false,
        captionCorrectionReview: true,
      };
      state.reviewCaptions.push(review);
      if (!state.issues.some(issue => issue.id === id)) state.issues.push({...review, id});
    }
  }
  normalizeCaptionPhraseReviews();
  syncReviewCaptionTimesFromWords();
  deduplicateReviewCaptionMarkers();
  if (typeof syncReviewIssueTimes === 'function') syncReviewIssueTimes();
  for(const record of state.captionRecoveryArchive || [])for(const word of [...(record.caption?.words || []),...(record.word?[record.word]:[])])if(resolved.has(word.issueId)){word.issueId='';word.issueType='';word.action='';word.reviewDismissed=true;}
  if(reviewDetailsDialog?.open && !state.reviewCaptions.some(r=>r.id===reviewDetailsDialog.reviewId))reviewDetailsDialog.close();
}
function normalizeCaptionPhraseReviews() {
  const merged=mergeCaptionPhraseReviews(state.captions || [],state.reviewCaptions || []);
  state.reviewCaptions=merged.reviews;
  if (!merged.aliases.size) return;
  for (const field of ['issues','matchIssues']) {
    state[field]=(state[field] || []).filter(issue=>!merged.aliases.has(issue.id));
    for(const issue of state[field]) {
      const review=merged.reviews.find(r=>(r.issueId || r.id)===issue.id);
      if(review) Object.assign(issue,{start:review.start,end:review.end,spokenText:review.spokenText,expectedText:review.expectedText});
    }
  }
}

// A fixed hover card stays readable even for clips narrower than a word.
let reviewHoverCard;
const meaningReviewPending = new Set();
const meaningReviewFailures = new Map();
const meaningReviewTasks = new Map();
function loadCaptionMeaning(review,event,force=false){
  if(meaningReviewTasks.has(review.id))return meaningReviewTasks.get(review.id);
  const task=fetchCaptionMeaning(review,event,force);
  meaningReviewTasks.set(review.id,task);
  task.finally(()=>meaningReviewTasks.delete(review.id));
  return task;
}
async function fetchCaptionMeaning(review, event, force = false) {
  const context = captionMeaningContext(state.captions, review);
  const contextKey = JSON.stringify({spoken:review.spokenText,expected:review.expectedText,...context});
  const requestKey = review.id + ':' + contextKey;
  if (review.meaningContextKey && review.meaningContextKey !== contextKey) {
    review.spokenZh = ''; review.expectedZh = ''; review.meaningMode = '';
  }
  if (review.type !== 'mismatch' || (review.meaningVersion === 2 && review.meaningMode === 'context' &&
      review.meaningContextKey === contextKey && review.spokenZh && review.expectedZh) || meaningReviewPending.has(review.id) ||
      (!force && Date.now()-(meaningReviewFailures.get(requestKey)||0)<60000)) return;
  const project=state.projectId;
  const spoken=review.spokenText,expected=review.expectedText;
  let meaningTimeout;
  meaningReviewPending.add(review.id);
  review.meaningReviewStatus='loading';
  try {
    const fallback=await nativeCall('captionMeaningFallback',{items:[{id:review.id,spoken,expected,...context}]});
    const definition=fallback.items?.find(i=>i.id===review.id);
    if(definition && state.projectId===project){Object.assign(review,definition,{meaningReviewStatus:'dictionary'});refreshCaptionMeaningDialog();}
    const result=await Promise.race([nativeCall('reviewCaptionMeanings',{items:[{id:review.id,spoken,expected,...context}]}),new Promise((_,reject)=>{meaningTimeout=setTimeout(()=>reject(Error('中文查询超时')),20000);})]);
    const row=result.items?.find(i=>i.id===review.id);
    if (!row) {
      meaningReviewFailures.set(requestKey,Date.now());
      if (state.projectId===project) {
        review.meaningReviewStatus=result.status==='unavailable'?'unavailable':'failed';
        if (reviewHoverCard && !reviewHoverCard.hidden) reviewHoverCard.textContent=reviewClipTitle(review);
      }
      return;
    }
    const current=state.reviewCaptions.find(r=>r.id===review.id);
    if (state.projectId!==project || !current || current.spokenText!==spoken || current.expectedText!==expected ||
        JSON.stringify(captionMeaningContext(state.captions,current))!==JSON.stringify(context)) return;
    Object.assign(current,row,{meaningReviewStatus:result.status,spokenPhrase:context.spokenPhrase,expectedPhrase:context.expectedPhrase,meaningContextKey:contextKey});
    if (row.meaningMode === 'context') meaningReviewFailures.delete(requestKey);
    else meaningReviewFailures.set(requestKey,Date.now());
    for (const issue of state.issues) if (issue.id===(current.issueId || current.id)) Object.assign(issue,row,{id:issue.id});
    for (const caption of state.captions) for (const word of caption.words || []) if (word.issueId===(current.issueId || current.id)) {
      word.meaningReview={...row,spokenText:spoken,expectedText:expected,type:'mismatch'};
      if (row.meaningImpact==='same') {word.issueType='';word.issueId='';word.action='';word.matchType='match';}
    }
    renderTimeline();renderCaptionInspector(true);renderAutoTranscript();queueAutosave();
    if (row.meaningImpact!=='same') {
      if (reviewHoverCard && !reviewHoverCard.hidden && reviewHoverCard.dataset.reviewId === current.id) reviewHoverCard.textContent=reviewClipTitle(current);
    } else hideReviewHoverCard();
  } catch {
    meaningReviewFailures.set(requestKey,Date.now());
    review.meaningReviewStatus='failed';
    if (reviewHoverCard && !reviewHoverCard.hidden && reviewHoverCard.dataset.reviewId === review.id) reviewHoverCard.textContent=reviewClipTitle(review);
  }
  finally {clearTimeout(meaningTimeout);meaningReviewPending.delete(review.id);refreshCaptionMeaningDialog();}
}
function hideReviewHoverCard() { if (reviewHoverCard) reviewHoverCard.hidden = true; }
function showReviewHoverCard(event) {
  const clip = event.target.closest?.('.clip[data-type="review"]');
  const review = clip && state.reviewCaptions.find(item => item.id === clip.dataset.id);
  if (!review) { hideReviewHoverCard(); return; }
  if (!reviewHoverCard) {
    reviewHoverCard = document.createElement('div');
    reviewHoverCard.className = 'review-hover-card';
    reviewHoverCard.setAttribute('role', 'tooltip');
    document.body.appendChild(reviewHoverCard);
  }
  reviewHoverCard.dataset.reviewId = review.id;
  reviewHoverCard.textContent = reviewClipTitle(review);
  reviewHoverCard.hidden = false;
  const bounds = reviewHoverCard.getBoundingClientRect();
  reviewHoverCard.style.left = `${Math.max(8, Math.min(event.clientX + 12, window.innerWidth - bounds.width - 8))}px`;
  reviewHoverCard.style.top = `${Math.max(8, event.clientY - bounds.height - 12)}px`;
}
$("timelineContent").addEventListener('pointermove', showReviewHoverCard);
$("timelineContent").addEventListener('pointerleave', hideReviewHoverCard);
$("timelineContent").addEventListener('pointerdown', hideReviewHoverCard);
$("timelineScroll").addEventListener('scroll', hideReviewHoverCard);

let reviewDetailsDialog = null;
function showReviewDetails(id) {
  const review = state.reviewCaptions.find(r => r.id === id || r.issueId === id);
  if (!review) return;
  hideReviewHoverCard();
  if (!reviewDetailsDialog) {
    reviewDetailsDialog = document.createElement('dialog');
    reviewDetailsDialog.className = 'review-details-dialog';
    reviewDetailsDialog.setAttribute('aria-label', '字幕差异详情');
    let pressedOutside = false;
    const outside = event => {
      const bounds = reviewDetailsDialog.getBoundingClientRect();
      return event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom;
    };
    reviewDetailsDialog.addEventListener('pointerdown', event => { pressedOutside = event.target === reviewDetailsDialog && outside(event); });
    reviewDetailsDialog.addEventListener('click', event => {
      if (pressedOutside && event.target === reviewDetailsDialog && outside(event)) reviewDetailsDialog.close();
      pressedOutside = false;
    });
    document.body.appendChild(reviewDetailsDialog);
  }
  reviewDetailsDialog.reviewId = review.id;
  reviewDetailsDialog.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = reviewClipTitle(review).split('\n')[0];
  const detail = document.createElement('p');
  detail.className = 'review-details-text';
  detail.textContent = reviewClipDetails(review);
  const actions = document.createElement('div');
  actions.className = 'review-details-actions';
  const button = (label, action) => {
    const element = document.createElement('button');
    element.className = 'btn small'; element.textContent = label;
    element.onclick = action; actions.appendChild(element);
  };
  if (review.type === 'repeat-detected') {
    button('试听前一处', () => { void auditionTimeRange(review.start, review.end); });
    button('试听后一处', () => { void auditionTimeRange(review.matchStart, review.matchEnd); });
    button('忽略此标记', () => {
      reviewDetailsDialog.close();
      snapshot();
      state.reviewCaptions = state.reviewCaptions.filter(item => item.id !== review.id);
      renderAll();
      queueAutosave();
    });
    button('关闭', () => reviewDetailsDialog.close());
    reviewDetailsDialog.append(heading, detail, actions);
    if (!reviewDetailsDialog.open) reviewDetailsDialog.showModal();
    return;
  }
  const ordered=state.reviewCaptions.filter(r=>['mismatch','repeat','missing'].includes(r.type)).sort((a,b)=>a.start-b.start);
  const position=ordered.findIndex(r=>r.id===review.id);
  if(position>0)button('上一处',()=>showReviewDetails(ordered[position-1].id));
  if(position>=0 && position<ordered.length-1)button('下一处',()=>showReviewDetails(ordered[position+1].id));
  button('试听', () => { reviewDetailsDialog.close(); auditionReviewSegment(review.id); });
  if (review.type === 'mismatch') button('选择字幕版本', () => { reviewDetailsDialog.close(); void chooseMismatchVersion(review.id); });
  else if (review.type !== 'missing' && review.action !== 'missing')
    button('使用识别文案', () => { if(replaceReviewCaption(review.id,'spoken')) reviewDetailsDialog.close(); });
  button('忽略提示', () => { reviewDetailsDialog.close(); snapshot(); dismissReviewHints([review.id]); });
  button('关闭', () => reviewDetailsDialog.close());
  reviewDetailsDialog.append(heading, detail, actions);
  if (!reviewDetailsDialog.open) reviewDetailsDialog.showModal();
}
