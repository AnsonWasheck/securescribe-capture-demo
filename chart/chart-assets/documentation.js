"use strict";

const engine = globalThis.SecureScribeEngine;
const store = globalThis.ShiftStore;
const params = new URLSearchParams(location.search);
const requestedPatient = params.get("patient");
if (requestedPatient !== null && !store.patients.some(item => item.id === requestedPatient)) {
  location.replace("./");
  throw new Error("Unknown patient; returning to patient overview.");
}
const patient = store.getPatient(requestedPatient);
const patientId = patient.id;
const byId = (id) => document.getElementById(id);
const form = byId("compose-form");
const noteInput = byId("update-note");
const eventDate = byId("event-date");
const eventTime = byId("event-time");
const noteTemplate = byId("note-template");
const dialog = byId("workspace-dialog");
const reviewPanel = byId("review-panel");
const intake = globalThis.Intake;
const intakePanel = byId("intake-panel");

let state = store.read(patientId);
if (Intake.needed(state) && !params.has('correct') && !params.has('followUp') &&
    params.get('mode') !== 'manual' && (state.recordingConsent === null || (!state.draft?.text && (!state.intakeDraft || state.intakeDraft.capture)))) {
  location.replace('./capture.html?' + new URLSearchParams({patient:patientId, scenario:'intake'}));
}
const followUpTo = engine.openFollowUps(state.entries).find(task => task.entryId === params.get("followUp"))?.entryId ?? null;
const editingEntryId = !followUpTo && state.entries.find(entry => entry.id === params.get("correct") && entry.kind === "update")?.id || null;
// A stale task or a correction belonging to another chart must never become a
// new note by accident. Capture corrections stay in their own editor.
const editingEntry = state.entries.find(entry => entry.id === editingEntryId);
if ((params.has("followUp") && !followUpTo) || (params.has("correct") && !editingEntry?.manual)) {
  location.replace(editingEntry?.captureScenario
    ? "./capture.html?" + new URLSearchParams({patient:patientId, correct:editingEntryId})
    : "./?patient=" + encodeURIComponent(patientId));
  throw new Error("Returning to the current chart.");
}
let pending = null;
let planned = null;
let toastTimer;
let storageAvailable = true;
let activeCheckId = null;
let liveTimer;
let sourceFlashTimer;
let intakeDraft = intake.restoreDraft();
let intakeMatches = {};

function safe(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

function clockNow() {
  return store.now().toTimeString().slice(0, 5);
}

function when(date, time) {
  const day = date ? new Date(date + "T12:00:00") : null;
  const shortDate = day && !Number.isNaN(day.valueOf()) ? day.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  return [shortDate, time ? engine.formatTime(time) : ""].filter(Boolean).join(" · ");
}

function entered(isoDateTime) {
  const date = isoDateTime ? new Date(isoDateTime) : null;
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "";
}

function freshState() {
  return storageAvailable ? store.read(patientId) : state;
}

function persist(patch) {
  state = { ...freshState(), ...patch };
  storageAvailable = store.write(patientId, patch);
  return storageAvailable;
}

function toast(message) {
  const status = byId("toast");
  status.textContent = message;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { status.textContent = ""; }, 5500);
}

function announceSaved(message) {
  toast(storageAvailable ? message : message + " · Available in this session only");
}

function templateDetails(id) {
  return engine.templates.find(template => template.id === id) ?? engine.templates[0];
}

function currentDraft(source) {
  if (followUpTo) return source.followUpDrafts?.[followUpTo];
  if (editingEntryId) return source.correctionDrafts?.[editingEntryId];
  return source.draft;
}

function draftPatch(source, value) {
  const key = followUpTo ? "followUpDrafts" : "correctionDrafts";
  const id = followUpTo || editingEntryId;
  if (!id) return { draft: value };

  const drafts = { ...source[key] };
  if (value) drafts[id] = value;
  else delete drafts[id];
  return { [key]: drafts };
}

function saveDraft() {
  const text = noteInput.value;
  const value = text.trim() ? {
    text,
    date: eventDate.value,
    time: eventTime.value,
    template: noteTemplate.value,
    followUpTo,
    editingEntryId,
    review: pending,
    planned,
    manual: true,
    updatedAt: new Date().toISOString(),
  } : null;
  const source = freshState();
  if (isIntake() && editingEntryId && value) value.intakeDraft = intakeDraft;
  if (value || currentDraft(source)) persist(draftPatch(source, value));
  byId("draft-status").textContent = value
    ? (storageAvailable ? "Draft saved in this tab" : "Draft available on this page only")
    : "";
}

function emptyState(message) {
  return '<p class="empty-state">' + safe(message) + '</p>';
}

function renderContext() {
  byId("patient-name").textContent = patient.name;
  byId("patient-meta").textContent = ["Room " + patient.room, patient.unit, patient.id].join(" · ");
  byId("handoff-link").href = "handoff.html?patient=" + encodeURIComponent(patientId);
  byId("documentation-nav").href = store.documentLink(patientId, {mode: "manual", followUp: followUpTo, correct: editingEntryId});
  byId("overview-link").href = "./?patient=" + encodeURIComponent(patientId);

  document.querySelector(".brand").href = byId("overview-link").href;
  byId("patient-care-note").textContent = PatientContext.quickNote(patientId, state);

  const task = engine.openFollowUps(state.entries).find(item => item.entryId === followUpTo);
  const context = byId("follow-up-context");
  context.hidden = !task;
  context.textContent = task ? "Reassessing " + task.title + " · " + when(task.date, task.time) : "";
}

function showDetectedFindings(reviewed) {
  const box = byId("found-in-note");
  byId("date-summary").textContent = "Event · " + when(eventDate.value, eventTime.value);
  box.hidden = !reviewed || Boolean(pending);
  if (box.hidden) return;
  const signals = reviewed.facts.map(fact => ({
    label: fact.label, evidence: fact.evidence, start: fact.sourceStart,
  }));
  for (const evidence of reviewed.safety) signals.push({
    label: "Safety wording", evidence, start: noteInput.value.indexOf(evidence), safety: true,
  });
  const explanation = reviewed.conflict
    ? "Conflicting or uncertain wording. Clarify the finding in the note before using it."
    : reviewed.safety.length ? "Confirm the exact safety wording during review." : "";
  const summary = signals.length
    ? '<strong>From your note</strong><div class="source-tags">' + signals.map(signal =>
      '<button class="source-link' + (signal.safety ? ' is-safety' : '') + '" type="button" data-action="show-source" data-start="' +
      signal.start + '" data-source="' + safe(signal.evidence) + '" title="' + safe(signal.evidence) + '">' +
      safe(signal.label) + '</button>').join("") + '</div>'
    : "Your wording is kept even when no demo rule matches.";
  box.innerHTML = summary + (explanation ? '<p class="review-hint">' + safe(explanation) + '</p>' : "");
}

