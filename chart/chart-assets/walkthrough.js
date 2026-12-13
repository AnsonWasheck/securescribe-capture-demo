// Samples are optional. Typing, pasting or reopening a draft never starts a script.
(() => {
  const note = document.getElementById("update-note");
  if (!note) return;
  const samples = document.getElementById("manual-samples");
  const primary = document.getElementById("type-sample-note");
  const refusal = document.getElementById("sample-refusal");
  const task = state.entries.find(entry => entry.id === followUpTo);
  const canSample = !editingEntryId && (!followUpTo || engine.requiresAnxiety(task));

  function showSamples() {
    samples.hidden = !canSample || Boolean(note.value);
    primary.textContent = isIntake() ? "Admission intake" : followUpTo ? "Reassessment" : "Shift update";
    refusal.hidden = isIntake() || Boolean(followUpTo);
  }

  function insert(text) {
    if (note.value || !canSample) return;
    note.value = text;
    note.dispatchEvent(new Event("input", { bubbles: true }));
    note.focus();
    note.setSelectionRange(text.length, text.length);
    note.scrollTop = 0;
    updateLiveChecklist();
  }

  primary.addEventListener("click", () => {
    if (isIntake()) {
      insert(Intake.fields.map(([, label]) => label + ": " + Intake.exampleValues[label]).join("\n"));
    } else if (followUpTo) {
      insert("Patient reports anxiety 7/10. Nurse provided a written outline of the morning plan. Patient reported that the plan felt more manageable.");
    } else {
      insert("Patient reports anxiety 7/10. Pacing in the hall. Reports poor sleep. Denies current thoughts of suicide.");
    }
  });
  refusal.addEventListener("click", () => insert("Patient declined scheduled morning medication. Patient-stated reason: “I want to discuss it with my provider.” Prescriber notified."));
  note.addEventListener("input", showSamples);
  window.addEventListener("pageshow", showSamples);
  showSamples();
})();
