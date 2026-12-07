import {randomUUID} from 'node:crypto';
import {surplusTakeIssues} from './repeated-takes.mjs';
import {captionTextDiffers,captionReviewDiffers,captionComparisonKey,correctContractionCaptionWords} from '../caption-comparison.mjs';
import {correctNumericCaptionWords} from '../numeric-caption-correction.mjs';

// One policy for CC, manuscript matching and batch editing. Review annotations
// never remove spoken captions or manufacture audio for missing manuscript words.
export function pendingCaptionPlan(aligned = {}) {
  const operations=aligned.operations || [];
  const firstExpectedIndex=operations.findIndex(op=>op.expected);
  const lastExpectedIndex=operations.findLastIndex(op=>op.expected);
  const operationIndexesForIssue=issue=>operations.map((op,index)=>({op,index})).filter(({op})=>op.spoken&&
    Number(op.spoken.start)<Number(issue.end)&&Number(op.spoken.end)>Number(issue.start)).map(item=>item.index);
  const issueOverlapsOperation=(issue,op)=>!!(op?.spoken&&Number(op.spoken.start)<Number(issue.end)&&Number(op.spoken.end)>Number(issue.start));
  const sentences=[];let sentence=[];
  for(const op of operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript)){
    if(op.type!=='filler'||sentence.length)sentence.push(op.spoken);
    if(/[.!?。！？]["'”’)]*$/.test(op.spoken.display||'')){if(sentence.length)sentences.push(sentence);sentence=[];}
  }
  if(sentence.length)sentences.push(sentence);
  const key=words=>words.map(w=>String(w.norm||w.display).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')).join(' ');
  const normalizeRepeat=issue=>{
    if(issue.type!=='repeat')return issue;
    const copies=sentences.filter(words=>words.length>=3&&sentences.some(other=>other!==words&&key(other)===key(words)));
    const candidate=copies.map(words=>({words,overlap:Math.max(0,Math.min(issue.end,words.at(-1).end)-Math.max(issue.start,words[0].start))})).sort((a,b)=>b.overlap-a.overlap)[0];
    if(!candidate||candidate.overlap<(issue.end-issue.start)*.6)return issue;
    return {...issue,start:candidate.words[0].start,end:candidate.words.at(-1).end,spokenText:candidate.words.map(w=>w.display).join(' ')};
  };
  const detected=surplusTakeIssues(operations);
  // Whole-take detection replaces fragmented local repeat warnings, including
  // fragments on the final take that local word alignment selected incorrectly.
  const candidates=[...(aligned.issues||[]).map(normalizeRepeat).filter(issue=>issue.type!=='repeat' || !detected.some(r=>
    issue.start<r.end && issue.end>r.start || Number.isFinite(r.retainedStart) && issue.start<r.retainedEnd && issue.end>r.retainedStart)),...detected]
    .map(issue=>{
      if(!['addition','extra'].includes(issue.type))return issue;
      const indexes=operationIndexesForIssue(issue);
      const internal=indexes.some(index=>index>firstExpectedIndex&&index<lastExpectedIndex);
      if(internal||issue.confirmedCut)return {...issue,type:'mismatch',expectedText:'',action:'review',confirmedCut:false,
        label:'识别词未对齐文稿',reason:'这段识别词在文稿中没有对应位置，已标红核对'};
      // Keep clear speech outside the manuscript span, especially a genuine
      // closing line, as the existing green spoken-addition marker.
      return issue;
    });
  let issues=candidates.filter(issue=>['repeat','missing','mismatch','semantic','spokenDiff'].includes(issue.type))
    .filter(issue=>!['mismatch','semantic','spokenDiff'].includes(issue.type)||captionComparisonKey(issue.spokenText)!==captionComparisonKey(issue.expectedText))
    .map(issue=>({...issue,type:['semantic','spokenDiff'].includes(issue.type)?'mismatch':issue.type,
      pendingCaption:false,confirmedCut:false,alreadyDisplayed:issue.type!=='missing',suppressReview:false,
      words:operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript&&op.spoken.start<issue.end&&op.spoken.end>issue.start).map(op=>({...op.spoken})),
      action:issue.action||(issue.type==='missing'?'missing':issue.type==='repeat'?'review':!issue.expectedText?'review':'replace'),
      reason:issue.reason||(issue.type==='missing'?'需要补录；请先试听确认是否确实漏读':issue.type==='repeat'?'重复口播，可试听后手动处理':!issue.expectedText?'文案外识别词，请试听后手动修改':'与正确文案有差异，可手动替换')}));
  // Some short interior insertions are intentionally omitted from the engine's
  // issue list. They still need the normal red mismatch marker; only speech
  // outside the manuscript span can be accepted as a green addition.
  for(let index=0;index<operations.length;){
    const op=operations[index];
    const interior=index>firstExpectedIndex&&index<lastExpectedIndex&&op.spoken&&!op.expected;
    if(!interior||issues.some(issue=>issueOverlapsOperation(issue,op))){index+=1;continue;}
    const group=[];
    while(index<operations.length){
      const candidate=operations[index];
      const isInterior=index>firstExpectedIndex&&index<lastExpectedIndex&&candidate.spoken&&!candidate.expected;
      const alreadyReviewed=isInterior&&issues.some(issue=>issueOverlapsOperation(issue,candidate));
      if(!isInterior||alreadyReviewed)break;
      group.push(candidate);index+=1;
    }
    if(!group.length){index+=1;continue;}
    const id=randomUUID(),start=Number(group[0].spoken.start),end=Number(group.at(-1).spoken.end);
    for(const item of group){item.issueId=id;item.issueType='mismatch';item.action='review';}
    issues.push({id,type:'mismatch',label:'识别词未对齐文稿',spokenText:group.map(item=>item.spoken.display).join(' '),expectedText:'',
      start,end:Math.max(start+.04,end),action:'review',pendingCaption:false,alreadyDisplayed:true,suppressReview:false,
      words:group.map(item=>({...item.spoken})),reason:'这段识别词在文稿中没有对应位置，已标红核对'});
  }
  // A matched manuscript word whose ASR time runs backwards or has no usable
  // interval is not a reliable green placement.
  let lastAlignedEnd=-Infinity;
  for(let index=0;index<operations.length;index+=1){
    const op=operations[index];
    if(!op.expected||!op.spoken||!['match','near'].includes(op.type))continue;
    const start=Number(op.spoken.start),end=Number(op.spoken.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start+.001||start<lastAlignedEnd-.08){
      const id=op.issueId||randomUUID();op.issueId=id;op.issueType='mismatch';op.action='review';
      if(!issues.some(issue=>issue.id===id))issues.push({id,type:'mismatch',label:'字幕位置未对齐',spokenText:op.spoken.display,
        expectedText:op.expected.display,start:Number.isFinite(start)?start:0,end:Number.isFinite(end)&&end>start?end:(Number.isFinite(start)?start+.08:.08),
        action:'review',pendingCaption:false,alreadyDisplayed:true,suppressReview:false,words:[{...op.spoken}],
        reason:'识别词时间位置不可靠，已标红核对'});
      continue;
    }
    lastAlignedEnd=Math.max(lastAlignedEnd,end);
  }
  const words=operations.map((op,operationIndex)=>({op,operationIndex})).filter(({op})=>op.spoken&&!op.spoken.recoveredFromManuscript).map(({op,operationIndex})=>{
    const spoken=op.spoken;let expected=op.expected;
    const localIssues=issues.filter(i=>i.type!=='missing'&&spoken.start<i.end&&spoken.end>i.start);
    const issue=localIssues.find(i=>i.id===op.issueId)||localIssues[0];
    // A local aligner can assign the next sentence's opening word to the
    // previous repeated take. Keep that reference on the retained occurrence.
    if(!expected&&!issue&&op.issueId){
      const repeat=issues.find(i=>i.id===op.issueId&&i.type==='repeat');
      if(repeat)expected=operations.find(other=>other.expected&&other.spoken&&other.spoken.start>=repeat.start&&other.spoken.end<=repeat.end&&
        !captionTextDiffers(other.expected.display,spoken.display))?.expected;
    }
    const timingValid=Number.isFinite(Number(spoken.start))&&Number.isFinite(Number(spoken.end))&&Number(spoken.end)>Number(spoken.start)+.001;
    const matched=expected&&!issue&&timingValid&&['match','near'].includes(op.type);
    const atManuscriptEdge=firstExpectedIndex<0||operationIndex<firstExpectedIndex||operationIndex>lastExpectedIndex;
    const addition=!issue&&!matched&&!expected&&atManuscriptEdge&&timingValid;
    const internalUnmatched=!expected&&!addition&&!issue&&firstExpectedIndex>=0&&operationIndex>firstExpectedIndex&&operationIndex<lastExpectedIndex;
    const invalidExpected=!!expected&&!matched&&!issue;
    return {...spoken,display:matched?expected.display:spoken.display,
      originalDisplay:spoken.display,expectedDisplay:expected?.display||'',autoCorrected:!!matched&&spoken.display!==expected.display,ccReferenceReview:!!matched,
      matchType:matched?op.type:addition?'spoken_addition':issue?'error':op.type,
      issueType:issue?.type || (addition?'addition':internalUnmatched||invalidExpected?'mismatch':op.issueType==='extra'?'mismatch':''),issueId:issue?.id||op.issueId||'',
      action:issue?.action||op.action||(addition?'insert':internalUnmatched||invalidExpected?'review':''),keepWithPrevious:!!spoken.keepWithPrevious||!!expected?.keepWithPrevious,
      scriptureReference:!!spoken.scriptureReference||!!expected?.scriptureReference};
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
  // Keep script differences visible as mismatches. Mild article/pronoun swaps
  // must not silently turn an ASR difference into a green accepted word.
  const contractions=correctContractionCaptionWords(words,issues);
  const numeric = correctNumericCaptionWords(contractions.words,issues);
  const ignored = new Set(issues.filter(i=>i.type==='mismatch' && !captionReviewDiffers(i.spokenText,i.expectedText)).map(i=>i.id));
  for (const word of numeric.words) if (ignored.has(word.issueId)) Object.assign(word,{issueId:'',issueType:'',action:''});
  const unresolved = new Set(numeric.words.filter(w=>w.issueId).map(w=>w.issueId));
  return {words:numeric.words,issues:issues.filter(i=>!ignored.has(i.id) && (![...numeric.resolvedIssueIds,...contractions.resolvedIssueIds].includes(i.id)||unresolved.has(i.id))),pending:[]};
}