function renderChecklist() {
  const reviewed = pending || (noteInput.value.trim() ? engine.interpret(noteInput.value, eventTime.value, eventDate.value, "auto") : null);
  showDetectedFindings(reviewed);
  const reviewedEvents = reviewed
    ? [...reviewed.facts, ...(reviewed.unmatchedDetails ?? reviewed.narrativeEvents ?? [])]
    : [];
  const firstEvent = reviewedEvents.sort((a, b) =>
    (a.date || "").localeCompare(b.date || "") || a.time.localeCompare(b.time))[0] ?? reviewed;
  const reference = engine.baselineReference(state.entries, firstEvent?.date || eventDate.value, firstEvent?.time || eventTime.value);
  byId("source-preview").hidden = true;
  const intakeMode = isIntake();
  byId("checklist-title").textContent = intakeMode ? "Intake checklist" : "Baseline Assistant";
  byId("baseline-help").textContent = intakeMode ? "Intake findings update as you write." : "Compare your draft with the saved baseline.";
  byId("note-length").textContent = noteInput.value.length.toLocaleString() + " / " + (intakeMode ? "8,000" : "4,000");
  byId("capture-count").hidden = intakeMode;
  intakePanel.hidden = !intakeMode;
  byId("baseline-panel").hidden = intakeMode;
  byId("note-checklist-heading").hidden = intakeMode;
  byId("checklist-body").hidden = intakeMode;
  if (intakeMode) {
    renderIntake(reviewed);
    return;
  }
  const referenceFacts = new Map((reference?.facts ?? []).map(fact => [fact.key, fact]));
  const checks = reviewed?.checks ?? [];
  const labels = engine.detectedFamilies(reviewed?.facts ?? []).map(id => id === "general" ? "Anxiety" : templateDetails(id).label);
  byId("auto-detected-note").textContent = labels.length ? "This note · " + labels.join(" · ") : "This note";
  const groups = new Map();
  for (const fact of reviewed?.facts ?? []) {
    if (!groups.has(fact.key)) groups.set(fact.key, []);
    groups.get(fact.key).push(fact);
  }
  const noteText = pending?.text ?? noteInput.value;
  function sourceLink(content, evidence, start, label) {
    if (pending || !Number.isInteger(start) || start < 0 || !noteText.startsWith(evidence, start)) return content;
    return '<button type="button" class="source-link" data-action="show-source" data-start="' +
      start + '" data-source="' + safe(evidence) + '" aria-label="' + safe(label) +
      '" title="Show original words">' + content + '</button>';
  }
  let hasPriorContext = false;
  const renderRow = (key, prior, facts, criterionId) => {
    const values = [...facts].sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.time || "").localeCompare(b.time || ""));
    const label = prior?.label || values[0]?.label;
    const latest = values.at(-1);
    const currentValues = key === "orientation" && latest
      ? values.filter(fact => fact.date === latest.date && fact.time === latest.time).map(fact => fact.value)
      : latest?.value;
    const comparison = intake.objective.has(key) && latest ? engine.compareBaseline(key, prior?.value, currentValues) : null;
    const descriptions = { changed: "Differs from baseline", same: "Matches baseline", new: "New finding", review: "Compare wording" };
    const decision = latest && (descriptions[comparison] || "From note");
    const valueSignature = JSON.stringify(values.map(fact => fact.value));
    const rowClass = 'baseline-finding' + (latest ? ' has-capture' : '') + (comparison === 'changed' ? ' changed-rating' : '');
    const rowData = ' data-check-id="' + safe(key) + '" data-capture="' + safe(latest ? valueSignature : '') + '"';
    const left = '<span class="baseline-label"><strong class="check-label">' + safe(label) + '</strong>' +
      (prior ? '<span class="comparison-prior"><span class="sr-only">Baseline: </span>' + safe(prior.value || '—') + '</span>' : '') + '</span>';
    const summary = values.map(fact => {
      let value = safe(fact.value);
      const evidence = fact.sourceEvidence || fact.evidence;
      if (!pending && evidence) {
        let start = fact.sourceStart;
        if (!Number.isInteger(start) || !noteText.startsWith(evidence, start)) {
          const occurrence = facts.slice(0, facts.indexOf(fact) + 1).filter(item => (item.sourceEvidence || item.evidence) === evidence).length;
          start = -1;
          for (let i = 0; i < occurrence; i++) {
            start = noteText.indexOf(evidence, start + 1);
            if (start < 0) break;
          }
        }
        value = sourceLink(value, evidence, start, label + ", " + fact.value + ", show original words");
      }
      return value + (values.length > 1 && fact.time ? ' <small>' + safe(engine.formatTime(fact.time)) + '</small>' : '');
    }).join(' <span class="finding-separator">then</span> ');
    if (!values.length && prior?.value) hasPriorContext = true;
    const historical = prior?.value
      ? '<span class="not-documented"><span class="sr-only">Prior, not reassessed: </span>' + safe(prior.value) + '</span>'
      : '<span class="no-finding" aria-label="No current finding documented">—</span>';
    const cells = left + '<span class="check-status"><span class="sr-only">This note: </span>' + (summary || historical) +
      (decision ? '<small class="comparison-decision">' + (values.length > 1 ? 'Latest · ' : '') + safe(decision) + '</small>' : '') + '</span>';
    const attributes = ' class="' + rowClass + '"' + rowData;
    const capture = criterionId && !pending ? '<button type="button" class="button text-button small" data-action="record-criterion" data-id="' +
      safe(criterionId) + '">' + (values.length ? 'Add another observation' : 'Record current finding') + '</button>' : '';
    const detail = (pending ? values.filter(fact => fact.id).map(reviewRow).join("") : "") + capture;
    if (!detail) return '<div' + attributes + '><div class="baseline-cells">' + cells + '</div></div>';
    return '<details name="checklist" class="check-row ' + rowClass + '"' + rowData + (activeCheckId === key ? ' open' : '') + '><summary class="baseline-cells">' +
      cells + '</summary><div class="check-detail">' + detail + '</div></details>';
  };
  const heading = '<div class="baseline-columns" aria-hidden="true"><span>Saved baseline</span><span>This note</span></div>';
  const objectiveFields = engine.startingFields.filter(field => intake.objective.has(field.key) || referenceFacts.has(field.key));
  const objectiveKeys = new Set(objectiveFields.map(field => field.key));
  const objectiveRows = objectiveFields.slice().sort((a, b) => Number(b.key === "anxiety") - Number(a.key === "anxiety")).map(({ key, label }) =>
    renderRow(key, referenceFacts.get(key) || { label }, groups.get(key) || [])).join("");
  const captured = [...intake.objective].filter(key => groups.has(key)).length;
  byId("capture-count").textContent = captured + " of " + intake.objective.size + " in note";
  const personalRows = intake.currentCriteria(state).map(item => renderRow("personal-" + item.id, item,
    intake.namedFindings(noteText, [item.label, ...(item.aliases || [])]), item.id)).join("");
  const otherRows = [...groups].filter(([key]) => !objectiveKeys.has(key)).map(([key, facts]) => renderRow(key, null, facts)).join("");
  byId("baseline-panel").innerHTML = '<section class="baseline-group"><div class="baseline-section-heading"><h3>Standard baseline</h3>' +
    (hasPriorContext ? '<span class="prior-key">Prior · not reassessed</span>' : '') +
    '</div>' + heading + objectiveRows + '</section><section class="baseline-group"><div class="baseline-section-heading"><h3>Personalized baseline</h3>' +
    (pending ? '' : '<button type="button" class="button secondary small" data-action="manage-personal" aria-label="Customize personalized baseline">Customize</button>') +
    '</div>' + (personalRows ? heading + personalRows : '<p class="baseline-hint">No personalized criteria selected.</p>') + '</section>';
  const missing = checks.filter(check => check.status === "missing");
  const suggestions = missing.length ? '<details class="note-considerations"><summary>Details to consider (' + missing.length + ')</summary><ul>' + missing.map(check => '<li>' + safe(check.detail) + '</li>').join("") + '</ul></details>' : '';

  byId("checklist-context").textContent = firstEvent?.time ? when(firstEvent.date, firstEvent.time) : "";
  byId("note-checklist-heading").hidden = !otherRows;
  const candidates = reviewed?.reviewCandidates ?? [];
  const orientationReview = candidates.length
    ? '<details class="note-considerations" open><summary>Orientation needs review</summary><ul>' +
      candidates.map(candidate => {
        const quote = '<q>' + safe(candidate.evidence) + '</q>';
        const source = sourceLink(quote, candidate.evidence, candidate.start, 'Show original wording: ' + candidate.evidence);
        const record = !pending ? '<br><button type="button" class="button text-button small" data-action="document-orientation" data-start="' +
          candidate.start + '">Record assessed orientation to ' + safe(candidate.domain) + '</button>' : "";
        return '<li>' + source + '<br>' + safe(candidate.message) + record + '</li>';
      }).join("") +
      '</ul></details>'
    : "";
  byId("checklist-body").innerHTML = otherRows + orientationReview + suggestions;
  byId("checklist-body").hidden = !otherRows && !orientationReview && !suggestions;
  byId("checklist-status").textContent = reviewed ? groups.size + " finding categories documented in this note." : "";
}

