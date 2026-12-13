"use strict";

const engine = globalThis.SecureScribeEngine;
const store = globalThis.ShiftStore;
const byId = id => document.getElementById(id);
const picker = byId("handoff-patient");
const reviewButton = byId("mark-reviewed");
const restart = byId("restart-dialog");
const query = new URLSearchParams(location.search);
if (query.has("patient") && !store.patients.some(patient => patient.id === query.get("patient"))) {
  location.replace("./");
  throw new Error("Unknown patient, returning to patient selection.");
}
let selected = store.getPatient(query.get("patient"));
let model;
const unsavedNotes = new Map();
const missingSafety = "No current assessment recorded in this summary.";
const intakeSafety = [
  ["si", "Suicidal ideation at intake"], ["harm", "Thoughts of harming others at intake"],
  ["selfHarm", "Self-harm and attempt history at intake"], ["safety", "Protective factors and safety plan at intake"]
];
const monthDay = new Intl.DateTimeFormat(undefined, {month:"short",day:"numeric"});
const timeOf = date => engine.formatTime(date.toTimeString().slice(0,5));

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

function sourceLink(id, label, description) {
  const encoded = encodeURIComponent(id);
  const href = "./?patient=" + encodeURIComponent(selected.id) + "&entry=" + encoded + "#note-" + encoded;
  return '<a class="handoff-source" href="' + safe(href) + '" aria-label="' + safe(label + " · " + description) + '">' + safe(label) + '</a>';
}

function anxietyChange(current, baseline) {
  if (!current) return null;
  const prior = baseline?.facts.find(fact => fact.key === "anxiety")?.value;
  const isRating = value => /^(?:[0-9]|10)\/10$/.test(value);
  const compare = isRating(prior) && isRating(current.value);
  const difference = compare && Number.parseInt(current.value, 10) - Number.parseInt(prior, 10);
  return {
    ...current,
    label: !compare ? "Anxiety" : difference > 0 ? "Anxiety increased" : difference < 0 ? "Anxiety decreased" : "Anxiety unchanged",
    prior: compare ? prior : null,
    priorTime: compare ? formatMoment(baseline.date + "T" + baseline.time) : ""
  };
}

function collect(patient) {
  const state = store.read(patient.id);
  const entries = state.entries;
  const today = store.today();
  const byEntry = new Map(entries.map(entry => [entry.id,entry]));
  const events = engine.timeline(entries).filter(event => event.kind !== "starting" && event.date === today);
  const notes = [];
  const latest = new Map();
  const care = [];
  const response = [];
  const safety = [];
  let request;
  for (const event of events) {
    const entry = byEntry.get(event.entryId);
    const source = {id:entry.id, when:formatMoment(event.occurredAt)};
    if (!notes.some(note => note.id === entry.id)) {
      const text = entry.approvedNote || entry.text || engine.shiftNote([entry]);
      const title = entry.captureTitle || (entry.intake ? "Admission intake" : entry.followUpTo ? "Reassessment" : "Nursing note");
      notes.unshift({...source, title, text, summary:entry.intake ? "Intake baseline recorded" : text});
      const otherSafety = new Set(entry.safety || []);
      if (entry.intake) {
        for (const [key,label] of intakeSafety) {
          const value = entry.intake[key];
          if (!value?.trim()) continue;
          safety.push({...source,label,value});
          otherSafety.delete(value);
        }
      }
      for (const value of otherSafety) safety.push({...source, value});
      if (entry.request?.trim()) request = {...source, value:entry.request};
      if (!entry.intake) {
        for (const finding of entry.personalizedFindings || []) latest.set(finding.key, {...finding, ...source});
      }
    }
    // Intake establishes the comparator and cannot also be a reassessment.
    if (entry.intake) continue;
    for (const fact of event.facts) {
      const row = {...source, value:fact.value || fact.text, label:fact.label};
      if (fact.kind === "intervention") care.push(row);
      else if (fact.key === "anxiety") latest.set(fact.key, row);
      else if (fact.kind === "response" || fact.kind === "reassessment") response.push(row);
      else latest.set(fact.key, row);
    }
  }
  // Baseline is only a comparator. It never supplies a missing observation.
  const baseline = engine.baselineReference(entries, today, events.at(-1)?.time || "23:59");
  const anxiety = anxietyChange(latest.get("anxiety"), baseline);
  latest.delete("anxiety");
  const observations = [...latest.values()];
  const tasks = engine.openFollowUps(entries).map(item => {
    const title = engine.requiresAnxiety(byEntry.get(item.entryId)) ? "Reassess anxiety" : item.title;
    const when = item.dueAt ? formatMoment(item.dueAt) : "Time not set";
    const overdue = engine.followUpTiming(item.dueAt, store.now()) === "Overdue";
    return {...item,title,when:overdue ? when + " · Overdue" : when};
  });
  const comments = unsavedNotes.get(patient.id) ?? String(state.handoff?.notes ?? "");
  // A correction, a changed source, a linked response or a comment invalidates review.
  const clinicalSignature = JSON.stringify([patient.id,today,entries.map(entry => [
    entry.id, entry.date, entry.time, entry.correctedAt, entry.approvedNote, entry.sourceText,
    entry.text, entry.facts, entry.narrativeEvents, entry.personalizedFindings,
    entry.intake, entry.safety, entry.request, entry.followUp, entry.followUpTo
  ])]);
  const signature = JSON.stringify([clinicalSignature,comments]);
  return {anxiety,observations,care,response,safety,request,notes,tasks,comments,handoff:state.handoff,signature,clinicalSignature};
}

