(() => {
  const requested = new URLSearchParams(location.search).get('patient');
  const patient = window.ShiftStore.getPatient(requested);
  const chart = new URL('./', location.href);
  chart.searchParams.set('patient', patient.id);
  const actions = document.querySelector('.chart-actions');
  const composer = new URL('./documentation.html', location.href);
  composer.searchParams.set('patient', patient.id);
  if (window.demoCaptureScenario === 'intake') {
    composer.searchParams.set('mode','manual');
    actions.querySelector('[data-compose]').addEventListener('click', window.prepareManualIntake);
  }
  actions.querySelector('[data-compose]').href = composer;
  actions.querySelector('[data-save]').addEventListener('click', () => {
    const sample = window.getCaptureSnapshot?.();
    const status = actions.querySelector('[role=status]');
    if (!sample?.text.trim()) {
      status.textContent = 'Wait for the first phrase or enter a note before saving.';
      return;
    }
    if (!window.saveDemoCapture(sample)) {
      status.textContent = 'Unable to save this note in this browser.';
      return;
    }
    chart.searchParams.set('entry','capture-'+sample.id);
    location.assign(chart);
  });
})();