function isIntake(source = state) {
  return editingEntryId ? source.intake?.entryId === editingEntryId
    : !followUpTo && intake.needed(source);
}

function renderIntake(reviewed) {
  if (!intakePanel.hasChildNodes()) {
    intakePanel.innerHTML = '<div class="intake-progress"><div class="intake-progress-heading"><strong id="intake-count"></strong>' +
      '<button type="button" class="button text-button small" id="next-intake" data-action="next-intake">Next incomplete ↓</button></div>' +
      '<progress id="intake-progress" max="' + intake.fields.length + '" value="0" aria-label="Intake completion"></progress>' +
      '<nav class="intake-nav" aria-label="Intake sections">' + intake.sections.map(([title], index) =>
        '<a href="#intake-section-' + index + '" data-intake-jump="' + index + '">' + safe(["History", "Objective", "Mental status", "Safety", "Snapshot"][index]) + '</a>').join("") +
      '<a href="#intake-section-criteria" data-intake-jump="criteria">Personalized</a></nav><p id="intake-error" class="form-help" role="status"></p></div>' +
      '<p class="intake-instruction">Write in your own words. Review the suggested items and add any missing findings or reasons they are unavailable.</p>' +
      intake.sections.map(([title, items], index) => '<section class="intake-group" id="intake-section-' + index + '"><h3>' + safe(title) + '<small data-section-count></small></h3>' +
        items.map(([key, label, hint]) => '<details class="intake-row" data-intake-row="' + key + '"><summary><span class="intake-mark" aria-hidden="true"></span>' +
          '<span>' + safe(label) + '</span><small class="intake-status"></small></summary><div class="intake-evidence">' +
          (hint ? '<p>' + safe(hint) + '</p>' : '') +
          '<label class="sr-only" for="intake-' + key + '">' + safe(label) + '</label><textarea id="intake-' + key + '" data-intake-value="' + key +
          '" rows="2" maxlength="600" placeholder="Enter finding or reason unavailable"></textarea>' +
          (intake.personalChoices.has(key) ? '<label class="track-criterion"><input type="checkbox" data-intake-track="' + key + '"> Track in personalized baseline</label>' : '') +
          '</div></details>').join("") + '</section>').join("") +
      '<section class="intake-group intake-custom" id="intake-section-criteria"><div class="baseline-section-heading"><h3>Personalized baseline</h3>' +
      '<button type="button" class="button secondary small" data-action="manage-personal" aria-label="Customize personalized baseline">Customize</button></div><p class="intake-baseline-help">Choose the findings you want to carry into later notes.</p><ul id="intake-custom-list"></ul></section>';
    for (const [key] of intake.fields) {
      const tracked = intakePanel.querySelector('[data-intake-track="' + key + '"]');
      if (tracked) tracked.checked = Boolean(intakeDraft.tracked[key]);
    }
  }
  intakeMatches = intake.suggestions(noteInput.value, reviewed?.facts ?? [], reviewed);
  for (const [key] of intake.fields) {
    const input = byId("intake-" + key);
    const row = input.closest("details");
    input.disabled = Boolean(pending);
    const track = row.querySelector("[data-intake-track]");
    if (track) {
      track.disabled = Boolean(pending);
      track.checked = trackedIntakeField(key);
    }
    const value = intakeValue(key);
    if (input.value !== value) input.value = value;
  }
  intakePanel.querySelector('[data-action="manage-personal"]').disabled = Boolean(pending);
  updateIntakeProgress();
}

function intakeValue(key) {
  return intakeDraft.values[key] ?? intakeMatches[key] ?? "";
}

function trackedIntakeField(key) {
  return intakeDraft.tracked[key] ?? Boolean(intake.suggestedTracking[key] && intakeValue(key).trim());
}

function intakeCriteria() {
  const values = Object.fromEntries(intake.fields.map(([key]) => [key, intakeValue(key)]));
  const tracked = Object.fromEntries(intake.fields.map(([key]) => [key, trackedIntakeField(key)]));
  return intake.draftCriteria(values, tracked, intakeDraft);
}

function updateIntakeProgress() {
  const criteria = intakeCriteria();
  byId("intake-custom-list").innerHTML = criteria.length ? criteria.map(item =>
    '<li><strong>' + safe(item.label) + '</strong><span>' + safe(item.value) + '</span></li>').join("") : '<li>No criteria selected yet.</li>';
  let complete = 0;
  for (const [key] of intake.fields) {
    const row = byId("intake-" + key).closest("details");
    const filled = Boolean(intakeValue(key).trim());
    complete += Number(filled);
    row.classList.toggle("is-complete", filled);
    row.querySelector(".intake-mark").textContent = filled ? "✓" : "";
    row.querySelector(".intake-status").textContent = filled ? (Object.hasOwn(intakeDraft.values, key) ? "Documented" : "From note") : "To review";
  }
  byId("intake-count").textContent = complete + " of " + intake.fields.length + " documented";
  byId("intake-progress").value = complete;
  byId("next-intake").disabled = complete === intake.fields.length || Boolean(pending);
  intake.sections.forEach(([, fields], index) => {
    const done = fields.filter(([key]) => intakeValue(key).trim()).length;
    byId("intake-section-" + index).querySelector("[data-section-count]").textContent = done + "/" + fields.length;
  });
}

function checkIntake() {
  if (!isIntake()) return true;
  renderIntake(pending ?? engine.interpret(noteInput.value, eventTime.value, eventDate.value, "auto"));
  const missing = intake.fields.find(([key]) => !intakeValue(key).trim());
  const message = missing ? "Complete each item before reviewing the intake." : "";
  byId("intake-error").textContent = message;
  if (!missing) return true;
  focusIntakeItem(missing[0]);
  return false;
}

function focusIntakeItem(key) {
  const input = byId("intake-" + key);
  input.closest("details").open = true;
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: "center" });
}

function documentOrientation(button) {
  if (pending) return;
  const { reviewCandidates } = engine.interpret(noteInput.value, eventTime.value, eventDate.value, "auto");
  const candidate = reviewCandidates.find(item => item.start === Number(button.dataset.start));
  if (!candidate) return;
  openDialog("Orientation to " + candidate.domain,
    '<p class="criterion-reference"><q>' + safe(candidate.evidence) + '</q></p>' +
    '<form id="orientation-finding-form" data-start="' + candidate.start + '"><fieldset><legend>What did you assess?</legend>' +
    '<label><input type="radio" name="finding" value="Oriented" required> Oriented to ' + safe(candidate.domain) + '</label><br>' +
    '<label><input type="radio" name="finding" value="Disoriented" required> Disoriented to ' + safe(candidate.domain) + '</label></fieldset>' +
    '<p id="orientation-finding-error" class="form-help" role="status"></p></form>',
    '<button type="submit" class="button primary" form="orientation-finding-form">Add to note</button>');
}

function saveOrientationFinding(form) {
  if (pending) return;
  const finding = form.elements.finding.value;
  if (!["Oriented", "Disoriented"].includes(finding)) return;
  const { reviewCandidates } = engine.interpret(noteInput.value, eventTime.value, eventDate.value, "auto");
  const candidate = reviewCandidates.find(item => item.start === Number(form.dataset.start));
  if (!candidate) {
    byId("orientation-finding-error").textContent = "The draft changed. Reopen this item to confirm its wording.";
    return;
  }
  const line = "\n" + candidate.date + " " + candidate.time + ": Current assessment: Orientation: " +
    finding + " to " + candidate.domain + ".";
  const length = noteInput.value.length;
  if (length + line.length > noteInput.maxLength) {
    byId("orientation-finding-error").textContent = "Make room in the note before adding another finding.";
    return;
  }
  noteInput.setRangeText(line, length, length, "end");
  dialog.close();
  noteInput.focus();
  noteInput.dispatchEvent(new Event("input", { bubbles: true }));
}

