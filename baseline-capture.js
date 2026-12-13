import {intakeDialogue, createIntakeChecklist} from './intake-capture.js';
import {getDialogue} from './baseline-content.js';
import {createChecklist} from './baseline-checklist.js';
import {createSilentWave} from './silent-wave.js';

import {context,persistCapture} from './chart-capture.js';
import {attachPersonalBaseline} from './personal-baseline.js';
import {attachReview} from './chart-actions.js';

const store = window.ShiftStore;
const {patient, scenario, correction:saved, draft:resume, time} = context;
const chart = store.read(patient.id);
const allowed = chart.recordingConsent === true;
const isIntake = scenario==='intake';
if (isIntake) chart.intakeDraft = resume?.intake?.form || saved?.captureIntakeDraft || chart.intakeDraft;
const title = saved ? 'Correct saved note' : isIntake ? 'Admission intake' : context.followUp ? 'Baseline reassessment' : 'Nursing note';
const turns = isIntake ? intakeDialogue() : getDialogue(patient.id,context.isRepeat);
const root = document.getElementById('preview-root');
const icons = {
  mic:'<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M4.5 10.5v1a7.5 7.5 0 0 0 15 0v-1M12 19v3m-3.5 0h7"/>',
  checklist:'<rect x="5" y="4.5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1.5"/><path d="m8.5 13 2.5 2.5 4.5-5"/>',
  expand:'<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7"/>',
  collapse:'<path d="m5 15 7-7 7 7"/>'
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
}
root.innerHTML = `<div class="baseline-scene" data-hero-scene>
  <header class="encounter-nav"><a class="capture-home" data-worklist aria-label="SecureScribe — Back to worklist">
    <img src="./assets/securescribe.svg" width="32" height="20" alt=""><span>SecureScribe<small class="capture-home-label">← Back to worklist</small></span>
  </a><span class="simulation-label">Sample data · No microphone</span><span class="encounter-title">${title}</span></header>
  <section class="capture-patient" aria-labelledby="capture-patient-name">
    <div class="capture-patient-identity">
      <h1 id="capture-patient-name"></h1>
      <p id="capture-patient-meta"></p><span class="consent-indicator">Recording consent on file</span>
    </div>
    <div class="capture-preference" hidden>
      <strong>Care preference</strong><p id="capture-care-preference"></p>
    </div>
  </section>
  <section class="capture-workspace" data-capture-panels data-view="split" aria-labelledby="capture-title">
    <header class="capture-heading"><h2 id="capture-title" tabindex="-1">${icon('mic')}Encounter capture</h2>
      <button type="button" class="record-button" id="record">Start recording</button>
      <span id="recording-status" role="status"></span>
    </header>
    <div class="capture-signal" data-capture-wave></div>
    <section class="capture-recent" aria-labelledby="recent-title">
      <div class="dialogue-heading"><h3 id="recent-title">Recent exchange</h3>
        <button type="button" class="view-link" id="expand" aria-controls="capture-transcript" aria-expanded="false">Full transcript ${icon('expand')}</button></div>
      <p class="recent-summary" aria-live="polite" aria-atomic="true"></p>
      <div class="recent-turn" hidden><strong></strong><q></q></div>
    </section>
    <section class="dialogue-copy" id="capture-transcript" aria-label="Full conversation transcript" hidden>
      <div class="dialogue-heading"><h3>Full transcript</h3>
        <button type="button" class="view-link" id="collapse" aria-controls="capture-transcript" aria-expanded="true">Collapse ${icon('collapse')}</button></div>
      <textarea class="dialogue-editor" data-capture-editor aria-label="Edit conversation transcript" placeholder="Type or edit the transcript…"></textarea>
    </section>
    <div class="dialogue-tools"><button type="button" id="finish" hidden>Skip to end</button></div>
    <section class="inline-note" id="inline-note" hidden>
      <div class="inline-heading"><label for="update-note">Nursing observations</label>
        <span id="typing-state" aria-live="polite"></span>
      </div>
      <textarea id="update-note" rows="4" maxlength="8000" aria-describedby="typing-help"
        placeholder="Type an observation, intervention or response…" autocomplete="off"></textarea>
      <p id="typing-help">These observations are included with the conversation in one draft.</p>
      <div id="manual-samples">
        <span>Try a sample</span>
        <button type="button" id="type-sample-note">Shift update</button>
        <button type="button" id="sample-refusal">Medication refusal</button>
      </div>
    </section>
  </section>
  <aside data-hero-checklist class="baseline-checklist"><header><h2>${icon('checklist')}${isIntake ? 'Intake checklist' : 'Baseline comparison'}</h2></header></aside>
</div>`;
const find = selector => root.querySelector(selector);
const chartURL = new URL('./',location.href);
chartURL.searchParams.set('patient',patient.id);
find('[data-worklist]').href = chartURL;
find('#capture-patient-name').textContent = patient.name;
find('#capture-patient-meta').textContent = ['Room '+patient.room,patient.id,window.SecureScribeEngine.formatTime(time)].join(' · ');
const carePreference = window.PatientContext.quickNote(patient.id,store.read(patient.id));
if (carePreference) {
  find('#capture-care-preference').textContent = carePreference;
  find('.capture-preference').hidden = false;
}


