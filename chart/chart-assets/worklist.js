"use strict";

const engine = globalThis.SecureScribeEngine;
const store = globalThis.ShiftStore;
const query = new URLSearchParams(location.search);
if (query.has("patient") && !store.patients.some(patient => patient.id === query.get("patient"))) {
  location.replace("./");
  throw new Error("Unknown patient link; returning to the overview.");
}
let selected = store.getPatient(query.get("patient"));
const byId = id => document.getElementById(id);
const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function moment(date, time) {
  return (date && date !== store.today() ? dateLabel.format(new Date(date + "T12:00:00")) + " · " : "") + engine.formatTime(time);
}

function intakeSections(values, criteria) {
  const sections = Intake.sections.map(([title, fields]) => [title,
    fields.filter(([key]) => values?.[key]?.trim()).map(([key, label]) => [label, values[key]])]);
  if (criteria?.length) sections.push(["Personalized baseline at intake", criteria.map(item => [item.label, item.value])]);
  return sections.filter(([, fields]) => fields.length).map(([title, fields]) =>
    '<details class="intake-read-section"><summary>' + safe(title) + '</summary><dl>' +
    fields.map(([label, value]) => '<div><dt>' + safe(label) + '</dt><dd>' + safe(value) + '</dd></div>').join("") +
    '</dl></details>').join("");
}

byId("view-intake").addEventListener("click", () => {
  const state = store.read(selected.id);
  if (!state.intake) return;
  const entry = state.entries.find(item => item.id === state.intake.entryId);
  const note = entry && engine.shiftNote([entry]);
  const date = entry?.date && new Date(entry.date + "T12:00:00").toLocaleDateString(undefined, { dateStyle: "medium" });
  byId("saved-intake-patient").textContent = [selected.name, date, entry?.time && engine.formatTime(entry.time)].filter(Boolean).join(" · ");
  const consent = state.recordingConsent === null ? "Not recorded" : state.recordingConsent ? "Yes" : "No";
  const sections = '<p class="history-meta">Recording consent at intake · ' + consent + '</p>' + intakeSections(state.intake.values ?? entry?.intake, state.intake.criteria);
  byId("saved-intake-body").innerHTML = sections + (note
    ? '<details class="intake-read-section"><summary>Clinical note</summary><p class="history-full">' + safe(note) + '</p></details>' : "");
  const firstSection = byId("saved-intake-body").querySelector("details");
  if (firstSection) firstSection.open = true;
  else byId("saved-intake-body").textContent = "No intake findings recorded.";
  byId("saved-intake-dialog").showModal();
});

function captureLink(patient, scenario) {
  const params = new URLSearchParams({patient});
  if (scenario) params.set("scenario", scenario);
  return "./capture.html?" + params;
}
function renderTimeline(state, docLink) {
  const entries = state.entries.filter(entry => entry.source !== 'Mock baseline' &&
    !(entry.kind === 'starting' && (state.timelineCleared || entry.intakeNoteId)));
  const notes = entries.map(entry => ({entry, events:engine.timeline([entry])})).filter(note => note.events.length);
  notes.sort((a,b) => b.events.at(-1).occurredAt.localeCompare(a.events.at(-1).occurredAt));
  const rows = notes.map(({entry,events}) => {
    const first = events[0];
    const last = events.at(-1);
    const full = engine.shiftNote([entry]);
    const preview = events.flatMap(event => [...event.facts.map(f => f.text), ...(event.narrative || []).map(text=>engine.narrativeForDisplay(text,event.date,event.time))]).join('. ');
    const families = engine.detectedFamilies(entry.facts || []).map(id => id === 'general' ? 'Anxiety' : engine.templates.find(t=>t.id===id)?.label || 'Nursing note');
    const title = entry.captureTitle || (entry.intake ? 'Intake assessment' : entry.kind === 'starting' ? 'Reference assessment' : entry.followUpTo || entry.kind === 'reassessment' ? 'Reassessment' : families.join(' · ') || 'Nursing note');
    const range = first.occurredAt !== last.occurredAt ? '<small>to ' + safe(moment(last.date,last.time)) + '</small>' : '';
    const recordedCriteria = entry.id === state.intake?.entryId ? state.intake?.criteria : null;
    const intakeDetail = entry.intake ? intakeSections(entry.intake, recordedCriteria) : "";
    return '<article class="history-event"><details class="history-details" id="note-' + safe(entry.id) + '"><summary><time datetime="' + safe(first.occurredAt) + '">' + safe(moment(first.date,first.time)) + range + '</time><div class="history-note"><h3>' + safe(title) + '</h3><p class="history-excerpt">' + safe(preview) + '</p></div><span class="history-open">Read note</span></summary><div class="history-body"><p class="history-full">' + safe(full) + '</p>' + intakeDetail + '<p class="history-meta">' + (entry.source === "Sample chart" ? "Sample chart" : "Saved in this demo") + (entry.correctedAt ? ' · Corrected ' + safe(new Date(entry.correctedAt).toLocaleString()) : '') + '</p></div></details>' +
      (entry.kind === 'update' && entry.source !== 'Sample chart' ? '<a class="history-correct" href="' + safe(entry.captureScenario ? captureLink(selected.id,entry.captureScenario) : store.documentLink(selected.id,{correct:entry.id})) + '" aria-label="Correct ' + safe(title) + '">Correct note</a>' : '') + '</article>';
  });
  byId("timeline-count").textContent = rows.length + (rows.length === 1 ? " entry" : " entries");
  if (rows.length) {
    byId("patient-timeline").innerHTML = rows.join("");
  } else if (Intake.needed(state)) {
    byId("patient-timeline").innerHTML = '<div class="timeline-empty"><div class="pending-note"><span class="pending-label">Intake pending</span><h3>No documentation yet</h3><p>The intake note opens this patient’s timeline and establishes the baseline for later notes.</p>' +
      '<a href="' + safe(docLink) + '">' + (state.draft || state.intakeDraft ? "Resume intake" : "Open intake checklist") + ' <span aria-hidden="true">→</span></a></div></div>';
  } else {
    byId("patient-timeline").innerHTML = '<p class="subtext">No timeline entries to display.</p>';
  }
}

