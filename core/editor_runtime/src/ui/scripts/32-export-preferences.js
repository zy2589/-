let exportPreferenceQueue=Promise.resolve();
const exportPreferenceFields=['exportFormat','exportResolution','exportFps','exportCodec','exportBitrate','exportQuality','exportRf','exportColorSpace'];
function persistAllExportPreferences(){
 const input=Object.fromEntries(exportPreferenceFields.map(id=>[id,$(id).value]));input.encoderDevice=selectedExportDevice();
 exportPreferenceQueue=exportPreferenceQueue.catch(()=>{}).then(()=>nativeCall('saveExportPreferences',input));
 exportPreferenceQueue.catch(e=>toast('导出设置保存失败：'+e.message));return exportPreferenceQueue;
}
async function restoreAllExportPreferences(){
 await exportPreferenceQueue.catch(()=>{});const saved=await nativeCall('loadExportPreferences');
 $('exportSpeedMode').value='original';$('exportSpeedValue').disabled=true;
 for(const id of exportPreferenceFields){const field=$(id);if(saved[id]!==undefined&&(!field.options||[...field.options].some(o=>o.value===saved[id])))field.value=saved[id];}
 if(saved.encoderDevice)applyExportDevice(saved.encoderDevice);
 updateExportSummary();
}
for(const id of [...exportPreferenceFields,'exportUseGpu','exportUseCpu'])for(const name of ['input','change'])$(id)?.addEventListener(name,()=>{if($('exportSpeedValue').disabled||$('exportSpeedValue').checkValidity())persistAllExportPreferences();});
window.__captionWorkflowPreferences = { ccProofread: true, naturalCaptionPunctuation: true };
window.__captionWorkflowPreferencesReady = nativeCall('loadExportPreferences').then(value=>{
 const migrateCaptionPreferences=String(value?.captionWorkflowPreferencesVersion||'')!=='1';
 const preferences={
  ccProofread:!migrateCaptionPreferences&&typeof value?.ccProofread==='boolean'?value.ccProofread:true,
  naturalCaptionPunctuation:!migrateCaptionPreferences&&typeof value?.naturalCaptionPunctuation==='boolean'?value.naturalCaptionPunctuation:true,
 };
 if(migrateCaptionPreferences)nativeCall('saveExportPreferences',{...preferences,captionWorkflowPreferencesVersion:'1'}).catch(()=>{});
 window.__captionWorkflowPreferences=preferences;
 $('ccProofread').checked=preferences.ccProofread;
 const natural=$('naturalCaptionPunctuation');
 if(natural){natural.checked=preferences.naturalCaptionPunctuation;state.naturalCaptionPunctuation=preferences.naturalCaptionPunctuation;}
 return preferences;
}).catch(()=>{
 const preferences={ccProofread:true,naturalCaptionPunctuation:true};
 window.__captionWorkflowPreferences=preferences;
 $('ccProofread').checked=true;
 const natural=$('naturalCaptionPunctuation');
 if(natural){natural.checked=true;state.naturalCaptionPunctuation=true;}
 return preferences;
});
let captionWorkflowPreferenceQueue=Promise.resolve();
function persistCaptionWorkflowPreference(key,value){
 window.__captionWorkflowPreferences={...(window.__captionWorkflowPreferences||{}),[key]:!!value};
 captionWorkflowPreferenceQueue=captionWorkflowPreferenceQueue.catch(()=>{}).then(()=>nativeCall('saveExportPreferences',{[key]:!!value,captionWorkflowPreferencesVersion:'1'}));
 captionWorkflowPreferenceQueue.catch(error=>toast(`识别偏好保存失败：${error.message||error}`));
 return captionWorkflowPreferenceQueue;
}
$('ccProofread').addEventListener('change',()=>persistCaptionWorkflowPreference('ccProofread',$('ccProofread').checked));
$('naturalCaptionPunctuation')?.addEventListener('change',()=>persistCaptionWorkflowPreference('naturalCaptionPunctuation',$('naturalCaptionPunctuation').checked));