function findingRow(item) {
  const label = item.label ? '<strong>' + safe(item.label) + '</strong> · ' : '';
  return '<div class="handoff-finding"><span>' + label + safe(item.value) + '</span>' +
    sourceLink(item.id,item.when,"View source for " + (item.label || "note")) + '</div>';
}

function empty(text) {
  return '<p class="handoff-empty">' + safe(text) + '</p>';
}

function renderObservations() {
  const {anxiety,observations,care,response,safety,request,notes} = model;
  let headline = "";
  if (anxiety) {
    const prior = anxiety.prior ? safe(anxiety.prior) + ' → ' : '';
    const when = anxiety.prior ? "Baseline " + anxiety.priorTime + " → " + anxiety.when : anxiety.when;
    headline = '<div class="handoff-change"><div class="handoff-trend">' + safe(anxiety.label) +
      '<span class="handoff-trend-values">' + prior + '<strong>' + safe(anxiety.value) + '</strong></span></div>' +
      '<div class="handoff-trend-meta"><span class="handoff-meta">' + safe(when) + '</span>' +
      sourceLink(anxiety.id,"View source","Anxiety at " + anxiety.when) + '</div></div>';
  }
  const rows = headline + observations.map(findingRow).join("");
  const narrative = notes[0] && !care.length && !response.length;
  byId("handoff-observations").innerHTML = rows || (narrative
    ? findingRow({...notes[0],value:notes[0].summary})
    : empty("No new findings recorded in this summary."));
  byId("handoff-care").innerHTML = care.map(item => findingRow({...item,label:""})).join("") || empty("No intervention recorded in this summary.");
  byId("handoff-response").innerHTML = response.map(item => findingRow({...item,label:""})).join("") || empty("No response recorded in this summary.");
  byId("handoff-safety").innerHTML = safety.map(findingRow).join("") || empty(missingSafety);
  byId("handoff-request").hidden = !request;
  byId("handoff-request").innerHTML = request ? findingRow(request) : "";
}

function renderHistory() {
  byId("history-count").textContent = model.notes.length;
  byId("handoff-changes").innerHTML = model.notes.map(note =>
    '<article class="handoff-note"><div class="history-heading"><span>' + safe(note.when + " · " + note.title) +
    '</span>' + sourceLink(note.id,"View source",note.title + " at " + note.when) +
    '</div><p class="handoff-full-note">' + safe(note.text) + '</p></article>'
  ).join("") || empty("No notes saved this shift.");
}

function renderFollowUps() {
  byId("handoff-followups").innerHTML = model.tasks.map(item =>
    '<div class="handoff-task"><div class="handoff-action"><time>' + safe(item.when) + '</time>' +
    '<a href="' + safe(store.actionLink(selected.id,item.entryId)) + '">' + safe(item.title) + '</a></div>' +
    sourceLink(item.entryId,"View source",item.title + " at " + item.when) + '</div>'
  ).join("") || empty("No outstanding follow-ups in the saved notes.");
}

function handoffText() {
  const {anxiety,observations,care,response,safety,request,tasks,notes,comments} = model;
  const line = item => item.when + " · " + item.value;
  const lines = [selected.name + " · Room " + selected.room + " · " + selected.id,
    "Shift handoff · " + store.today() + " · " + timeOf(store.now()), ""];
  if (anxiety) lines.push(anxiety.label + " · " + (anxiety.prior ? anxiety.prior + " → " : "") + anxiety.value + " (" + anxiety.when + ")");
  for (const item of observations) lines.push(item.label + " · " + line(item));
  for (const item of care) lines.push("Care provided · " + line(item));
  for (const item of response) lines.push("Patient response · " + line(item));
  if (!anxiety && !observations.length && !care.length && !response.length && notes.length) lines.push(line({...notes[0],value:notes[0].summary}));
  lines.push("", "For the next shift");
  for (const item of tasks) lines.push(item.when + " · " + item.title + " · " + item.owner);
  if (request) lines.push(line(request));
  const safetyText = safety.map(item => (item.label ? item.label + " · " : "") + line(item)).join("\n");
  lines.push("Safety documentation · " + (safetyText || missingSafety));
  if (comments.trim()) lines.push("Nursing comments · " + comments.trim());
  lines.push("", "Demo only. Nothing is signed, sent or written to an EHR.");
  return lines.join("\n");
}

