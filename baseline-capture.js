import {intakeDialogue, createIntakeChecklist} from './intake-capture.js';
import {getDialogue} from './baseline-content.js';
import {createChecklist} from './baseline-checklist.js';
import {createSilentWave} from './silent-wave.js';

import {context,persistCapture} from './chart-capture.js';
import {attachReview} from './chart-actions.js';

const store = window.ShiftStore;
const {patient, scenario, correction:saved, draft:resume, time} = context;
const chart = {...context.chart};
const isIntake = scenario==='intake';
if (isIntake) chart.intakeDraft = resume?.intake?.form || saved?.captureIntakeDraft || chart.intakeDraft;
const title = saved ? 'Correct saved note' : isIntake ? 'Admission intake' : 'Baseline reassessment';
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
const checklist = isIntake ? createIntakeChecklist(panel,chart,turns,highlight,previewSource,()=>{
  controls(); persistDraft();
}) : createChecklist(panel,patient,chart,turns,highlight,time);
editor.value = resume?.text ?? saved?.sourceText ?? '';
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
  checklist.update(lines,completed,transcript);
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
  setExpanded(true);
  selected=id; checklist.select(id);
  revealSource(...range);
}
function controls() {
  const status = find('#recording-status');
  workspace.dataset.state = state;
  wave.dataset.state = state==='done' ? 'idle' : state;
  record.hidden = state==='done';
  record.textContent = {idle:'Start recording',running:'Pause recording',paused:'Resume recording',done:''}[state];
  status.textContent = {idle:'Ready to record',running:'Simulated recording',paused:'Recording paused',done:'Capture complete'}[state];
  finish.hidden = state!=='running' && state!=='paused';
  save.textContent = isIntake ? 'Review intake' : 'Review note';
  save.disabled = (isIntake && !checklist.complete) || !transcript.trim() || (state!=='done' && (!manuallyEdited || state==='running'));
}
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
  state='running'; controls(); runClock(); persistDraft();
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
  return {title,text:transcript,completedTurns:[...completed],intake:isIntake ? checklist.snapshot() : null};
}
function persistDraft() {
  if (state==='idle' && !manuallyEdited && (!isIntake || !Object.keys(checklist.draft.values).length)) return;
  persistCapture({...getSample(),cursor,clock:elapsedMs(),state,manuallyEdited,review:review?.snapshot()});
}
window.addEventListener('pagehide',persistDraft);
find('[data-worklist]').addEventListener('click',persistDraft);

if (saved && !resume) {
  // Older saved notes could only be created after the entire recording.
  for (const id of Array.isArray(saved.captureCompletedTurns) ? saved.captureCompletedTurns : turns.map(turn=>turn.id)) completed.add(id);
  refreshEvidence(); summarizeLatest(); setExpanded(true);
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
  source() { setExpanded(true); editor.focus(); }
});
review.resume();
if (context.play && state==='idle') record.click();
