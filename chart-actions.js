(() => {
  const requested = new URLSearchParams(location.search).get('patient');
  const patient = window.ShiftStore.getPatient(requested);
  const chart = new URL('./', location.href);
  chart.searchParams.set('patient', patient.id);
  const actions = document.querySelector('.chart-actions');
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
