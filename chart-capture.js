// Each task or correction owns a draft in this patient's tab-scoped chart.
const store = window.ShiftStore;
const engine = window.SecureScribeEngine;
const query = new URLSearchParams(location.search);
const patient = store.getPatient(query.get('patient'));
const chart = store.read(patient.id);
const correction = chart.entries.find(e => e.id === query.get('correct') && e.captureScenario);
const scenario = correction?.captureScenario || (Intake.needed(chart) ? 'intake' : 'baseline');
const followUp = correction ? correction.followUpTo : query.get('followUp');
const task = chart.entries.find(e => e.id === followUp);
const draftKey = correction ? 'edit-' + correction.id : followUp || 'new';
const draft = chart.captures[draftKey];
const invalid = (query.has('patient') && query.get('patient') !== patient.id)
  || (query.has('correct') && !correction)
  || (!correction && followUp && !engine.openFollowUps(chart.entries).some(f => f.entryId === followUp));
const firstCheck = task?.source === 'Sample chart';
const timeString = date => date.toTimeString().slice(0,5);
const time = correction?.time || draft?.time || [timeString(store.now()), task?.followUp?.dueAt?.slice(11,16) || ''].sort().pop();
export const context = {patient, chart, scenario, correction, followUp, task, draft, time, invalid,
  isRepeat: Boolean(task && !firstCheck), play: !draft && !correction && query.get('play') === '1'};
let committed = false;

export function persistCapture(data) {
  if (committed || invalid) return;
  const state = store.read(patient.id);
  if (state.intake && scenario === 'intake' && !correction) return;
  const pending = {...data, time, scenario, followUp, correct:correction?.id, updatedAt:new Date().toISOString()};
  const changes = {captures: {...state.captures, [draftKey]:pending}};
  if (scenario === 'intake' && !correction) {
    changes.intakeDraft = {...data.intake.form,capture:{text:data.text,values:data.intake.values}};
  }
  if (!store.write(patient.id,changes)) {
    document.querySelector('.chart-status').textContent = 'This browser could not keep the draft. Allow session storage and try again.';
  }
}

export function prepareManualIntake() {
  if (scenario !== 'intake' || correction) return;
  const state = store.read(patient.id);
  const pending = state.intakeDraft?.capture;
  if (!pending || state.intake) return;
  const {capture, ...form} = state.intakeDraft;
  const captures = {...state.captures};
  delete captures[draftKey];
  const populated = Object.fromEntries(Object.entries(pending.values).filter(([,v])=>v));
  committed = store.write(patient.id, {
    captures, draft:{...state.draft, text:pending.text, time, date:store.today(), manual:true,updatedAt:new Date().toISOString()},
    intakeDraft:{...form, values:{...populated, ...form.values}}
  });
}

export function saveCapture(sample, review) {
  const state = store.read(patient.id);
  const prior = state.entries.find(e=>e.id === correction?.id);
  if (committed || invalid || (correction && !prior)) return null;
  if (!correction && followUp && !engine.openFollowUps(state.entries).some(f=>f.entryId===followUp)) return null;
  if (scenario === 'intake' && ((!prior && state.intake) || Intake.fields.some(([key])=>!sample.intake?.values[key]?.trim()))) return null;
  const at = new Date().toISOString();
  const date = prior?.date || store.today();
  const text = review.note.trim();
  const facts = review.facts.map(f=>({...f,date,time}));
  const entry = engine.makeUpdateEntry({
    text, date, time, facts, narrative:[text], enteredAt: prior?.enteredAt || at,
    source:'Reviewed sample capture', followUpTo:followUp,
    followUp: review.due ? {dueAt:date+'T'+review.due, owner:'Assigned nurse'} : null
  });
  if (entry.followUp) entry.followUp.key = 'anxiety';
  Object.assign(entry,{
    patientId:patient.id, captureScenario:scenario, captureTitle:prior?.captureTitle || sample.title,
    captureCompletedTurns:sample.completedTurns, sourceText:sample.text, approvedNote:text, verbatim:true,
    personalizedFindings:review.personalizedFindings, request:review.request, safety:review.safety
  });
  if (prior) {
    entry.id = prior.id;
    entry.correctedAt = at;
    entry.originalSource = prior.originalSource || prior.sourceText;
  }
  const entries = prior ? state.entries.map(e=> e.id===prior.id ? entry : e) : [...state.entries,entry];
  const captures = {...state.captures};
  delete captures[draftKey];
  const change = {entries, captures};
  if (sample.intake) {
    entry.captureIntakeDraft = sample.intake.form;
    Object.assign(change, Intake.savedPatch(state, entries, entry, sample.intake.values, sample.intake.criteria, entry, at),{draft:null});
  }
  if (!store.write(patient.id,change)) return null;
  committed = true;
  if (!prior) {
    const after = new Date(date + 'T' + time);
    after.setMinutes(after.getMinutes()+3);
    store.advanceTo(timeString(after));
  }
  return entry.id;
}