function renderSnapshot(state) {
  const profile = PatientContext.read(selected.id, state);
  const criteria = Intake.currentCriteria(state);
  const pins = state.snapshotItems || [];
  byId("snapshot-source").textContent = state.intake ? "Intake" : Object.keys(profile).length ? "Sample chart" : "Awaiting intake";
  const groups = PatientContext.groups.map(([title, items]) => {
    const values = items.filter(([key]) => profile[key]);
    if (!values.length) return "";
    return '<details class="snapshot-group"' + (title === "What helps" ? " open" : "") + '><summary><h3>' + safe(title) +
      '</h3><span>' + values.length + '</span></summary><dl>' + values.map(([key, label]) =>
      '<div id="snapshot-field-' + safe(key) + '" tabindex="-1"><dt>' + safe(label) + '</dt><dd>' + safe(profile[key]) + '</dd></div>').join("") + '</dl></details>';
  }).join("");
  const overview = profile.identity || profile.approach ? '<section class="snapshot-lead">' +
    (profile.identity ? '<strong>' + safe(profile.identity) + '</strong>' : "") +
    (profile.approach ? '<p>' + safe(profile.approach) + '</p>' : "") + '</section>' : "";
  const baseline = criteria.length ? '<details class="snapshot-group snapshot-baseline" open><summary><h3>Personalized baseline</h3><span>' +
    criteria.length + '</span></summary><dl>' + criteria.map((item, index) => '<div id="snapshot-baseline-' + index + '" tabindex="-1"><dt>' + safe(item.label) + '</dt><dd>' + safe(item.value) + '</dd></div>').join("") + '</dl></details>' : "";
  const pinned = pins.length ? '<section class="snapshot-group snapshot-pins"><h3>Pinned context</h3><dl>' + pins.map((item, index) =>
    '<div id="snapshot-pin-' + safe(item.id || 'index-' + index) + '" tabindex="-1"><dt>' + safe(item.title) + '</dt><dd>' + safe(item.text) + '</dd><dd class="pin-meta">' +
    (item.entryId ? '<a href="./?patient=' + safe(selected.id) + '&amp;entry=' + encodeURIComponent(item.entryId) + '">' + safe(item.source) + '</a>' : safe(item.source || "Manually added")) +
    '<button type="button" class="button text-button small" data-remove-pin="' + safe(item.id) + '" aria-label="Remove ' + safe(item.title) + '">Remove</button></dd></div>').join("") + '</dl></section>' : "";
  byId("patient-snapshot").innerHTML = overview + pinned + baseline + groups;
}

