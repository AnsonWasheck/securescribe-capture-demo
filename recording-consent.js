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
const scenario = window.demoCaptureScenario;
const encounterTitle = scenario === 'intake' ? 'Admission intake' : 'Baseline reassessment';
gate.querySelector('.consent-encounter-title').textContent = encounterTitle;
no.addEventListener('click', () => {
  window.prepareManualIntake();
  location.assign(store.documentLink(patient.id, {mode: 'manual'}));
});
no.disabled = false;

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
    const entryFocus = workspace.querySelector('[data-view="full"] [data-capture-editor]') || document.getElementById('capture-title');
    entryFocus?.focus({preventScroll: true});
  } catch {
    status.textContent = 'Audio capture could not open. Try again or choose manual documentation.';
  } finally {
    yes.disabled = false;
    gate.removeAttribute('aria-busy');
  }
}
yes.addEventListener('click', openCapture);
yes.disabled = false;
// Opening an existing note is a correction. A missing note starts a new encounter.
if (query.get('scenario') === scenario && window.readDemoCapture(scenario)) openCapture();
