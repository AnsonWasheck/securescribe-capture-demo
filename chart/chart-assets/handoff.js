"use strict";

const engine = globalThis.SecureScribeEngine;
const store = globalThis.ShiftStore;
const byId = id => document.getElementById(id);
const picker = byId("handoff-patient");
const reviewButton = byId("mark-reviewed");
const query = new URLSearchParams(location.search);
if (query.has("patient") && !store.patients.some(patient => patient.id === query.get("patient"))) {
  location.replace("./");
  throw new Error("Unknown patient; returning to patient selection.");
}
let selected = store.getPatient(query.get("patient"));
let model;
const unsavedNotes = new Map();
const safetyLanguage = /\b(?:suicid\w*|homicid\w*|self[\s-]*(?:harm|injur\w*)|[sh][./ ]?i|c-?ssrs|safety|avh|elopement|harm to (?:self|others)|command hallucinations?)\b/i;
const dateTime = new Intl.DateTimeFormat(undefined, {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const monthDay = new Intl.DateTimeFormat(undefined, {month:"short",day:"numeric"});

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function formatMoment(value) {
  const [date, time] = String(value ?? "").split("T");
  if (!date || !time) return engine.formatTime(value);
  const label = engine.formatTime(time.slice(0,5));
  if (date === store.today()) return label;
  const day = new Date(date + "T12:00:00");
  return Number.isFinite(day.getTime()) ? monthDay.format(day) + " · " + label : label;
}

function enteredOn(value, date) {
  const timestamp = value ? new Date(value) : null;
  if (!timestamp || !Number.isFinite(timestamp.getTime())) return false;
  const [year, month, day] = date.split("-").map(Number);
  return timestamp.getFullYear() === year && timestamp.getMonth() + 1 === month && timestamp.getDate() === day;
}

function collect(patient) {
  const state = store.read(patient.id);
  const entries = state.entries;
  const today = store.today();
  const events = engine.timeline(entries);
  const startingKeys = new Set(engine.startingFields.map(field => field.key));
  const latest = new Map();
  for (const event of events) for (const fact of event.facts) if (startingKeys.has(fact.key)) latest.set(fact.key, {fact, event});
  const observations = engine.startingFields.flatMap(field => latest.has(field.key) ? [latest.get(field.key)] : []);
  const baseline = engine.baselineReference(entries, today, "23:59");
  const changedIds = new Set(events.filter(event => !event.date || event.date === today || enteredOn(event.enteredAt,today)).map(event => event.entryId));
  const notes = entries.filter(entry => entry.kind !== "starting" && (changedIds.has(entry.id) || enteredOn(entry.correctedAt,today)))
    .map(entry => ({entry, events:events.filter(event => event.entryId === entry.id), text:engine.shiftNote([entry])}))
    .sort((a,b) => (b.events.at(-1)?.occurredAt || "").localeCompare(a.events.at(-1)?.occurredAt || ""));
  const safetyNotes = notes.filter(note => safetyLanguage.test(note.text));
  const open = engine.openFollowUps(entries);
  const comments = unsavedNotes.get(patient.id) ?? String(state.handoff?.notes ?? "");
  // Every displayed clinical value, source revision, follow-up and manual note is part of the reviewed snapshot.
  const clinicalSignature = JSON.stringify({patient:patient.id, date:today, entries:entries.map(entry => [entry.id,entry.correctedAt,engine.shiftNote([entry]),entry.facts,entry.followUp,entry.followUpTo])});
  const signature = JSON.stringify([clinicalSignature,comments]);
  return {entries,observations,baseline,notes,safetyNotes,open,followUpDrafts:state.followUpDrafts,handoff:state.handoff,comments,signature,clinicalSignature};
}

function sourceUrl(entryId) {
  return "./?patient=" + encodeURIComponent(selected.id) + "&entry=" + encodeURIComponent(entryId) + "#note-" + encodeURIComponent(entryId);
}

function sourceLink(entryId, label) {
  return '<a class="handoff-source" href="' + safe(sourceUrl(entryId)) + '">' + safe(label) + '</a>';
}

function renderObservations() {
  const baseline = model.baseline;
  const baselineText = baseline ? 'Starting reference: ' + formatMoment(baseline.date + "T" + baseline.time) : 'Starting reference not recorded.';
  const rows = model.observations.map(({fact,event}) => '<div class="handoff-finding"><dt>' + safe(fact.label) + '</dt><dd>' + safe(fact.value) + '<small>' + sourceLink(event.entryId,formatMoment(event.occurredAt)) + (event.kind === "starting" ? ' · reference' : '') + '</small></dd></div>').join("");
  byId("handoff-observations").innerHTML = '<p class="handoff-meta baseline-caption">' + safe(baselineText) + '</p>' + (rows ? '<dl class="handoff-findings">' + rows + '</dl>' : '<p class="handoff-empty">No observations documented yet.</p>');
  byId("handoff-safety").innerHTML = model.safetyNotes.length
    ? '<p class="handoff-meta">Check the saved source for the assessment and context.</p><ul class="safety-sources">' + model.safetyNotes.map(note => '<li>' + sourceLink(note.entry.id, "Safety-related note · " + formatMoment(note.events[0]?.occurredAt)) + '</li>').join("") + '</ul>'
    : '<p class="handoff-empty">No current safety assessment captured in this summary.</p>';
}

function renderChanges() {
  byId("handoff-changes").innerHTML = model.notes.length ? model.notes.map(note => {
    const first = note.events[0];
    const last = note.events.at(-1);
    const time = formatMoment(first?.occurredAt);
    const range = last && last.occurredAt !== first?.occurredAt ? time + " – " + formatMoment(last.occurredAt) : time;
    const interventions = note.entry.facts.filter(fact => fact.kind === "intervention");
    const responses = note.entry.facts.filter(fact => fact.kind === "response" || fact.kind === "reassessment");
    const initial = note.entry.facts.find(fact => fact.kind !== "intervention" && fact.kind !== "response" && fact.kind !== "reassessment");
    const short = initial?.text || interventions[0]?.text || responses[0]?.text ||
      (first?.narrative?.[0] ? engine.narrativeForDisplay(first.narrative[0],first.date,first.time) : 'Nursing note');
    return '<article class="handoff-note"><div class="handoff-note-heading"><h4>' + safe(short) + '</h4><time class="handoff-meta">' + safe(range) + '</time></div>' +
      (interventions.length ? '<p><span class="handoff-inline-label">Care provided</span> ' + safe(interventions.map(fact=>fact.text).join("; ")) + '</p>' : '') +
      (responses.length ? '<p><span class="handoff-inline-label">Response / reassessment</span> ' + safe(responses.map(fact=>fact.text).join("; ")) + '</p>' : '') +
      '<details><summary>Full saved note</summary><p class="handoff-full-note">' + safe(note.text) + '</p></details>' + sourceLink(note.entry.id,"Open source note") + '</article>';
  }).join("") : '<p class="handoff-empty">No new notes documented today.</p>';
}

function renderFollowUps() {
  byId("handoff-followup-count").hidden = !model.open.length;
  byId("handoff-followup-count").textContent = model.open.length + " pending";
  byId("handoff-followups").innerHTML = model.open.length ? '<ul class="handoff-list">' + model.open.map(item => {
    const label = engine.followUpTiming(item.dueAt);
    const timing = label === "Time not set" ? label : label + " " + formatMoment(item.dueAt);
    const action = model.followUpDrafts?.[item.entryId]?.text?.trim() ? "Resume" : "Reassess";
    return '<li class="handoff-task"><div>' + sourceLink(item.entryId,item.title) + '<p class="handoff-meta">' + safe(timing + " · " + item.owner) + '</p></div><a class="handoff-task-link" href="' + safe(store.documentLink(selected.id,{followUp:item.entryId})) + '">' + action + '</a></li>';
  }).join("") + '</ul>' : '<p class="handoff-empty">No follow-ups planned in the saved notes.</p>';
}

function handoffText(current, comments = current.comments) {
  const observations = current.observations.map(({fact,event}) => fact.label + ": " + fact.value + " (" + formatMoment(event.occurredAt) + ")").join("\n");
  const notes = current.notes.map(note => note.text).join("\n\n");
  const followUps = current.open.map(item => item.title + " — " + (item.dueAt ? engine.followUpTiming(item.dueAt) + " " + formatMoment(item.dueAt) : "Time not set") + " — " + item.owner).join("\n");
  return [selected.name + " · " + selected.id + " · Room " + selected.room,
    "LATEST DOCUMENTED\n" + (observations || "No observations documented."),
    "SAFETY\n" + (current.safetyNotes.length ? "See safety-related source notes below; this summary does not replace the assessment." : "No current safety assessment captured in this summary."),
    "TODAY'S NOTES & CARE\n" + (notes || "No new notes documented today."),
    "OUTSTANDING FOLLOW-UPS\n" + (followUps || "No follow-ups planned in the saved notes."),
    "FOR NEXT SHIFT\n" + (comments.trim() || "No additional nursing comments."),
    "Demo only; not transmitted to an EHR or another clinician."].join("\n\n");
}

function renderReview() {
  const reviewed = model.handoff?.reviewedAt;
  const same = model.handoff?.signature === model.signature;
  reviewButton.hidden = Boolean(reviewed && same);
  reviewButton.disabled = unsavedNotes.has(selected.id);
  byId("handoff-status").textContent = unsavedNotes.has(selected.id) ? "Save the handoff comments before marking reviewed." : reviewed ? (same ? "Reviewed " + dateTime.format(new Date(reviewed)) : "Updated since last review") : "Ready for your review";
  byId("handoff-copy-text").value = handoffText(model);
}

function render() {
  model = collect(selected);
  picker.value = selected.id;
  byId("handoff-patient-name").textContent = selected.name;
  byId("handoff-patient-context").textContent = "Room " + selected.room + " · " + selected.unit + " · " + selected.id;
  byId("overview-link").href = "./?patient=" + encodeURIComponent(selected.id);
  byId("documentation-link").href = store.documentLink(selected.id,store.resumableDraft(selected.id)?.params || {});
  byId("handoff-link").href = "handoff.html?patient=" + encodeURIComponent(selected.id);
  const date = store.today();
  byId("handoff-shift-date").dateTime = date;
  byId("handoff-shift-date").textContent = monthDay.format(new Date(date + "T12:00:00"));
  byId("handoff-comments").value = model.comments;
  byId("handoff-comments-status").textContent = unsavedNotes.has(selected.id) ? "Could not save. Your text is available on this page." : model.comments ? "Saved until refresh" : "";
  byId("handoff-copy-status").textContent = "";
  byId("handoff-copy-preview").open = false;
  renderObservations();renderChanges();renderFollowUps();renderReview();
}

picker.replaceChildren(...store.patients.map(patient => new Option(patient.name,patient.id)));
picker.addEventListener("change", () => { selected = store.getPatient(picker.value); const url = new URL(location.href); url.searchParams.set("patient",selected.id); history.replaceState(history.state,"",url); render(); });
byId("handoff-comments").addEventListener("input", () => {
  const notes = byId("handoff-comments").value;
  const state = store.read(selected.id);
  if (store.write(selected.id,{handoff:{...state.handoff,notes}})) {
    unsavedNotes.delete(selected.id);
    byId("handoff-comments-status").textContent = "Saved until refresh";
  } else {
    unsavedNotes.set(selected.id,notes);
    byId("handoff-comments-status").textContent = "Could not save. Your text is available on this page.";
  }
  const updated = collect(selected);
  if (updated.clinicalSignature !== model.clinicalSignature) {
    render();byId("handoff-status").textContent = "Saved observations updated. Review this version.";
  } else { model = updated;renderReview(); }
});
reviewButton.addEventListener("click", () => {
  if (unsavedNotes.has(selected.id)) return;
  const latest = collect(selected);
  if (latest.signature !== model.signature) { render(); byId("handoff-status").textContent = "The saved notes changed. Review this updated summary."; return; }
  if (!store.write(selected.id,{handoff:{...latest.handoff,notes:latest.comments,reviewedAt:new Date().toISOString(),signature:latest.signature}})) { byId("handoff-status").textContent = "Review could not be saved in this browser.";return; }
  render();
});
byId("copy-handoff").addEventListener("click", async () => {
  const latest = collect(selected);
  if (latest.signature !== model.signature) { render(); byId("handoff-status").textContent = "The saved notes changed. Review this updated summary before copying.";return; }
  const textarea = byId("handoff-copy-text");
  const copiedName = selected.name;
  textarea.value = handoffText(model);
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(textarea.value);
    byId("handoff-status").textContent = "Handoff for " + copiedName + " copied. Nothing has been sent.";
  } catch {
    byId("handoff-copy-preview").open = true;textarea.focus();textarea.select();
    byId("handoff-copy-status").textContent = "Clipboard unavailable. The handoff is selected; use your device's Copy command.";
  }
});
window.addEventListener("pageshow",render);
window.addEventListener("storage",event => {if (event.key === store.key) render();});
render();
