(() => {
  const store = window.ShiftStore;
  const patient = store.getPatient(new URLSearchParams(location.search).get('patient'));
  // One reviewed note per scenario in each fictional patient's tab-scoped chart.
  const query = new URLSearchParams(location.search);
  const chartAtOpen = store.read(patient.id);
  const intakeScenario = query.get('scenario') === 'intake';
  window.demoCaptureScenario = patient.id === 'SS-1042' && query.get('scenario') !== 'baseline' &&
    (Intake.needed(chartAtOpen) || (intakeScenario && chartAtOpen.intake?.entryId === 'capture-intake')) ? 'intake' : 'baseline';
  window.prepareManualIntake = () => {
    if (window.demoCaptureScenario !== 'intake') return;
    window.persistCaptureDraft?.();
    const chart = store.read(patient.id);
    const pending = chart.intakeDraft?.capture;
    if (!pending || chart.intake) return;
    const {capture, ...form} = chart.intakeDraft;
    store.write(patient.id, {
      draft:{...chart.draft, text:pending.text, time:'08:00', date:store.today(), manual:true},
      intakeDraft:{...form, values:{...pending.values, ...form.values}}
    });
  };
  const entryId = scenario => 'capture-' + scenario;
  window.readDemoCapture = scenario => {
    const entry = store.read(patient.id).entries.find(item => item.id === entryId(scenario));
    return entry ? {text:entry.text, reviewed:true, completedTurns:entry.captureCompletedTurns} : null;
  };
  window.saveDemoCapture = ({id, title, time, text, completedTurns, intake}) => {
    const chart = store.read(patient.id);
    const previous = chart.entries.find(item => item.id === entryId(id));
    const sameProgress = !completedTurns || (previous?.captureCompletedTurns?.length === completedTurns.length &&
      completedTurns.every((turn, index) => previous.captureCompletedTurns[index] === turn));
    if (!intake && previous?.text === text && sameProgress) return true;
    if (id === 'intake' && (!intake || Intake.fields.some(([key]) => !intake.values[key]?.trim()))) return false;
    const now = new Date().toISOString();
    const entry = window.SecureScribeEngine.makeUpdateEntry({
      text, narrative:[text], date:previous?.date ?? store.today(), time,
      source:'Reviewed sample capture', enteredAt:previous?.enteredAt ?? now
    });
    Object.assign(entry, {id:entryId(id), patientId:patient.id, captureScenario:id, captureTitle:title, captureCompletedTurns:completedTurns ?? previous?.captureCompletedTurns});
    if (previous) entry.correctedAt = now;
    const entries = previous
      ? chart.entries.map(item => item.id === entry.id ? entry : item)
      : [...chart.entries, entry];
    if (intake) {
      entry.captureIntakeDraft = intake.form;
      return store.write(patient.id, {...Intake.savedPatch(chart, entries, entry, intake.values, intake.criteria, entry, now), draft:null});
    }
    return store.write(patient.id, {entries});
  };
})();