function recordCriterion(button) {
  const criterion = intake.currentCriteria(state).find(item => item.id === button.dataset.id);
  if (!criterion || pending) return;
  openDialog("Record " + criterion.label, '<p class="criterion-reference"><strong>Baseline</strong><span>' +
    safe(criterion.value) + '</span></p><form id="criterion-finding-form" data-id="' + safe(criterion.id) +
    '"><label class="field-label">Current finding<textarea name="finding" rows="3" maxlength="600" required></textarea></label>' +
    '<p id="criterion-finding-error" class="form-help" role="status"></p></form>',
    '<button type="submit" class="button primary" form="criterion-finding-form">Add to note</button>');
  dialog.querySelector('[name="finding"]').focus();
}

function saveCriterionFinding(form) {
  const criterion = intake.currentCriteria(state).find(item => item.id === form.dataset.id);
  if (!criterion || pending) return;
  const finding = form.elements.finding.value.trim().replace(/\s+/g, " ");
  if (!finding) {
    byId("criterion-finding-error").textContent = "Enter the finding you assessed.";
    return;
  }
  const value = noteInput.value;
  const line = (value && !value.endsWith("\n") ? "\n" : "") + criterion.label + ": " + finding;
  if (value.length + line.length > noteInput.maxLength) {
    byId("criterion-finding-error").textContent = "Make room in the note before adding another finding.";
    return;
  }
  noteInput.setRangeText(line, value.length, value.length, "end");
  dialog.close();
  noteInput.focus();
  noteInput.scrollTop = noteInput.scrollHeight;
  noteInput.dispatchEvent(new Event("input", { bubbles: true }));
}

function editableCriteria() {
  if (pending) return null;
  const intakeMode = isIntake();
  state = freshState();
  if (intakeMode !== isIntake()) {
    if (dialog.open) dialog.close();
    loadComposer();
    toast("The chart changed. The current baseline is open.");
    return null;
  }
  if (!intakeMode) return intake.currentCriteria(state);
  if (!editingEntryId && state.intakeDraft) intakeDraft = intake.restoreDraft(state.intakeDraft);
  renderChecklist();
  return intakeCriteria();
}

function showCriteria(items, focusId) {
  const rows = items.map((item, index) => {
    const id = safe(item.id);
    const label = safe(item.label);
    const aliases = (item.aliases || []).map(name => '<span>' + safe(name) + '</span>').join("");
    const move = (direction, symbol, disabled) => '<button type="button" class="criterion-move" data-action="move-personal" data-id="' +
      id + '" data-direction="' + direction + '" aria-label="Move ' + label + ' ' + direction + '" title="Move ' + direction + '"' +
      (disabled ? ' disabled' : '') + '>' + symbol + '</button>';
    return '<li class="criterion-card"><div class="criterion-heading"><h3>' + label + '</h3>' +
      '<button type="button" class="button secondary small" data-action="edit-personal" data-id="' + id + '" aria-label="Edit ' + label + '">Edit</button></div>' +
      '<p class="criterion-usual">' + safe(item.value) + '</p>' +
      (aliases ? '<div class="criterion-aliases"><small>Shorthand</small>' + aliases + '</div>' : '') +
      (items.length > 1 ? '<div class="criterion-order"><small>' + (index + 1) + ' of ' + items.length + '</small>' +
        move("up", "↑", index === 0) + move("down", "↓", index === items.length - 1) + '</div>' : '') + '</li>';
  }).join("");
  openDialog("Customize personalized baseline",
    rows ? '<ol class="criterion-list">' + rows + '</ol>' : '<p class="criteria-empty">Add the first finding you want to track for ' + safe(patient.name) + '.</p>',
    '<button type="button" class="button primary" data-action="personalized">Add criterion</button>');
  if (focusId) Array.from(dialog.querySelectorAll('[data-action="edit-personal"]')).find(button => button.dataset.id === focusId)?.focus();
}

function managePersonalized() {
  const items = editableCriteria();
  if (items) showCriteria(items);
}

function persistCriteria(before, next, focusId) {
  if (isIntake()) {
    intakeDraft = intake.updateDraftCriteria(intakeDraft, before, next);
    if (editingEntryId) saveDraft();
    else persist({ intakeDraft });
  } else {
    const patch = { personalized: next };
    // Older intakes inferred their list until a nurse explicitly customized it.
    if (state.intake && !state.intake.tracked) patch.intake = { ...state.intake, tracked: true };
    persist(patch);
  }
  renderChecklist();
  showCriteria(next, focusId);
  announceSaved(isIntake() ? "Intake draft updated" : "Personalized baseline updated");
}

function movePersonalized(button) {
  const items = editableCriteria();
  if (!items) return;
  const from = items.findIndex(item => item.id === button.dataset.id);
  const to = from + (button.dataset.direction === "up" ? -1 : 1);
  if (from < 0 || to < 0 || to >= items.length) return showCriteria(items);
  const next = items.slice();
  [next[from], next[to]] = [next[to], next[from]];
  persistCriteria(items, next, items[from].id);
}

function removePersonalized(button) {
  const items = editableCriteria();
  if (!items) return;
  const item = items.find(entry => entry.id === button.dataset.id);
  if (!item) return showCriteria(items);
  if (button.dataset.action === "confirm-remove-personal") {
    persistCriteria(items, items.filter(entry => entry.id !== item.id));
    return;
  }
  openDialog("Remove criterion?", '<p class="criterion-removal">Remove <strong>' + safe(item.label) + '</strong> from ' + safe(patient.name) + '’s personalized baseline?</p>',
    '<button type="button" class="button secondary" data-action="edit-personal" data-id="' + safe(item.id) + '">Keep criterion</button>' +
    '<button type="button" class="button primary" data-action="confirm-remove-personal" data-id="' + safe(item.id) + '">Remove criterion</button>');
}

function openPersonalized(button) {
  const items = editableCriteria();
  if (!items) return;
  const editId = button?.dataset.id;
  const item = items.find(entry => entry.id === editId);
  if (editId && !item) return showCriteria(items);
  openDialog(item ? "Edit criterion" : "Add criterion", '<form id="personalized-form">' +
    (item ? '<input type="hidden" name="criterionId" value="' + safe(item.id) + '">' : "") +
    '<label class="field-label">Criterion name<input name="label" maxlength="80" value="' + safe(item?.label) + '" placeholder="e.g., Processing speed" required></label>' +
    '<label class="field-label">Usual finding<textarea name="value" rows="3" maxlength="600" placeholder="What is usual for this patient?" required>' + safe(item?.value) + '</textarea></label>' +
    '<label class="field-label">Note shorthand (optional)<textarea name="aliases" rows="2" maxlength="500" aria-describedby="shorthand-help" placeholder="e.g., Processing pace">' +
      safe((item?.aliases || []).join("\n")) + '</textarea></label>' +
    '<p id="shorthand-help" class="criterion-help">Enter one alternative label per line. In a note, type the label followed by a colon and your observation.</p>' +
    '<p id="personalized-error" class="form-help" role="status"></p></form>',
    (item ? '<button type="button" class="button text-button remove-criterion" data-action="remove-personal" data-id="' + safe(item.id) + '">Remove criterion</button>' : '') +
    '<button type="button" class="button secondary" data-action="manage-personal">Cancel</button>' +
    '<button class="button primary" type="submit" form="personalized-form">' + (item ? "Save changes" : "Add criterion") + '</button>');
  dialog.querySelector('[name="label"]').focus();
}

