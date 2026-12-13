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
  const note = entry && reviewedText(entry);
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

function symbol(path) {
  return '<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
}
const clockIcon = symbol('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
const checkIcon = symbol('<path d="m5 12 4.5 4.5L19 7"/>');
const arrowIcon = symbol('<path d="M4 12h16m-6-6 6 6-6 6"/>');
const noteIcon = symbol('<path d="M16 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-6M10 14l1-4 7-7 3 3-7 7-4 1Z"/>');

function reviewedText(entry) {
  return entry.approvedNote || engine.shiftNote([entry]) || entry.text || "";
}

function entryTitle(entry) {
  if (entry.intake) return "Intake assessment";
  if (entry.kind === "starting") return "Baseline assessment";
  if (entry.captureTitle) return entry.captureTitle;
  if (entry.followUpTo || entry.kind === "reassessment") return "Reassessment";
  if (entry.followUp?.key === "anxiety") return "Anxiety follow-up";
  const families = engine.detectedFamilies(entry.facts || []);
  return families.map(id => id === "general" ? "Anxiety" : engine.templates.find(t => t.id === id)?.label)
    .filter(Boolean).join(" · ") || "Nursing note";
}

function dueTime(task) {
  return task.dueAt ? moment(task.dueAt.slice(0, 10), task.dueAt.slice(11, 16)) : "Time not set";
}

function taskStatus(task) {
  if (!task.dueAt) return "Follow-up open";
  const remaining = new Date(task.dueAt).getTime() - store.now().getTime();
  return remaining < 0 ? "Overdue" : remaining === 0 ? "Due now" : "Due " + dueTime(task);
}

function noteLink(id) {
  return "./?" + new URLSearchParams({ patient: selected.id, entry: id }) + "#note-" + encodeURIComponent(id);
}

function linkedNotes(entry, state) {
  const preceding = state.entries.find(item => item.id === entry.followUpTo);
  const next = state.entries.find(item => item.followUpTo === entry.id);
  const link = (note, label) => '<a class="text-action" href="' + safe(noteLink(note.id)) + '">' +
    label + ' · ' + safe(moment(note.date, note.time)) + '</a>';
  return (preceding ? link(preceding, "Original note") : "") + (next ? link(next, "Linked reassessment") : "");
}

function noteSource(entry) {
  const source = (title, text) => '<details class="intake-read-section"><summary>' + title +
    '</summary><p class="history-full">' + safe(text) + '</p></details>';
  const typed = entry.typedText?.trim() ? entry.typedText : "";
  // Only older recordings kept the transcript in the combined source field.
  const transcript = entry.transcript ?? (entry.captureScenario && !typed ? entry.sourceText : "");
  const legacyText = !entry.captureScenario && !typed && !transcript && entry.sourceText && entry.sourceText !== entry.approvedNote;
  const original = entry.originalSource && entry.originalSource !== entry.sourceText;
  return (transcript?.trim() ? source("Source transcript", transcript) : "") +
    (typed ? source("Nurse-entered text", typed) : "") +
    (legacyText ? source("Source text", entry.sourceText) : "") +
    (original ? source("Source before correction", entry.originalSource) : "");
}

function correctionLink(entry) {
  if (entry.source === "Sample chart" || entry.kind !== "update") return "";
  const params = { patient: selected.id, correct: entry.id };
  const href = entry.captureScenario ? "capture.html?" + new URLSearchParams(params) :
    store.documentLink(selected.id, { correct: entry.id, mode: "manual" });
  return '<a class="text-action history-correct" href="' + safe(href) + '">Correct note</a>';
}

function renderTimeline(state) {
  const notes = state.entries.filter(entry => entry.source !== "Mock baseline" &&
      !(entry.kind === "starting" && (state.timelineCleared || entry.intakeNoteId)))
    .map(entry => ({entry, events: engine.timeline([entry])}))
    .filter(row => row.events.length || row.entry.approvedNote)
    .sort((a, b) => (b.events.at(-1)?.occurredAt || "").localeCompare(a.events.at(-1)?.occurredAt || ""));
  byId("timeline-count").textContent = notes.length + (notes.length === 1 ? " entry" : " entries");
  if (!notes.length) {
    byId("patient-timeline").innerHTML = '<p class="timeline-empty">' +
      (Intake.needed(state) ? "The first note will appear here when you save the intake." : "No entries to display.") + '</p>';
    return;
  }
  byId("patient-timeline").innerHTML = notes.map(({entry, events}) => {
    const first = events[0] || entry;
    const last = events.at(-1) || first;
    const range = first.occurredAt !== last.occurredAt ? '<small>to ' + safe(moment(last.date, last.time)) + '</small>' : '';
    const preview = entry.approvedNote || events.flatMap(event => [
      ...event.facts.map(f => f.text),
      ...event.narrative.map(text => engine.narrativeForDisplay(text, event.date, event.time))
    ]).join(". ");
    const intake = entry.intake ? intakeSections(entry.intake, state.intake?.criteria) : "";
    const meta = (entry.source === "Sample chart" ? "Sample chart" : "Saved in this demo") + (entry.correctedAt ? " · Corrected" : "");
    return '<article class="history-event"><details class="history-details" id="note-' + safe(entry.id) + '">' +
      '<summary><time datetime="' + safe(first.occurredAt || entry.date + "T" + entry.time) + '">' + safe(moment(first.date, first.time)) + range + '</time>' +
      '<div class="history-note"><h3>' + safe(entryTitle(entry)) + '</h3><p class="history-excerpt">' + safe(preview) + '</p></div></summary>' +
      '<div class="history-body"><p class="history-full">' + safe(reviewedText(entry)) + '</p>' +
      '<p class="history-meta">' + meta + '</p>' + intake + noteSource(entry) +
      '<div class="history-actions"><button class="text-action" type="button" data-ehr="' + safe(entry.id) + '" aria-haspopup="dialog">View sample EHR chart</button>' +
      correctionLink(entry) + linkedNotes(entry, state) + '</div></div></details></article>';
  }).join("");
}

function openPreview(entryId) {
  const state = store.read(selected.id);
  const entry = state.entries.find(item => item.id === entryId);
  if (!entry) return;
  const fields = [...(entry.facts || []), ...(entry.personalizedFindings || [])]
    .filter(item => item.value || item.text)
    .map(item => [item.label || "Finding", item.value || item.text]);
  if (entry.request) fields.push(["Patient request", entry.request]);
  if (entry.followUp) {
    const task = engine.openFollowUps(state.entries).find(task => task.entryId === entryId);
    fields.push(["Reassessment", task ? dueTime(task) : "Completed"]);
  }
  const details = fields.length ? '<section><h3>Assessment and follow-up</h3><dl class="ehr-fields">' +
    fields.map(([label, value]) => '<div><dt>' + safe(label) + '</dt><dd>' + safe(value) + '</dd></div>').join("") +
    '</dl></section>' : "";
  const dialog = byId("ehr-preview");
  byId("ehr-body").innerHTML =
    '<div class="ehr-patient"><strong>' + safe(selected.name) + '</strong><p>' + safe(byId("patient-meta").textContent) + '</p></div>' +
    '<section><h3>' + safe(entryTitle(entry)) + '</h3><p class="history-meta">' +
    safe([dateLabel.format(new Date(entry.date + "T12:00:00")), engine.formatTime(entry.time),
      entry.source === "Sample chart" ? "Sample chart" : "Nursing note"].join(" · ")) + '</p>' +
    '<p class="history-full">' + safe(reviewedText(entry)) + '</p></section>' +
    details + (entry.intake ? intakeSections(entry.intake, state.intake?.criteria) : "") +
    '<p class="ehr-disclaimer">This example shows how the note could appear in a chart. Nothing was sent to an EHR.</p>';
  dialog.showModal();
  dialog.scrollTop = 0;
}

byId("patient-timeline").addEventListener("click", event => {
  const button = event.target.closest("[data-ehr]");
  if (button) openPreview(button.dataset.ehr);
});
byId("preview-saved").addEventListener("click", () => openPreview(query.get("entry")));
for (const id of ["open-chartside", "preview-chartside"]) {
  byId(id).addEventListener("click", () => window.Chartside.open());
}

function renderSnapshot(state) {
  const profile = PatientContext.read(selected.id, state);
  const criteria = Intake.currentCriteria(state);
  const pins = state.snapshotItems || [];
  const groups = [...PatientContext.groups].sort(([a], [b]) => Number(b === "What helps") - Number(a === "What helps")).map(([title, items]) => {
    const values = items.filter(([key]) => profile[key]);
    if (!values.length) return "";
    return '<details class="snapshot-group"><summary><h3>' + safe(title === "Communication & access" ? "Communication" : title) +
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
  byId("patient-snapshot").innerHTML = overview + pinned + baseline + groups || '<p class="snapshot-empty">Patient preferences will appear here after intake.</p>';
}

function renderPatients() {
  byId("patient-count").textContent = store.patients.length;
  byId("patient-list").innerHTML = store.patients.map(patient => {
    const state = store.read(patient.id);
    const task = engine.openFollowUps(state.entries)[0];
    const draft = store.activeDraft(patient.id);
    const status = draft ? "Draft in progress" : task ? taskStatus(task) : Intake.needed(state) ? "Intake needed" : "Up to date";
    const attention = task && task.dueAt && new Date(task.dueAt) <= store.now();
    const initials = patient.name.split(" ").map(part => part[0]).join("");
    return '<a class="worklist-patient" href="./?patient=' + safe(patient.id) + '"' +
      (patient.id === selected.id ? ' aria-current="true"' : '') + '>' +
      '<span class="patient-avatar" aria-hidden="true">' + safe(initials) + '</span>' +
      '<span class="patient-label"><strong>' + safe(patient.name) + '</strong><span class="patient-room">Room ' + safe(patient.room) + '</span>' +
      '<span class="patient-status' + (attention ? ' due' : '') + '">' + safe(status) + '</span></span></a>';
  }).join("");
}

function isSimulatedCapture(href) {
  const target = new URL(href, location.href);
  return target.pathname.endsWith("/capture.html") && target.searchParams.get("mode") !== "manual";
}

function renderConfirmation(entry, tasks) {
  const task = tasks.find(task => task.entryId === entry.id);
  byId("next-action").dataset.state = "saved";
  byId("action-icon").innerHTML = checkIcon;
  byId("action-title").textContent = entry.intake ? "Admission intake saved" : "Nursing note saved";
  byId("saved-time").textContent = entry.savedTime ? engine.formatTime(entry.savedTime) : byId("worklist-date").textContent;
  byId("action-context").innerHTML = '<dl class="saved-updates">' +
    '<div><dt>Patient timeline</dt><dd>Updated</dd></div>' +
    '<div><dt>Shift handoff</dt><dd>Updated</dd></div>' +
    (task ? '<div><dt>Next reassessment</dt><dd><a href="' + safe(store.actionLink(selected.id, task.entryId)) +
      '">' + safe(dueTime(task)) + '</a></dd></div>' : "") + '</dl>';
  const button = byId("document-care");
  button.href = byId("handoff-nav").href;
  button.innerHTML = "Review handoff" + arrowIcon;
  byId("documentation-nav").hidden = true;
  byId("preview-saved").hidden = false;

  // Starting an independent note must leave any planned reassessment open.
  const fresh = store.actionLink(selected.id);
  byId("new-capture").hidden = !isSimulatedCapture(fresh);
  byId("new-capture").href = fresh;
  byId("new-manual").href = store.documentLink(selected.id, { mode: "manual" });
  byId("new-note").hidden = false;
  return task;
}

function renderTask(state, task, draft) {
  const isIntake = Intake.needed(state);
  const source = task && state.entries.find(entry => entry.id === task.entryId);
  const anxiety = source?.followUp?.key === "anxiety";
  const due = task && (!task.dueAt || new Date(task.dueAt) <= store.now());
  const href = draft?.href || store.actionLink(selected.id, task?.entryId);
  const isCapture = isSimulatedCapture(href);
  byId("new-note").hidden = true;
  let title, message, action;
  if (draft) {
    title = "Unfinished documentation";
    message = "Your draft is saved in this tab.";
    action = draft.label;
  } else if (task) {
    title = (anxiety ? "Anxiety reassessment" : "Reassessment") + (due ? " due" : " scheduled");
    const last = anxiety && engine.latestFindings(state.entries).find(f => f.key === "anxiety");
    message = last ? 'Previous rating <strong>' + safe(last.value) + '</strong>' : safe(task.title);
    if (taskStatus(task) !== "Due now") message += ' · ' + safe(taskStatus(task));
    action = "Start reassessment";
  } else if (isIntake) {
    title = "Intake needed";
    message = "Record the admission assessment to establish a baseline.";
    action = "Start intake";
  } else {
    title = "Up to date";
    message = "No open follow-ups.";
    action = "Document care";
  }
  byId("next-action").dataset.state = draft ? "draft" : due ? "due" : "ready";
  byId("action-icon").innerHTML = !draft && task ? clockIcon : noteIcon;
  byId("action-title").textContent = title;
  byId("saved-time").textContent = "";
  byId("action-context").innerHTML = '<p>' + message + '</p>' +
    (isCapture && !draft && !isIntake ? '<small>Simulated conversation · No microphone</small>' : "");
  const button = byId("document-care");
  button.href = href;
  button.innerHTML = safe(action) + arrowIcon;
  byId("preview-saved").hidden = true;
  const manual = byId("documentation-nav");
  manual.hidden = isIntake || !isCapture || Boolean(draft);
  manual.href = store.documentLink(selected.id, { mode: "manual", followUp: task?.entryId });
}

function render() {
  const state = store.read(selected.id);
  const draft = store.activeDraft(selected.id);
  const tasks = engine.openFollowUps(state.entries);
  const selectedEntry = state.entries.find(entry => entry.id === query.get("entry"));
  const saved = query.get("saved") === "1" && selectedEntry && selectedEntry.source !== "Sample chart" && !draft;
  document.title = "SecureScribe · " + selected.name;
  byId("patient-name").textContent = selected.name;
  byId("patient-meta").textContent = "Room " + selected.room + " · " + selected.id;
  byId("overview-nav").href = "./?patient=" + encodeURIComponent(selected.id);
  byId("handoff-nav").href = "handoff.html?patient=" + encodeURIComponent(selected.id);
  byId("view-intake").hidden = !state.intake;
  const now = store.now();
  byId("worklist-date").textContent = engine.formatTime(now.toTimeString().slice(0, 5));
  byId("worklist-date").dateTime = now.toISOString();
  renderPatients();
  renderSnapshot(state);

  let current = tasks[0];
  if (saved) current = renderConfirmation(selectedEntry, tasks);
  else {
    renderTask(state, current, draft);
    if (draft) current = tasks.find(task => new URL(draft.href, location.href).searchParams.get("followUp") === task.entryId);
  }
  const remaining = tasks.filter(task => task !== current);
  byId("worklist-followups").innerHTML = remaining.map(task =>
    '<a class="text-action" href="' + safe(store.actionLink(selected.id, task.entryId)) + '">' + clockIcon +
    'Reassess · ' + safe(dueTime(task)) + '</a>').join("");
  renderTimeline(state);

  // A handoff can point at the hidden reference assessment for a saved intake.
  const source = selectedEntry?.intakeNoteId || selectedEntry?.id;
  const detail = !saved && source && byId("note-" + source);
  if (detail) {
    detail.open = true;
    detail.scrollIntoView({ block: "start" });
  }
}

window.addEventListener("pageshow", event => { if (event.persisted) render(); });
window.addEventListener("storage", event => { if (event.key === store.key) render(); });
render();
byId("reset-demo").addEventListener("click", () => {
  byId("reset-status").hidden = true;
  byId("reset-dialog").showModal();
});
byId("cancel-reset").addEventListener("click", () => byId("reset-dialog").close());
byId("confirm-reset").addEventListener("click", () => {
  if (store.resetDemo()) {
    location.replace("./?patient=SS-1086");
  } else {
    const status = byId("reset-status");
    status.hidden = false;
    status.textContent = "Unable to clear the demo data in this browser.";
  }
});
