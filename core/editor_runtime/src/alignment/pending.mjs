import {surplusTakeIssues} from './repeated-takes.mjs';
import {captionTextDiffers,captionReviewDiffers,captionInflectionEquivalent,captionComparisonKey,correctContractionCaptionWords} from '../caption-comparison.mjs';
import {correctNumericCaptionWords} from '../numeric-caption-correction.mjs';
import {correctHarmlessCaptionWords} from '../harmless-caption-correction.mjs';

// One policy for CC, manuscript matching and batch editing. Review annotations
// never remove spoken captions or manufacture audio for missing manuscript words.
export function pendingCaptionPlan(aligned = {}) {
  const operations=aligned.operations || [];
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
  const rawCandidates=[...(aligned.issues||[]).map(normalizeRepeat).filter(issue=>issue.type!=='repeat' || !detected.some(r=>
    issue.start<r.end && issue.end>r.start || Number.isFinite(r.retainedStart) && issue.start<r.retainedEnd && issue.end>r.retainedStart)),...detected];
  const spokenOperations=operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript);
  const expectedCount=operations.filter(op=>op.expected&&!op.expected.recoveredFromManuscript).length;
  const matchedCount=operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript&&op.expected&&['match','near'].includes(op.type)).length;
  const lowAlignment=expectedCount>=40&&spokenOperations.length>=30&&matchedCount<=Math.max(2,expectedCount*.05)&&
    rawCandidates.some(issue=>['missing','mismatch','semantic','spokenDiff'].includes(issue.type));
  const speechOrder=[...spokenOperations].sort((a,b)=>a.spoken.start-b.spoken.start);
  const wholeMismatch=lowAlignment?{
    id:`whole-mismatch-${Math.round(Number(speechOrder[0]?.spoken.start||0)*1000)}-${Math.round(Number(speechOrder.at(-1)?.spoken.end||0)*1000)}`,
    type:'mismatch',label:'整段匹配率很低',
    spokenText:speechOrder.map(op=>op.spoken.display).filter(Boolean).join(' '),
    expectedText:operations.filter(op=>op.expected&&!op.expected.recoveredFromManuscript).map(op=>op.expected.display).filter(Boolean).join(' '),
    start:Number(speechOrder[0]?.spoken.start||0),end:Number(speechOrder.at(-1)?.spoken.end||0),
    suggested:false,severity:'high',confirmedCut:false,confirmedError:false,
    action:'review',scripture:operations.some(op=>op.expected?.scriptureReference||op.expected?.strict),
    reason:'识别结果与正确文案整体匹配率很低，可能是语言、素材或文案不对应。先完整试听确认；本次保留口播识别，不自动替换或剪切。',
  }:null;
  const candidates=wholeMismatch?[...rawCandidates.filter(issue=>issue.type==='repeat'),wholeMismatch]:rawCandidates;
  const semanticVariants=wholeMismatch?[]:candidates.filter(issue=>issue.type==='semantic'&&!issue.scripture&&!issue.strict&&!issue.confirmedError);
  const issues=candidates.filter(issue=>['repeat','missing','mismatch','spokenDiff'].includes(issue.type))
    .filter(issue=>!['mismatch','spokenDiff'].includes(issue.type)||captionComparisonKey(issue.spokenText)!==captionComparisonKey(issue.expectedText))
    .map(issue=>({...issue,type:issue.type==='spokenDiff'?'mismatch':issue.type,
      pendingCaption:false,confirmedCut:false,alreadyDisplayed:issue.type!=='missing',suppressReview:false,
      action:issue.type==='missing'?'missing':issue.type==='repeat'?'review':'replace',
      words:operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript&&op.spoken.start<issue.end&&op.spoken.end>issue.start).map(op=>({...op.spoken})),
       reason:issue.reason|| (issue.type==='missing'?'需要补录；请先试听确认是否确实漏读':issue.type==='repeat'?'重复口播，可试听后手动处理':'与正确文案有差异，可手动替换')}));
  const words=operations.filter(op=>op.spoken&&!op.spoken.recoveredFromManuscript).map(op=>{
    const spoken=op.spoken;let expected=op.expected;
    const localIssues=issues.filter(i=>i.type!=='missing'&&spoken.start<i.end&&spoken.end>i.start);
    const issue=localIssues.find(i=>i.id===op.issueId)||localIssues[0];
    const semanticVariantIssue=semanticVariants.find(i=>spoken.start<i.end&&spoken.end>i.start);
    const semanticExpected=String(expected?.display||semanticVariantIssue?.expectedText||'');
    const semanticVariant=!issue&&!!semanticVariantIssue&&!expected?.strict&&!expected?.scriptureReference&&
      captionComparisonKey(spoken.display)!==captionComparisonKey(semanticExpected);
    // A local aligner can assign the next sentence's opening word to the
    // previous repeated take. Keep that reference on the retained occurrence.
    if(!expected&&!issue&&op.issueId){
      const repeat=issues.find(i=>i.id===op.issueId&&i.type==='repeat');
      if(repeat)expected=operations.find(other=>other.expected&&other.spoken&&other.spoken.start>=repeat.start&&other.spoken.end<=repeat.end&&
        !captionTextDiffers(other.expected.display,spoken.display))?.expected;
    }
    const matched=expected&&!issue&&(['match','near'].includes(op.type)||!captionTextDiffers(spoken.display,expected.display));
    const preserveSpokenInflection=!!expected&&captionInflectionEquivalent(spoken.display,expected.display);
    const addition=!issue&&!matched&&!expected;
    return {...spoken,display:matched&&!preserveSpokenInflection?expected.display:spoken.display,
      originalDisplay:spoken.display,recognizedDisplay:spoken.display,expectedDisplay:expected?.display||'',referenceExpected:expected?.display||'',
      autoCorrected:!!matched&&!preserveSpokenInflection&&spoken.display!==expected.display,ccReferenceReview:!!matched,
      ...(semanticVariant?{semanticVariant:true,semanticExpectedText:semanticExpected}:{}),
      matchType:semanticVariant?'spoken_variant':matched?op.type:addition?'spoken_addition':op.type,
      issueType:semanticVariant?'semantic_variant':issue?.type || (addition?'addition':''),issueId:semanticVariant?'':issue?.id||'',
      action:semanticVariant?'':issue?.action||'',keepWithPrevious:!!spoken.keepWithPrevious||!!expected?.keepWithPrevious,
      scriptureReference:!!spoken.scriptureReference||!!expected?.scriptureReference};
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
  const mild=wholeMismatch?{words,resolvedIssueIds:[]}:correctHarmlessCaptionWords(words,issues);
  const contractions=wholeMismatch?{words:mild.words,resolvedIssueIds:[]}:correctContractionCaptionWords(mild.words,issues);
  const numeric=wholeMismatch?{words:contractions.words,resolvedIssueIds:[]}:correctNumericCaptionWords(contractions.words,issues);
  const ignored = new Set(issues.filter(i=>i.type==='mismatch' && !captionReviewDiffers(i.spokenText,i.expectedText)).map(i=>i.id));
  for (const word of numeric.words) if (ignored.has(word.issueId)) Object.assign(word,{issueId:'',issueType:'',action:''});
  const unresolved = new Set(numeric.words.filter(w=>w.issueId).map(w=>w.issueId));
  return {words:numeric.words,issues:issues.filter(i=>!ignored.has(i.id) && (![...numeric.resolvedIssueIds,...contractions.resolvedIssueIds,...mild.resolvedIssueIds].includes(i.id)||unresolved.has(i.id))),pending:[]};
}