function savePersonalized(form) {
  const items = editableCriteria();
  if (!items) return;
  const data = new FormData(form);
  const label = data.get("label").trim();
  const value = data.get("value").trim();
  const aliases = data.get("aliases").split(/\r?\n/).map(name => name.trim()).filter(Boolean);
  const id = data.get("criterionId");
  if (id && !items.some(item => item.id === id)) {
    byId("personalized-error").textContent = "This criterion has been removed. Choose Cancel to see the current list.";
    return;
  }
  if (!label || !value || [label, ...aliases].some(name => name.includes(":"))) {
    byId("personalized-error").textContent = "Enter a criterion name and a usual finding. Leave colons out of names and shorthand.";
    return;
  }
  const names = new Set([label.toLowerCase()]);
  const uniqueAliases = aliases.filter(name => {
    const key = name.toLowerCase();
    if (names.has(key)) return false;
    names.add(key);
    return true;
  });
  const conflict = items.find(item => item.id !== id && [item.label, ...(item.aliases || [])].some(name => names.has(name.toLowerCase())));
  if (conflict) {
    byId("personalized-error").textContent = "A name or shorthand is already used by “" + conflict.label + "”.";
    return;
  }
  const updated = { id: id || crypto.randomUUID(), label, value, aliases: uniqueAliases };
  const next = id ? items.map(item => item.id === id ? { ...item, ...updated } : item) : [...items, updated];
  persistCriteria(items, next, updated.id);
}

function renderWorkspace() {
  renderContext();
  renderChecklist();
}

function openDialog(title, body, action = "") {
  byId("dialog-content").innerHTML = '<div class="dialog-header"><div><p class="dialog-patient">' +
    safe(patient.name + " · " + patientId) + '</p><h2 id="dialog-title" tabindex="-1">' + safe(title) +
    '</h2></div><button type="button" class="button text-button" data-action="close-dialog">Close</button></div>' +
    '<div class="dialog-body">' + body + '</div>' + (action ? '<div class="dialog-actions">' + action + '</div>' : '');
  if (!dialog.open) dialog.showModal();
  else byId("dialog-title").focus({ preventScroll: true });
  dialog.scrollTop = 0;
}

function openTimeline(sourceId = null) {
  state = freshState();
  const groups = engine.timeline(state.entries).reverse();
  const openTasks = new Map(engine.openFollowUps(state.entries).map(task => [task.entryId, task]));
  const linked = new Map();
  for (const entry of state.entries) {
    if (entry.followUpTo) linked.set(entry.followUpTo, entry);
  }
  const entries = new Map(state.entries.map(entry => [entry.id, entry]));
  const history = groups.map(group => {
    const entry = entries.get(group.entryId);
    const chartedAt = entered(group.enteredAt ?? entry?.enteredAt);
    const correctedAt = entered(entry?.correctedAt);
    const task = openTasks.get(group.entryId);
    const response = linked.get(group.entryId);
    const groupText = group.facts.map(fact => '<li>' + safe(fact.text) +
      (fact.source ? ' <span class="subtext">· ' + safe(fact.source) + '</span>' : '') + '</li>').join("");
    const narrativeLines = (group.narrative ?? []).map(line => '<li>' + safe(typeof line === "string" ? line : line.text) + '</li>').join("");
    const original = entry?.kind === "update" && entry.text
      ? '<details class="original-note"><summary>Original note</summary><p>' + safe(entry.text) + '</p></details>' : "";
    const followUp = task
      ? '<p><a href="' + safe(store.documentLink(patientId, { followUp: task.entryId })) + '">Record reassessment</a></p>'
      : (response ? '<p class="subtext">Reassessed ' + safe(when(response.date, response.time)) + '</p>' : "");
    const correction = entry?.kind === "update"
      ? '<a href="' + safe(store.documentLink(patientId, { correct: entry.id })) + '">Correct entry</a>' : "";
    return '<details class="timeline-entry"' + (sourceId === group.entryId ? " open" : "") +
      '><summary><time class="timeline-time">' + safe(when(group.date, group.time)) +
      '</time><span class="entry-title">' + safe(group.title) + '</span></summary><div class="timeline-details">' +
      (chartedAt ? '<p class="subtext">Entered ' + safe(chartedAt) + '</p>' : '') +
      (correctedAt ? '<p class="subtext">Corrected ' + safe(correctedAt) + '</p>' : '') +
      (group.followUpTo ? '<p class="subtext">Linked reassessment</p>' : '') +
      (groupText || narrativeLines ? '<ul>' + groupText + narrativeLines + '</ul>' : '') +
      followUp + original + correction + '</div></details>';
  }).join("");

  const note = engine.shiftNote(state.entries.filter(entry => entry.kind !== "starting"));
  const transfer = note ? '<section class="transfer-note"><label class="field-label" for="transfer-note-text">Saved note to copy</label>' +
    '<textarea id="transfer-note-text" readonly rows="5">' + safe(note) + '</textarea>' +
    '<button type="button" class="button text-button" data-action="copy-note">Copy note</button>' +
    '<p id="copy-note-status" class="form-help" role="status">Paste into your facility record and review before signing.</p></section>' : '';
  openDialog("Patient timeline",
    '<div class="timeline-actions"><button type="button" class="button text-button" data-action="baseline">Objective baseline</button>' +
    '</div>' + transfer + (history || emptyState("No patient entries recorded.")));
  if (sourceId) dialog.querySelector(".timeline-entry[open]")?.scrollIntoView({ block: "nearest" });
}

function updateTemplatePrompt() {
  noteInput.placeholder = isIntake() ? "Write a fictional intake or choose the admission sample…"
    : followUpTo ? "Record the reassessment and the patient’s response…"
    : "Type or paste a fictional note, such as “Patient reports anxiety 7/10. Pacing in the hall.”";
}

function renderNoteEvidence() {
  const preview = byId("review-note-text");
  if (!preview || !pending) return;
  const criterion = intake.currentCriteria(state).find(item => "personal-" + item.id === activeCheckId);
  const matched = criterion ? intake.namedFindings(pending.text, [criterion.label, ...(criterion.aliases || [])])[0] : pending.facts.find(fact => fact.key === activeCheckId);
  const evidence = matched?.sourceEvidence ?? matched?.evidence ?? pending.checks.find(check => check.id === activeCheckId)?.evidence;
  const located = evidence && Number.isInteger(matched?.sourceStart) && pending.text.startsWith(evidence, matched.sourceStart);
  const index = located ? matched.sourceStart : evidence ? pending.text.indexOf(evidence) : -1;
  if (index < 0) {
    preview.textContent = pending.text;
    return;
  }
  const marker = document.createElement("mark");
  marker.textContent = evidence;
  preview.replaceChildren(pending.text.slice(0, index), marker, pending.text.slice(index + evidence.length));
}

function syncSaveButton() {
  const button = byId("save-review");
  if (!button || !pending) return;
  const safety = byId("confirm-safety");
  const original = state.entries.find(entry => entry.id === pending.followUpTo);
  const missingRating = engine.requiresAnxiety(original) && !engine.hasAnxiety(pending.facts);
  button.disabled = !pending.text.trim() || Boolean(safety && !safety.checked) || Boolean(missingRating);
  if (missingRating) {
    byId("review-error").textContent = "This reassessment needs a clear current anxiety rating. Edit the note to include the reported score or leave the task open.";
  }
}

function reviewRow(fact) {
  return '<div class="review-row"><div class="review-copy"><time>' + safe(when(fact.date, fact.time)) +
    '</time><p>“' + safe(fact.sourceEvidence || fact.evidence || fact.text) + '”</p></div>' +
    '<button type="button" class="button text-button small" data-action="edit-fact" data-id="' +
    safe(fact.id) + '" aria-label="' + safe("Edit source for " + fact.label) + '">Edit source</button></div>';
}

