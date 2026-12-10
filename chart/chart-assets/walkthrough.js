(() => {
  let running;
  function play(field, script, complete) {
    if (running) {
      running();
      return;
    }
    let next = field.value.length;
    if (!script.startsWith(field.value)) next = 0;
    const start = performance.now();
    const initial = next;
    const speed = script.length > 500 ? 0.16 : 0.035;
    let lines = field.value.split('\n').length;
    function write(end) {
      field.value = script.slice(0,end);
      field.scrollTop = field.scrollHeight;
      field.dispatchEvent(new Event('input', {bubbles:true}));
      if (field.id === 'update-note') {
        const count = field.value.split('\n').length;
        if (count !== lines) updateLiveChecklist();
        lines = count;
      }
    }
    const finish = () => {
      running = null;
      write(script.length);
      complete?.();
    };
    function tick(now) {
      if (running !== finish) return;
      const end = initial + Math.floor((now-start)*speed);
      if (end >= script.length) return finish();
      if (end > next) { next = end; write(end); }
      requestAnimationFrame(tick);
    }
    running = finish;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else requestAnimationFrame(tick);
  }
  function activate(field, fn) {
    field.readOnly = true;
    field.addEventListener('click', fn);
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn(); }
    });
  }
  const note = document.querySelector('#update-note');
  const sampleNote = () => isIntake()
    ? Intake.fields.map(([,label]) => label + ': ' + Intake.exampleValues[label]).join('\n')
    : demoNotes[patientId];
  if (note && !manualMode) {
    activate(note, () => {
      const sample = sampleNote();
      if (note.value === sample) return;
      eventTime.value = isIntake() ? '08:00' : '09:00';
      play(note, sample, updateLiveChecklist);
    });
  }
  const sampleButton = document.querySelector('#type-sample-note');
  if (sampleButton && manualMode && !editingEntryId && !followUpTo && !currentDraft(state)?.text && !note.value) {
    sampleButton.hidden = false;
    note.addEventListener('input', () => { sampleButton.hidden = true; }, {once: true});
    sampleButton.addEventListener('click', () => {
      if (note.value || sampleButton.hidden) return;
      sampleButton.hidden = true;
      eventTime.value = isIntake() ? '08:00' : '09:00';
      note.focus();
      // A nurse can take over typing at any time during the optional example.
      const takeOver = () => { running = null; };
      note.addEventListener('beforeinput', takeOver, {once: true});
      play(note, sampleNote(), () => {
        note.removeEventListener('beforeinput', takeOver);
        updateLiveChecklist();
      });
    });
  }
  const message = document.querySelector('#quill-message');
  if (message) {
    let index = 0;
    const name = selected.name.split(' ')[0];
    const prompts = ['What helps when '+name+' feels overwhelmed?', 'Who should we contact?', 'Add to snapshot: '+demoPin(selected.id)];
    const ask = () => play(message, prompts[index % prompts.length], () => {
      index++;
      document.querySelector('#quill-form').requestSubmit();
    });
    activate(message, ask);
    const toggle = document.querySelector('#quill-toggle');
    toggle.addEventListener('click', ask);
    message.form.addEventListener('reset', () => {
      running = null;
      index = 0;
    });
    document.querySelector('#quill-form').addEventListener('submit', event => {
      if (running) { event.preventDefault(); event.stopImmediatePropagation(); running(); }
    }, true);
  }
})();