const workspace = find('.capture-workspace');
const recent = find('.capture-recent');
const summary = find('.recent-summary');
const currentTurn = find('.recent-turn');
const currentSpeaker = currentTurn.querySelector('strong');
const currentQuote = currentTurn.querySelector('q');
const detail = find('#capture-transcript');
const editor = find('.dialogue-editor');
const record = find('#record');
const finish = find('#finish');
const expand = find('#expand');
const collapse = find('#collapse');
const save = document.querySelector('[data-save]');
const panel = find('.baseline-checklist');
let review;
const manual = document.querySelector('[data-manual]');
const pad = find('#inline-note');
const typed = find('#update-note');
const quick = find('#type-sample-note');
const refusal = find('#sample-refusal');
const samples = find('#manual-samples');
const combined = () => [transcript,typed.value].filter(Boolean).join('\n\n');
typed.value = resume?.typedText ?? saved?.typedText ?? '';
editor.value = resume?.transcript ?? resume?.text ?? saved?.transcript ?? saved?.sourceText ?? '';
const typedOnly = !allowed || Boolean(saved && !editor.value);
if (typedOnly) {
  workspace.classList.add('typed-only');
  find('.capture-signal').hidden = recent.hidden = true;
  find('#capture-title').textContent = 'Nursing documentation';
  find('#typing-help').textContent = 'Use only fictional details. Review your note before saving.';
  if (!allowed) {
    find('.consent-indicator').textContent = 'Recording declined · Manual documentation';
    find('.consent-indicator').classList.add('declined');
  }
}
if (isIntake) typed.placeholder = 'Enter admission findings here or fill in the intake checklist…';
let checklist = isIntake ? createIntakeChecklist(panel,chart,turns,highlight,previewSource,()=>{
  controls(); persistDraft();
}) : createChecklist(panel,patient,chart,turns,highlight,time);
function personalize() {
  if (isIntake || saved) return;
  attachPersonalBaseline({panel,patient,onChange(updated) {
    chart.personalized = updated;
    panel.replaceChildren(panel.querySelector('header'));
    checklist=createChecklist(panel,patient,chart,turns,highlight,time);
    selected=null;
    personalize();
    refreshEvidence();
  }});
}
let transcript = editor.value;
let state = saved ? 'done' : resume ? (resume.state==='running' ? 'paused' : resume.state) : 'idle';
let manuallyEdited = Boolean(resume?.manuallyEdited);
let checkContinuation = Boolean(resume?.manuallyEdited);
let selected = null;
let hoverPreview = null;
let clock = resume?.clock || 0;
let startedAt = null;
let timer;
let cursor = resume?.cursor || 0;
let currentWords;
const completed = new Set(resume?.completedTurns || []);
const lines = new Set();
const playbackSpeed = 1.6;
const elapsedMs = () => clock + (startedAt===null ? 0 : (performance.now()-startedAt)*playbackSpeed);
const wave = createSilentWave(() => elapsedMs() / playbackSpeed);
find('.capture-signal').append(wave);

// Word boundaries drive text updates. The recent pane holds one spoken turn and
// one completed exchange; the separate transcript retains the whole encounter.
const steps = [];
let offset = 0;
for (const turn of turns) {
  const words = turn.text.split(/\s+/);
  words.forEach((word,i)=>steps.push({
    at:offset+(turn.durationMs*i/Math.max(1,words.length-1)),
    turn, word, index:i, first:i===0, last:i===words.length-1
  }));
  offset += turn.durationMs+300;
}

