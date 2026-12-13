import {context} from './hero-assets/chart-capture.js';
const store = window.ShiftStore;
const query = new URLSearchParams(location.search);
const patient = store.getPatient(query.get('patient'));
const gate = document.getElementById('consent-screen');
const workspace = document.getElementById('capture-screen');
const yes = document.getElementById('consent-yes');
const no = document.getElementById('consent-no');
const status = document.getElementById('consent-status');

document.getElementById('consent-patient').textContent = patient.name + ' · Room ' + patient.room;
gate.querySelector('[data-consent-worklist]').href = './?patient=' + encodeURIComponent(patient.id);
const {scenario, correction} = context;
const chart = store.read(patient.id);
const resumeManualIntake = scenario === 'intake' && chart.draft?.text && !chart.intakeDraft?.capture;
const encounterTitle = scenario === 'intake' ? 'Admission intake' : context.followUp ? 'Baseline reassessment' : 'Nursing note';
gate.querySelector('.consent-encounter-title').textContent = encounterTitle;

function saveChoice(allowed) {
  if (!store.write(patient.id, {recordingConsent: allowed})) {
    status.textContent = 'Could not save the recording choice in this browser.';
    return;
  }
  if (resumeManualIntake) {
    location.replace(store.documentLink(patient.id,{mode:'manual',resume:1}));
  } else openCapture();
}

function loadCaptureStyles() {
  return new Promise((resolve, reject) => {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = './hero-assets/screen.css';
    style.onload = resolve;
    style.onerror = () => { style.remove(); reject(new Error('Capture stylesheet unavailable')); };
    document.head.append(style);
  });
}

async function openCapture() {
  yes.disabled = true;
  gate.setAttribute('aria-busy', 'true');
  status.textContent = '';
  try {
    for (const name of ['baseline-content.js', 'baseline-checklist.js', 'silent-wave.js']) {
      const preload = document.createElement('link');
      preload.rel = 'modulepreload';
      preload.href = './hero-assets/' + name;
      document.head.append(preload);
    }
    await Promise.all([
      loadCaptureStyles(),
      import('./hero-assets/baseline-capture.js')
    ]);
    workspace.hidden = false;
    gate.hidden = true;
    document.title = encounterTitle + ' · SecureScribe';
    const entryFocus = workspace.querySelector('.note-review:not([hidden]) h2') || workspace.querySelector('.inline-note:not([hidden]) textarea') || workspace.querySelector('[data-view="full"] [data-capture-editor]') || document.getElementById('capture-title');
    entryFocus?.focus({preventScroll: true});
  } catch {
    gate.hidden = false;
    gate.querySelector('.consent-choices').hidden = true;
    gate.querySelector('.consent-scope').hidden = true;
    document.getElementById('consent-question').textContent = 'Capture could not open';
    status.textContent = 'Return to the worklist and try again.';
  } finally {
    yes.disabled = false;
    gate.removeAttribute('aria-busy');
  }
}
yes.addEventListener('click', () => saveChoice(true));
no.addEventListener('click', () => saveChoice(false));

if (context.invalid) {
  location.replace('./?patient=' + patient.id);
} else if (correction || (chart.recordingConsent === true && !resumeManualIntake)) {
  // Corrections open the already-completed transcript and cannot record again.
  openCapture();
} else if (scenario === 'intake' && !chart.intake && chart.recordingConsent === null) {
  document.title = 'Recording consent · SecureScribe';
  if (resumeManualIntake) document.getElementById('consent-yes-help').textContent = 'Continue intake draft';
  gate.hidden = false;
  yes.disabled = false;
  no.disabled = false;
} else if (resumeManualIntake) {
  location.replace(store.documentLink(patient.id,{mode:'manual',resume:1}));
} else {
  openCapture();
}