function reviewedEntry() {
  return engine.makeUpdateEntry({ ...pending, narrative: [pending.approvedNote], verbatim: true });
}

function renderFinalPreview() {
  const preview = byId("final-note-preview");
  if (preview && pending) preview.textContent = engine.shiftNote([reviewedEntry()]);
}

function renderReview() {
  updateComposerMode();
  const stateLabel = byId("composer-state");
  stateLabel.textContent = editingEntryId ? "Correction" : "Review";
  stateLabel.hidden = false;
  noteTemplate.disabled = true;
  form.hidden = true;
  reviewPanel.hidden = false;

  if (isIntake()) renderIntake(pending);
  const intakeReview = isIntake() ? '<details class="review-details"><summary>Intake checklist and personalized criteria</summary><dl class="intake-readback">' +
    intake.fields.map(([key, label]) => '<div><dt>' + safe(label) + '</dt><dd>' + safe(intakeValue(key)) + '</dd></div>').join("") +
    intakeCriteria().map(item =>
      '<div><dt>Personalized · ' + safe(item.label) + '</dt><dd>' + safe(item.value) + '</dd></div>').join("") + '</dl></details>' : "";
  const safety = new Set(pending.safety);
  if (isIntake()) {
    for (const key of ["si", "selfHarm", "harm", "safety"]) {
      const value = intakeValue(key).trim();
      if (value && ![...safety].some(sentence => sentence.includes(value))) safety.add(value);
    }
  }
  const safetyReview = safety.size ? '<section class="safety-review"><h3>Check safety wording</h3><ul>' +
    Array.from(safety, value => '<li>' + safe(value) + '</li>').join("") +
    '</ul><label><input type="checkbox" id="confirm-safety"> I reviewed the safety wording and its context.</label></section>' : "";
  const conflict = pending.conflict ? '<p class="review-hint">Unclear findings stay in the narrative for review. No rating was inferred.</p>' : "";

  const followUp = (pending.followUpTo ? '<p class="follow-up-context">Linked to the original event.</p>' : '') +
    '<details class="review-followup"' + (pending.planFollowUp || pending.followUpTo ? ' open' : '') + '><summary>Next reassessment (optional)</summary><div class="follow-up-review"><label><input type="checkbox" id="plan-follow-up"' +
      (pending.planFollowUp ? ' checked' : '') + '> Plan reassessment</label>' +
      '<label class="field-label" for="follow-up-due" id="due-field"' + (!pending.planFollowUp ? ' hidden' : '') +
      '>Follow-up time (optional)<input type="datetime-local" id="follow-up-due" value="' + safe(pending.dueAt) + '"></label></div></details>';

  const matchedIds = new Set(pending.checks.flatMap(check => check.factIds ?? []));
  const otherFacts = isIntake() ? [] : pending.facts.filter(fact => !matchedIds.has(fact.id));
  const otherOpen = byId("other-findings")?.open;
  const other = otherFacts.length ? '<details class="other-findings" id="other-findings"' + (otherOpen ? ' open' : '') +
    '><summary>Other findings (' + otherFacts.length + ')</summary>' + otherFacts.map(reviewRow).join("") + '</details>' : '';

  reviewPanel.innerHTML = '<div class="review-body">' +
    '<section class="final-note"><h3>Final note</h3><p class="final-note-preview" id="final-note-preview"></p></section>' + intakeReview +
    safetyReview + conflict + '<details class="review-details"><summary>Original note and source details</summary><p class="review-note-text" id="review-note-text"></p>' + other + '</details>' + followUp +
    '<p id="review-error" class="form-help" role="status"></p></div><div class="sheet-footer review-actions">' +
    '<button type="button" class="button text-button" data-action="edit-note">Edit note</button>' +
    '<button type="button" class="button primary" id="save-review" data-action="save-update">' + (editingEntryId ? 'Save correction' : isIntake() ? 'Save intake' : 'Save note') + '</button></div>';
  syncSaveButton();
  renderChecklist();
  renderNoteEvidence();
  renderFinalPreview();
}

function startReview() {
  const text = noteInput.value;
  if (!text.trim()) {
    noteInput.setCustomValidity("Enter an update to review.");
    noteInput.reportValidity();
    return;
  }
  if (!checkIntake()) return;
  const previous = editingEntryId ? state.entries.find(entry => entry.id === editingEntryId) : null;
  const template = "auto";
  noteTemplate.value = "auto";
  const approvedNote = isIntake() ? intake.reviewedText(text, intakeDraft.values) : text;
  const interpreted = engine.interpret(approvedNote, eventTime.value, eventDate.value, template);
  const planFollowUp = planned?.enabled ?? Boolean(previous?.followUp);
  pending = {
    ...interpreted,
    text, approvedNote,
    time: eventTime.value,
    date: eventDate.value,
    template,
    planFollowUp,
    dueAt: planned?.dueAt ?? previous?.followUp?.dueAt ?? "",
    followUpTo: followUpTo || previous?.followUpTo || null,
  };
  activeCheckId = null;
  saveDraft();
  renderReview();
  byId("compose-title").focus();
}

function updateComposerMode() {
  noteInput.maxLength = isIntake() ? 8000 : 4000;
  byId("compose-title").textContent = editingEntryId ? "Correct note" : isIntake() ? "Admission intake" : followUpTo ? "Manual reassessment" : "Manual clinical note";
  byId("compose-help").textContent = editingEntryId ? "Edit the saved note, then review the correction."
    : isIntake() ? "Recording off. Review the checklist to establish the baseline."
    : "Recording off. Document changes, the care you provided and the patient’s response.";
  byId("review-note-button").textContent = editingEntryId ? "Review correction" : isIntake() ? "Review intake" : "Review note";
  const correction = state.entries.find(entry => entry.id === editingEntryId);
  byId("correction-context").hidden = !correction;
  byId("correction-context").textContent = correction ? "Correcting the note recorded " + when(correction.date, correction.time) + "." : "";
}

function showComposer({ focus = true } = {}) {
  if (pending) planned = {enabled: pending.planFollowUp, dueAt: pending.dueAt};
  pending = null;
  activeCheckId = null;
  byId("composer-state").textContent = editingEntryId ? "Correction" : (followUpTo ? "Reassessment" : "");
  byId("composer-state").hidden = !(editingEntryId || followUpTo);
  updateComposerMode();
  noteTemplate.disabled = false;
  reviewPanel.hidden = true;
  form.hidden = false;
  updateTemplatePrompt();
  renderWorkspace();
  if (focus) noteInput.focus();
}