function summarizeLatest() {
  // Edited notes can change speaker, wording and meaning. Only show a scripted
  // summary for its exact exchange; otherwise quote the nurse's latest edit.
  const paragraphs = transcript.trim().split(/\n+/).map(line=>line.trim()).filter(Boolean);
  const latest = paragraphs.at(-1);
  const match = turns.findIndex(turn=>turn.summary && latest===turn.speaker+': '+turn.text);
  const question = turns[match-1];
  const exact = question && paragraphs.at(-2)===question.speaker+': '+question.text;
  currentTurn.hidden = true;
  summary.hidden = false;
  summary.textContent = exact ? turns[match].summary : latest || 'No transcript entered.';
}
function refreshEvidence() {
  lines.clear();
  for (const line of transcript.split(/\r?\n/)) lines.add(line.trim());
  checklist.update(lines,completed,combined(),typed.value);
}
function setExpanded(open) {
  workspace.dataset.view = open ? 'full' : 'split';
  wave.toggleAttribute('compact', open);
  recent.hidden = open;
  detail.hidden = !open;
  expand.setAttribute('aria-expanded',String(open));
}
// Native textarea selection doesn't always scroll into view. Measure the source
// at the editor's actual wrap width only when a finding is opened.
function revealSource(start, end) {
  editor.focus({preventScroll:true});
  editor.setSelectionRange(start,end);
  const measure = document.createElement('div');
  measure.className='transcript-measure';
  measure.setAttribute('aria-hidden','true');
  measure.style.width=editor.clientWidth+'px';
  const source = document.createElement('span');
  source.textContent=transcript.slice(start,end);
  measure.append(transcript.slice(0,start),source);
  detail.append(measure);
  const origin=measure.getBoundingClientRect().top;
  const range=source.getBoundingClientRect();
  const top=range.top-origin-8;
  const bottom=range.bottom-origin+8;
  measure.remove();
  if (top<editor.scrollTop) editor.scrollTop=top;
  else if (bottom>editor.scrollTop+editor.clientHeight) editor.scrollTop=Math.min(top,bottom-editor.clientHeight);
  editor.scrollIntoView({block:'nearest'});
}
function sourceRange(id) {
  if (!isIntake) return checklist.range(id);
  const turn = turns.find(item=>item.id===id);
  if (!turn) return;
  const source = turn.speaker+': '+turn.text;
  const line = Array.from(transcript.matchAll(/^.*$/gm)).find(match=>match[0].trim()===source);
  if (!line) return;
  const start = line.index + line[0].indexOf(source) + turn.speaker.length + 2;
  return [start,start+turn.text.length];
}
function previewSource(id) {
  if (hoverPreview) {
    hoverPreview.layer.remove();
    editor.classList.remove('preview-underlay');
    setExpanded(hoverPreview.wasExpanded);
    hoverPreview=null;
  }
  const range=id && sourceRange(id);
  if (!range) return;
  const layer=document.createElement('div');
  layer.className='transcript-preview';
  layer.setAttribute('aria-hidden','true');
  const mark=document.createElement('mark');
  mark.textContent=transcript.slice(...range);
  layer.append(transcript.slice(0,range[0]),mark,transcript.slice(range[1]));
  hoverPreview={layer,wasExpanded:!detail.hidden};
  setExpanded(true);
  editor.classList.add('preview-underlay');
  detail.append(layer);
  layer.scrollTop=Math.max(0,mark.offsetTop-layer.clientHeight/2+mark.offsetHeight/2);
}
function highlight(id) {
  previewSource(null);
  if (selected===id) {
    selected=null; checklist.select(null);
    editor.setSelectionRange(editor.selectionEnd,editor.selectionEnd);
    return;
  }
  const range=sourceRange(id);
  if (!range) return;
  selected=id; checklist.select(id);
  const typedStart = transcript ? transcript.length + 2 : 0;
  if (range[0]>=typedStart && typed.value) {
    setTyping(true);
    typed.focus();
    typed.setSelectionRange(range[0]-typedStart,range[1]-typedStart);
  } else {
    setExpanded(true);
    revealSource(...range);
  }
}
function setTyping(open) {
  pad.hidden = !open;
  workspace.classList.toggle('with-typing',open);
  manual.setAttribute('aria-expanded',String(open));
  manual.textContent = open ? 'Hide typed notes' : typed.value ? 'Show typed notes' : 'Document manually';
  manual.hidden = typedOnly;
}
function controls() {
  const status = find('#recording-status');
  workspace.dataset.state = state;
  wave.dataset.state = state==='done' ? 'idle' : state;
  record.hidden = typedOnly || state==='done';
  record.textContent = {idle:'Start recording',running:'Pause recording',paused:'Resume recording',done:''}[state];
  status.textContent = {idle:'Ready to record',running:'Simulated recording',paused:'Recording paused',done:'Capture complete'}[state];
  finish.hidden = typedOnly || (state!=='running' && state!=='paused');
  status.hidden = typedOnly;
  manual.hidden = typedOnly;
  find('#typing-state').textContent = state==='running' ? 'Recording continues' : 'Fictional details only';
  samples.hidden = Boolean(saved || typed.value || (isIntake && transcript));
  quick.textContent = isIntake ? 'Admission intake' : transcript ? 'Care provided' : context.followUp ? 'Reassessment' : 'Shift update';
  refusal.hidden = isIntake || Boolean(context.followUp || transcript);
  save.textContent = isIntake ? 'Review intake' : 'Review note';
  save.disabled = state==='running' || (isIntake ? !checklist.complete :
    !typed.value.trim() && (!transcript.trim() || (state!=='done' && !manuallyEdited)));
}
manual.addEventListener('click',()=>{
  setTyping(pad.hidden);
  if (!pad.hidden) typed.focus();
  persistDraft();
});
typed.addEventListener('input',()=>{
  selected=null; checklist.select(null);
  refreshEvidence(); controls(); persistDraft();
});
typed.addEventListener('keydown',event=>{
  if (event.key==='Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    if (!save.disabled) save.click();
  }
});
function sampleNote(value) {
  if (typed.value) return;
  typed.value=value;
  typed.dispatchEvent(new Event('input'));
  typed.focus();
  typed.setSelectionRange(typed.value.length,typed.value.length);
  typed.scrollTop=0;
}
quick.addEventListener('click',()=>{
  const care = 'Nurse provided a written outline of the morning plan. Patient reported that the plan felt more manageable.';
  if (isIntake) sampleNote(Intake.fields.map(([,label])=>label+': '+Intake.exampleValues[label]).join('\n'));
  else if (transcript) sampleNote(care);
  else if (context.followUp) sampleNote('Patient reports anxiety '+(context.isRepeat ? '5' : '7')+'/10. '+care);
  else sampleNote('Patient reports anxiety 7/10. Pacing in the hall. Reports poor sleep. Denies current thoughts of suicide.');
});
refusal.addEventListener('click',()=>sampleNote('Patient declined scheduled morning medication. Patient-stated reason: “I want to discuss it with my provider.” Prescriber notified.'));
function stopClock() {
  clearTimeout(timer);
  clock = elapsedMs();
  startedAt = null;
}
function complete() {
  const moveFocus = document.activeElement===record || document.activeElement===finish;
  stopClock();
  state='done';
  summarizeLatest();
  controls();
  persistDraft();
  if (moveFocus) (save.disabled ? expand : save).focus({preventScroll:true});
}