function render() {
  const state = store.read(selected.id);
  const isIntake = Intake.needed(state);
  const resume = isIntake && !state.draft?.text?.trim()
    ? null
    : isIntake ? { params: { resume: "1" }, label: "Resume intake" } : store.resumableDraft(selected.id);
  document.title = 'SecureScribe · ' + selected.name;
  byId("patient-name").textContent = selected.name;
  byId("patient-meta").textContent = "Room " + selected.room + " · " + selected.id;
  byId("patient-avatar").textContent = selected.name.split(" ").map(name => name[0]).join("");
  const docLink = store.documentLink(selected.id, resume?.params || {});
  const hasManualDraft = (state.draft?.text || state.intakeDraft) && !state.intakeDraft?.capture;
  const intakeLink = state.recordingConsent !== null && hasManualDraft ? docLink : captureLink(selected.id, "intake");
  const reassessmentLink = state.recordingConsent === true ? captureLink(selected.id) : store.documentLink(selected.id, { ...resume?.params, mode: "manual" });
  byId("document-care").href = isIntake ? intakeLink : reassessmentLink;
  byId("document-care").textContent = isIntake ? (state.intakeDraft || state.draft ? "Resume intake" : "Start intake") : "Document care";
  byId("documentation-nav").href = isIntake ? intakeLink : docLink;
  byId("overview-nav").href = "./?patient=" + encodeURIComponent(selected.id);
  byId("handoff-nav").href = "handoff.html?patient=" + encodeURIComponent(selected.id);
  byId("patient-count").textContent = store.patients.length;
  byId("patient-list").innerHTML = store.patients.map(patient => {
    const patientState = store.read(patient.id);
    const active = patient.id === selected.id;
    const status = Intake.needed(patientState) ? (patientState.draft || patientState.intakeDraft ? "Intake in progress" : "Intake needed") : "Baseline on file";
    return '<a class="worklist-patient" href="./?patient=' + safe(patient.id) + '"' +
      (active ? ' aria-current="true"' : '') + '><span class="patient-avatar" aria-hidden="true">' +
      safe(patient.name.split(" ").map(name => name[0]).join("")) + '</span><span><strong>' + safe(patient.name) +
      '</strong><small>Room ' + safe(patient.room) + '</small><span class="patient-status">' + safe(status) + '</span></span></a>';
  }).join("");

  renderSnapshot(state);

  const tasks = engine.openFollowUps(state.entries);
  byId("chart-status").textContent = isIntake ? "Intake needed" : "Baseline on file";
  byId("view-intake").hidden = !state.intake;
  byId("worklist-date").textContent = new Date(store.today() + "T12:00:00").toLocaleDateString(undefined,
    { month: "short", day: "numeric", year: "numeric" });
  byId("open-items-count").textContent = tasks.length + " open";
  byId("worklist-followups").innerHTML = tasks.length ? '<ul>' + tasks.map(task =>
    '<li><a href="' + safe(store.documentLink(selected.id, { followUp: task.entryId })) + '">' + safe(task.title) +
    '</a><small>' + safe(task.dueAt ? engine.followUpTiming(task.dueAt) + " · " + moment(task.dueAt.slice(0, 10), task.dueAt.slice(11, 16)) : "Time not set") + '</small></li>').join("") + '</ul>' : '<p class="subtext">No open follow-ups.</p>';
  renderTimeline(state, isIntake ? intakeLink : docLink);
  const entry = query.get("entry");
  const detail = entry && byId("note-" + entry);
  if (detail) {
    detail.open = true;
    detail.scrollIntoView({ block: "nearest" });
  }
}

window.addEventListener("pageshow", event => { if (event.persisted) render(); });
window.addEventListener("storage", event => { if (event.key === store.key) render(); });
render();

byId("reset-demo").addEventListener("click", () => {
  byId("reset-description").textContent = "Discard this tab’s changes and open Maya Rivera’s blank intake. Evan Brooks and Nina Patel will return to their example charts.";
  byId("reset-status").hidden = true;
  byId("reset-dialog").showModal();
});
byId("cancel-reset").addEventListener("click", () => byId("reset-dialog").close());
byId("confirm-reset").addEventListener("click", () => {
  if (store.resetDemo()) {
    location.replace(captureLink(store.patients[0].id, "intake"));
  } else {
    const status = byId("reset-status");
    status.hidden = false;
    status.textContent = "Unable to clear the demo data in this browser.";
  }
});