function saveUpdate() {
  if (!pending || byId("save-review").disabled) return;
  const latest = freshState();
  const intakeMode = isIntake();
  if (intakeMode && !isIntake(latest)) {
    byId("review-error").textContent = "An intake is already on file. Open the worklist to view the current chart.";
    return;
  }
  if (intakeMode && !checkIntake()) return;
  const previous = latest.entries.find(entry => entry.id === editingEntryId);
  const dueAt = pending.planFollowUp ? pending.dueAt : "";
  if (editingEntryId && !previous) {
    byId("review-error").textContent = "This entry has changed. Return to the worklist and reopen the note.";
    return;
  }
  const now = new Date().toISOString();
  const entry = {
    ...engine.makeUpdateEntry({
      ...pending,
      text: pending.approvedNote, narrative: [pending.approvedNote], verbatim: true, source: "Manual note",
      enteredAt: previous?.enteredAt ?? now,
      followUp: pending.planFollowUp ? {
        dueAt, owner: previous?.followUp?.owner ?? "Assigned nurse", key: engine.hasAnxiety(pending.facts) ? "anxiety" : "general",
      } : null,
    }),
    patientId,
  };
  entry.manual = true;
  entry.sourceText = pending.text;
  entry.approvedNote = pending.approvedNote;
  entry.safety = [...pending.safety];
  entry.personalizedFindings = intakeMode ? [] : intake.currentCriteria(latest).flatMap(item =>
    intake.namedFindings(pending.text, [item.label, ...(item.aliases || [])])
      .map(({ value, evidence }) => ({ key: item.id, label: item.label, value, evidence })));
  entry.request = intakeMode ? "" : pending.text.match(/(?:^|(?<=[.!?\n])\s*)[^.!?\n]*?\b(?:requests?|requested|asks? for|asked for|would like)\b[^.!?\n]*[.!?]?/i)?.[0].trim() || "";
  const events = engine.timeline([entry]);
  const anchor = events.find(event => event.facts.some(fact => fact.kind === "intervention")) ?? events[0];
  if (dueAt && anchor?.occurredAt >= dueAt) {
    byId("review-error").textContent = "Choose a follow-up time after this assessment.";
    return;
  }
  if (pending.followUpTo) {
    const original = latest.entries.find(item => item.id === pending.followUpTo);
    if ((!previous && !engine.openFollowUps(latest.entries).some(task => task.entryId === pending.followUpTo))
      || (engine.requiresAnxiety(original) && !engine.hasAnxiety(entry.facts))) {
      byId("review-error").textContent = "Check the reassessment and current task before saving.";
      return;
    }
    const originalEvents = original ? engine.timeline([original]) : [];
    const origin = originalEvents.find(event => event.facts.some(fact => fact.kind === "intervention")) ?? originalEvents[0];
    if (!origin || !events.some(event => event.occurredAt >= origin.occurredAt)) {
      byId("review-error").textContent = "Choose a reassessment time at or after the original event.";
      return;
    }
  }
  entry.checks = engine.checksFor(entry.facts, pending.template);
  if (previous) {
    entry.id = previous.id;
    entry.correctedAt = now;
    entry.originalSource = previous.originalSource || previous.sourceText || previous.text;
  }
  const entries = previous ? latest.entries.map(item => item.id === previous.id ? entry : item) : [...latest.entries, entry];
  const patch = { ...draftPatch(latest, null), entries };
  if (intakeMode) {
    const values = Object.fromEntries(intake.fields.map(([key]) => [key, intakeValue(key).trim()]));
    const personalized = intakeCriteria();
    entry.manualIntakeDraft = structuredClone(intakeDraft);
    const safety = [values.si, values.selfHarm, values.harm, values.safety];
    const otherSafety = entry.safety.filter(line => !safety.some(value => line.endsWith(": " + value)));
    entry.safety = [...new Set([...safety, ...otherSafety])];
    Object.assign(patch, intake.savedPatch(latest, entries, entry, values, personalized, events[0] || entry, now));
  }
  if (!store.write(patientId, patch)) {
    byId("review-error").textContent = "The note could not be saved in this browser. Your draft is still open.";
    return;
  }
  if (!previous && entry.date === store.today()) {
    const after = new Date(entry.date + "T" + entry.time);
    after.setMinutes(after.getMinutes() + 3);
    store.advanceTo(after.toTimeString().slice(0, 5));
  }
  byId("save-review").disabled = true;
  location.assign("./?" + new URLSearchParams({ patient: patientId, entry: entry.id, saved: "1" }));
}

function loadComposer() {
  state = freshState();
  const draft = currentDraft(state);
  intakeDraft = intake.restoreDraft(editingEntryId ? draft?.intakeDraft || editingEntry.manualIntakeDraft : state.intakeDraft);
  intakeMatches = {};
  intakePanel.replaceChildren();
  const previous = editingEntryId ? state.entries.find(entry => entry.id === editingEntryId) : null;
  const task = followUpTo ? engine.openFollowUps(state.entries).find(item => item.entryId === followUpTo) : null;
  const now = clockNow();
  const today = store.today();
  const taskTime = task?.dueAt || task?.occurredAt;
  const useTaskTime = taskTime && taskTime > today + "T" + now;
  planned = draft?.planned;

  const savedText = previous?.sourceText ?? previous?.approvedNote ?? previous?.text;
  noteInput.value = draft?.text ?? savedText ?? "";
  eventDate.value = draft?.date ?? previous?.date ?? (useTaskTime ? taskTime.slice(0,10) : today);
  eventTime.value = draft?.time ?? previous?.time ?? (useTaskTime ? taskTime.slice(11,16) : now);
  noteTemplate.value = templateDetails(draft?.template ?? previous?.template ?? (followUpTo ? "reassessment" : "general")).id;
  byId("draft-status").textContent = draft ? "Draft restored" : "";
  noteInput.setCustomValidity("");

  if (draft?.review) {
    pending = draft.review;
    pending.approvedNote ??= pending.text;
    renderContext();
    renderReview();
  } else {
    showComposer({ focus: Boolean(params.get("resume") || followUpTo || editingEntryId) });
  }
}

function openBaseline() {
  const baseline = engine.baselineReference(state.entries, eventDate.value, eventTime.value);
  const fields = engine.startingFields.filter(field => intake.objective.has(field.key) || baseline?.facts.some(fact => fact.key === field.key)).map(field => {
    const value = baseline?.facts.find(fact => fact.key === field.key)?.value ?? "";
    return '<label class="field-label">' + safe(field.label) + '<input name="' + safe(field.key) +
      '" maxlength="120" value="' + safe(value) + '" placeholder="Only if assessed"></label>';
  }).join("");
  openDialog(baseline ? "Correct baseline reference" : "Baseline reference", '<p class="subtext">' +
    (baseline ? 'Correct a mistake in the starting reference. New findings belong in your clinical note; the prior reference remains in history.' : 'Record only findings you assessed. These optional categories are a reference, not a complete psychiatric assessment. Safety is assessed separately.') +
    '</p><form id="baseline-form"><input type="hidden" name="reference" value="' + safe(baseline?.id || '') + '"><div class="event-fields">' +
    '<label class="field-label">Event date<input type="date" name="date" value="' + safe(baseline?.date || eventDate.value || store.today()) + '" required></label>' +
    '<label class="field-label">Event time<input type="time" name="time" value="' + safe(baseline?.time || eventTime.value || clockNow()) +
    '" required></label></div><div class="baseline-grid">' + fields + '</div><p class="form-help" id="baseline-error" role="status"></p></form>',
    '<button class="button primary" type="submit" form="baseline-form">' + (baseline ? 'Save corrected reference' : 'Save baseline') + '</button>');
}

function saveBaseline(baselineForm) {
  const values = Object.fromEntries(new FormData(baselineForm));
  const latest = freshState();
  const entry = { ...engine.makeStartingEntry(values, values.time, values.date, new Date().toISOString()), patientId };
  if (values.reference) entry.correctsBaselineId = values.reference;
  if (!entry.facts.length) {
    byId("baseline-error").textContent = "Enter at least one finding you assessed.";
    return;
  }
  persist({ entries: [...latest.entries, entry] });
  dialog.close();
  renderWorkspace();
  announceSaved("Baseline recorded · Demo only");
}

async function copyNote() {
  const text = byId("transfer-note-text");
  const status = byId("copy-note-status");
  if (!text || !status) return;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(text.value);
    status.textContent = "Note copied. Paste into your facility record and review before signing.";
  } catch {
    text.focus();
    text.select();
    status.textContent = "Clipboard unavailable. The note is selected; use your device’s Copy command.";
  }
}