// Append only what the encounter has yet to say. A correction to an earlier
// line keeps the current turn intact; replacing its tail starts a labeled continuation.
function appendSteps(until) {
  const previousLength = transcript.length;
  const followEnd = !selected && editor.selectionStart===previousLength && editor.selectionEnd===previousLength;
  const followScroll = !detail.hidden && followEnd && editor.scrollHeight-editor.clientHeight-editor.scrollTop < 32;
  let evidenceChanged = false;
  while (cursor<steps.length && steps[cursor].at<=until) {
    const step = steps[cursor++];
    let newLine = step.first;
    const label = step.turn.speaker+': ';
    if (checkContinuation && !newLine) {
      const prefix = step.turn.text.split(/\s+/).slice(0,step.index).join(' ');
      newLine = !transcript.endsWith(label+prefix);
    }
    checkContinuation = false;
    if (newLine) {
      if (transcript) {
        if (!transcript.endsWith('\n')) transcript += '\n';
        if (!transcript.endsWith('\n\n')) transcript += '\n';
      }
      transcript += label;
      if (cursor===1 && !manuallyEdited) summary.hidden = true;
      currentSpeaker.textContent = step.turn.speaker;
      currentWords = document.createTextNode('');
      currentQuote.replaceChildren(currentWords);
    }
    currentTurn.hidden = false;
    const chunk = (newLine?'':' ')+step.word;
    currentWords.appendData(chunk);
    transcript += chunk;
    if (step.turn.findingKey==='anxiety' && /^ten\b/i.test(step.word)) evidenceChanged = true;
    if (step.last) {
      completed.add(step.turn.id);
      if (step.turn.findingKey || step.turn.fields?.length) evidenceChanged = true;
      if (step.turn.summary) summarizeLatest();
    }
  }
  if (transcript.length!==previousLength) {
    editor.setRangeText(transcript.slice(previousLength),previousLength,previousLength,followEnd?'end':'preserve');
    if (followScroll) editor.scrollTop=editor.scrollHeight;
  }
  if (evidenceChanged) refreshEvidence();
}
function tick() {
  if (state!=='running' || document.hidden || startedAt===null) return;
  const elapsed = elapsedMs();
  appendSteps(elapsed);
  if (cursor===steps.length) complete();
  else timer=setTimeout(tick,Math.max(1,(steps[cursor].at-elapsed)/playbackSpeed));
}
function runClock() {
  if (!document.hidden) { startedAt=performance.now(); tick(); }
}
function pause() {
  if (state!=='running') return;
  stopClock(); state='paused'; controls(); persistDraft();
}
expand.addEventListener('click',()=>{
  setExpanded(true);
  editor.focus({preventScroll:true});
  if (editor.selectionStart===transcript.length) editor.scrollTop=editor.scrollHeight;
});
collapse.addEventListener('click',()=>{
  selected=null; checklist.select(null);
  setExpanded(false); expand.focus({preventScroll:true});
});
record.addEventListener('click',()=>{
  if (state==='running') { pause(); return; }
  if (typedOnly || saved) return;
  state='running'; runClock(); controls(); persistDraft();
});
finish.addEventListener('click',()=>{ appendSteps(Infinity); complete(); });
document.addEventListener('visibilitychange',()=>{
  if (state!=='running') return;
  if (document.hidden) pause();
});