function renderReview() {
  const reviewedAt = model.handoff?.reviewedAt;
  const reviewed = reviewedAt && model.handoff.signature === model.signature;
  const failed = unsavedNotes.has(selected.id);
  reviewButton.hidden = Boolean(reviewed);
  reviewButton.disabled = failed || !model.notes.length;
  byId("copy-handoff").disabled = !model.notes.length;
  byId("completion-panel").hidden = !reviewed;
  byId("handoff-status").textContent = failed ? "Save the comments before reviewing." :
    reviewed ? "Reviewed at " + timeOf(new Date(reviewedAt)) :
    reviewedAt ? "Updated since last review" :
    model.notes.length ? "Ready for your review" : "Save a note before reviewing this handoff.";
  byId("handoff-copy-text").value = handoffText();
  byId("handoff-copy-status").textContent = "";
  byId("handoff-copy-preview").hidden = true;
}

function render() {
  model = collect(selected);
  picker.value = selected.id;
  document.title = "Shift handoff · " + selected.name + " · SecureScribe";
  byId("handoff-patient-name").textContent = selected.name;
  byId("handoff-patient-context").textContent = "Room " + selected.room + " · " + selected.unit + " · " + selected.id;
  byId("overview-link").href = "./?patient=" + encodeURIComponent(selected.id);
  byId("explore-patient").href = "./?patient=" + (selected.id === "SS-1086" ? "SS-1042" : "SS-1086");
  byId("handoff-shift-date").dateTime = store.now().toISOString();
  byId("handoff-shift-date").textContent = timeOf(store.now());
  byId("handoff-comments").value = model.comments;
  byId("handoff-comments-status").textContent = unsavedNotes.has(selected.id) ? "Could not save in this tab. Your comments remain on this page." : "";
  byId("handoff-history").open = false;
  byId("demo-link").hidden = true;
  byId("demo-link-status").textContent = "";
  renderObservations();
  renderHistory();
  renderFollowUps();
  renderReview();
}

picker.replaceChildren(...store.patients.map(patient => new Option(patient.name,patient.id)));
picker.addEventListener("change", () => {
  selected = store.getPatient(picker.value);
  history.replaceState(history.state, "", "handoff.html?patient=" + encodeURIComponent(selected.id));
  render();
  window.Chartside?.publish("switch");
});

byId("handoff-comments").addEventListener("input", event => {
  const notes = event.target.value;
  const state = store.read(selected.id);
  if (store.write(selected.id,{handoff:{...state.handoff,notes}})) {
    unsavedNotes.delete(selected.id);
    byId("handoff-comments-status").textContent = "Saved in this tab";
  } else {
    unsavedNotes.set(selected.id,notes);
    byId("handoff-comments-status").textContent = "Could not save in this tab. Your comments remain on this page.";
  }
  const updated = collect(selected);
  if (updated.clinicalSignature !== model.clinicalSignature) {
    render();
    byId("handoff-status").textContent = "Saved observations changed. Review this version.";
  } else {
    model = updated;
    renderReview();
  }
});

function currentSummary() {
  if (collect(selected).signature === model.signature) return true;
  render();
  byId("handoff-status").textContent = "The saved notes changed. Review this updated summary.";
  return false;
}

reviewButton.addEventListener("click", () => {
  if (reviewButton.disabled || !currentSummary()) return;
  if (!store.write(selected.id,{handoff:{notes:model.comments,reviewedAt:store.now().toISOString(),signature:model.signature}})) {
    byId("handoff-status").textContent = "Review could not be saved in this browser.";
    return;
  }
  render();
  byId("completion-title").focus({preventScroll:true});
  byId("completion-panel").scrollIntoView({block:"nearest"});
});

async function copyText(field, status, success, fallback) {
  const signature = model.signature;
  try {
    await navigator.clipboard.writeText(field.value);
    if (model.signature === signature) status.textContent = success;
  } catch {
    if (model.signature !== signature) return;
    fallback.hidden = false;
    field.focus();
    field.select();
    status.textContent = "Text selected. Use your device’s Copy command.";
  }
}
byId("copy-handoff").addEventListener("click", () => {
  if (!currentSummary()) return;
  copyText(byId("handoff-copy-text"),byId("handoff-copy-status"),"Handoff copied for " + selected.name + ".",byId("handoff-copy-preview"));
});
byId("copy-demo-link").addEventListener("click", () => {
  const field = byId("demo-link");
  field.value = new URL("./",location.href).href;
  copyText(field,byId("demo-link-status"),"Demo link copied.",field);
});
byId("restart-demo").addEventListener("click", () => {
  byId("restart-status").textContent = "";
  restart.showModal();
});
byId("cancel-restart").addEventListener("click", () => restart.close());
byId("confirm-restart").addEventListener("click", () => {
  if (store.resetDemo()) location.replace("./?patient=SS-1086");
  else byId("restart-status").textContent = "Could not restart the demo in this browser.";
});

window.addEventListener("pageshow", event => { if (event.persisted) render(); });
window.addEventListener("storage", event => { if (event.key === store.key) render(); });
store.advanceTo("07:00");
render();
window.Chartside?.publish("switch");