const actions = {
  "copy-note": copyNote,
  timeline: () => openTimeline(),
  baseline: openBaseline,
  personalized: openPersonalized,
  "manage-personal": managePersonalized,
  "move-personal": movePersonalized,
  "remove-personal": removePersonalized,
  "confirm-remove-personal": removePersonalized,
  "edit-personal": openPersonalized,
  "show-source": button => {
    const words = button.dataset.source;
    const index = Number(button.dataset.start);
    if (!noteInput.value.startsWith(words, index)) return;
    byId("source-preview").hidden = true;
    noteInput.focus();
    noteInput.setSelectionRange(index, index + words.length);
  },
  "record-criterion": recordCriterion,
  "document-orientation": documentOrientation,
  "next-intake": () => {
    const missing = intake.fields.find(([key]) => !intakeValue(key).trim());
    if (missing) focusIntakeItem(missing[0]);
  },
  "close-dialog": () => dialog.close(),
  "edit-fact": button => {
    // Correct the actual source, so the preview, chart and handoff agree.
    const fact = pending.facts.find(item => item.id === button.dataset.id);
    showComposer();
    saveDraft();
    if (fact) noteInput.setSelectionRange(fact.sourceStart, fact.sourceEnd);
  },
  "edit-note": () => {
    showComposer();
    saveDraft();
  },
  "save-update": saveUpdate,
};

noteTemplate.value = "auto";
loadComposer();
if (params.get("history") || params.get("entry")) openTimeline(params.get("entry"));

// Preview the matched words without moving the nurse's insertion point.
const sourcePreview = byId("source-preview");
function previewSource(button, flash = false) {
  window.clearTimeout(sourceFlashTimer);
  sourcePreview.classList.remove("source-flash");
  sourcePreview.hidden = true;
  if (!button || pending) return;
  const words = button.dataset.source;
  const start = Number(button.dataset.start);
  if (!noteInput.value.startsWith(words, start)) return;
  const marker = document.createElement("mark");
  marker.textContent = words;
  sourcePreview.replaceChildren(noteInput.value.slice(0, start), marker, noteInput.value.slice(start + words.length));
  sourcePreview.style.width = noteInput.clientWidth + "px";
  sourcePreview.style.height = noteInput.clientHeight + "px";
  sourcePreview.hidden = false;
  sourcePreview.scrollTop = noteInput.scrollTop;
  const bounds = sourcePreview.getBoundingClientRect();
  const match = marker.getBoundingClientRect();
  if (flash) {
    sourcePreview.classList.add("source-flash");
    sourceFlashTimer = window.setTimeout(() => { sourcePreview.hidden = true; }, 900);
  } else if (match.top < bounds.top || match.bottom > bounds.bottom) {
    sourcePreview.scrollTop += match.top - bounds.top - 18;
  }
}
function captureSignatures() {
  const fields = new Map();
  const selector = isIntake() ? "[data-intake-row]" : "[data-check-id]";
  for (const row of byId("checklist-card").querySelectorAll(selector)) {
    if (row.dataset.intakeRow) {
      const key = row.dataset.intakeRow;
      const captured = !Object.hasOwn(intakeDraft.values, key) && intakeMatches[key];
      fields.set(row, { key, value: captured || "" });
    } else {
      fields.set(row, { key: row.dataset.checkId, value: row.dataset.capture });
    }
  }
  return fields;
}

function updateLiveChecklist() {
  const previous = new Map();
  for (const { key, value } of captureSignatures().values()) previous.set(key, value);
  renderChecklist();
  if (pending) return;

  let firstSource;
  for (const [row, { key, value }] of captureSignatures()) {
    if (!value || previous.get(key) === value) continue;
    row.classList.remove("carry-over");
    // An intake row is reused on subsequent updates. Restart its highlight.
    void row.offsetWidth;
    row.classList.add("carry-over");
    firstSource ||= Array.from(row.querySelectorAll(".source-link")).at(-1);
  }
  if (firstSource && document.activeElement === noteInput) previewSource(firstSource, true);
}
for (const eventName of ["pointerover", "focusin"]) {
  byId("checklist-card").addEventListener(eventName, event => {
    const button = event.target.closest(".source-link");
    if (button) previewSource(button);
  });
}
for (const eventName of ["pointerout", "focusout"]) {
  byId("checklist-card").addEventListener(eventName, event => {
    const button = event.target.closest(".source-link");
    if (button && !button.contains(event.relatedTarget) && !(eventName === "pointerout" && button === document.activeElement)) {
      sourcePreview.hidden = true;
    }
  });
}
noteInput.addEventListener("input", () => {
  sourcePreview.hidden = true;
  noteInput.setCustomValidity("");
  saveDraft();
  window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(updateLiveChecklist, 250);
});
for (const input of [eventDate, eventTime]) input.addEventListener("input", () => { saveDraft(); renderChecklist(); });
noteTemplate.addEventListener("change", () => {
  activeCheckId = null;
  updateTemplatePrompt();
  saveDraft();
  renderChecklist();
});
byId("checklist-card").addEventListener("toggle", (event) => {
  if (!event.target.matches(".check-row")) return;
  activeCheckId = byId("checklist-card").querySelector(".check-row[open]")?.dataset.checkId ?? null;
  renderNoteEvidence();
  renderFinalPreview();
}, true);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  startReview();
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) actions[button.dataset.action]?.(button);
});
dialog.addEventListener("close", () => {
  if (dialog.querySelector(".criterion-list, .criteria-empty, #personalized-form, .criterion-removal")) {
    byId(isIntake() ? "intake-panel" : "baseline-panel").querySelector('[data-action="manage-personal"]')?.focus({ preventScroll: true });
  }
});
document.addEventListener("submit", (event) => {
  const handlers = { "baseline-form": saveBaseline, "personalized-form": savePersonalized, "criterion-finding-form": saveCriterionFinding, "orientation-finding-form": saveOrientationFinding };
  const submit = handlers[event.target.id];
  if (submit) {
    event.preventDefault();
    submit(event.target);
  }
});
document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.matches("input, textarea")) target.setCustomValidity("");
  if (target.id === "follow-up-due") {
    byId("review-error").textContent = "";
    pending.dueAt = target.value;
    syncSaveButton();
    saveDraft();
  }
});
intakePanel.addEventListener("click", event => {
  const link = event.target.closest("[data-intake-jump]");
  if (!link) return;
  event.preventDefault();
  byId("intake-section-" + link.dataset.intakeJump).scrollIntoView({ block: "start" });
});
intakePanel.addEventListener("input", event => {
  const { intakeValue, intakeTrack } = event.target.dataset;
  if (!intakeValue && !intakeTrack) return;
  if (intakeValue) {
    intakeDraft.values[intakeValue] = event.target.value;
    const track = event.target.closest("details").querySelector("[data-intake-track]");
    if (track) track.checked = trackedIntakeField(intakeValue);
  }
  if (intakeTrack) intakeDraft.tracked[intakeTrack] = event.target.checked;
  if (editingEntryId) saveDraft();
  else persist({ intakeDraft });
  byId("intake-error").textContent = "";
  updateIntakeProgress();
});
reviewPanel.addEventListener("change", (event) => {
  const target = event.target;
  if (target.id === "confirm-safety") {
    syncSaveButton();
    return;
  }
  if (target.id === "plan-follow-up") {
    pending.planFollowUp = target.checked;
    byId("due-field").hidden = !target.checked;
    if (target.checked && !pending.dueAt) {
      const due = new Date(pending.date + "T" + pending.time);
      due.setMinutes(due.getMinutes() + 30);
      const local = new Date(due.valueOf() - due.getTimezoneOffset() * 60000);
      pending.dueAt = local.toISOString().slice(0,16);
      byId("follow-up-due").value = pending.dueAt;
    }
  } else return;
  syncSaveButton();
  renderFinalPreview();
  saveDraft();
});
document.addEventListener("keydown", event => {
  if (event.repeat || !(event.ctrlKey || event.metaKey) || event.key !== "Enter" || dialog.open) return;
  event.preventDefault();
  if (pending) { if (!byId("save-review").disabled) saveUpdate(); }
  else if (form.reportValidity()) startReview();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