// Freeze before the browser starts a keystroke, paste, or IME composition.
// Reading or selecting the transcript alone leaves recording running.
editor.addEventListener('compositionstart',pause);
editor.addEventListener('beforeinput',()=>{ previewSource(null); pause(); });
editor.addEventListener('input',()=>{
  pause();
  transcript=editor.value;
  manuallyEdited=true;
  checkContinuation=true;
  selected=null; checklist.select(null);
  refreshEvidence(); summarizeLatest(); controls(); persistDraft();
});
function getSample() {
  return {title,text:combined(),transcript,typedText:typed.value,typing:!pad.hidden,completedTurns:[...completed],intake:isIntake ? checklist.snapshot() : null};
}
function persistDraft() {
  if (state==='idle' && !manuallyEdited && !typed.value && (!isIntake || !Object.keys(checklist.draft.values).length)) {
    const pending = store.read(patient.id).captures;
    if (pending[context.followUp || 'new']) {
      const captures = {...pending};
      delete captures[context.followUp || 'new'];
      store.write(patient.id,isIntake ? {captures,intakeDraft:null} : {captures});
    }
    return;
  }
  persistCapture({...getSample(),cursor,clock:elapsedMs(),state,manuallyEdited,review:review?.snapshot()});
}
window.addEventListener('pagehide',persistDraft);
find('[data-worklist]').addEventListener('click',persistDraft);

personalize();
setTyping(Boolean(typedOnly || context.startTyping || resume?.typing || typed.value));
if (saved && !resume) {
  // Older saved notes could only be created after the entire recording.
  for (const id of Array.isArray(saved.captureCompletedTurns) ? saved.captureCompletedTurns : turns.map(turn=>turn.id)) completed.add(id);
  refreshEvidence(); summarizeLatest(); if (!typedOnly) setExpanded(true);
  editor.setSelectionRange(0,0);
} else if (resume) {
  const next=steps[cursor];
  if (next && !next.first) {
    currentSpeaker.textContent=next.turn.speaker;
    currentWords=document.createTextNode(next.turn.text.split(/\s+/).slice(0,next.index).join(' '));
    currentQuote.replaceChildren(currentWords);
  }
  refreshEvidence(); summarizeLatest();
} else {
  if (isIntake) refreshEvidence();
  summary.textContent='Waiting for the first exchange…';
}
controls();
review = attachReview({root:find('.baseline-scene'),turns,getSample,persist:persistDraft,pause,controls,
  source() {
    if (typedOnly || typed.value || !transcript) { setTyping(true); typed.focus(); }
    if (transcript && !typedOnly) { setExpanded(true); if (!typed.value) editor.focus(); }
  }
});
review.resume();
if (allowed && context.play && state==='idle') record.click();
