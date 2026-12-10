const standard = {anxiety:'Anxiety', orientation:'Orientation', behavior:'Behavior', mood:'Mood'};
const observationLabels = {cognition:'Processing speed', sleep:'Sleep', 'evening-routine':'Evening routine'};

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function describe(key, prior, value) {
  if (!prior) return 'Captured';
  const comparison = window.SecureScribeEngine.compareBaseline(key, prior, value);
  if (comparison === 'same') return 'Matches baseline';
  if (comparison === 'changed' ||
    (key === 'cognition' && prior === 'Takes extra time to process multi-step questions.') ||
    (key === 'sleep' && prior === 'Reads before bed and typically sleeps seven hours.')) return 'Changed from baseline';
  return 'Captured';
}

export function createChecklist(root, patient, chart, turns, select, preview) {
  const reference = window.SecureScribeEngine.baselineReference(chart.entries, window.ShiftStore.today(), '09:00');
  const priors = new Map((reference?.facts || []).map(fact => [fact.key,fact.value]));
  const criteria = chart.personalized || [];
  const evidenceRows = [];
  root.setAttribute('aria-label', 'Baseline comparison for '+patient.name);
  function group(title, fields, caption) {
    const section = element('section','bc-group');
    section.append(element('h3','',title));
    if (caption) section.append(element('p','bc-caption',caption));
    if (fields.length) {
      const columns = element('div','bc-columns');
      columns.append(element('span','','Saved baseline'),element('span','','This encounter'));
      section.append(columns);
    }
    for (const [key,label,prior] of fields) {
      const row = element('div','bc-row');
      row.dataset.baselineRow = key;
      const before = element('div','bc-before');
      before.append(element('strong','',label),element('span','',prior || 'No reference on file'));
      const status = element('span','bc-prior','Not reassessed');
      row.append(before,status);
      const turn = turns.find(t=>t.findingKey===key);
      if (turn) {
        const result = element('div','bc-result');
        const description = describe(key,prior,turn.findingValue);
        result.dataset.changed = String(description==='Changed from baseline');
        const button = element('button','bc-source');
        button.type = 'button';
        button.dataset.sourceRow = key;
        button.setAttribute('aria-label','Show transcript source for '+label+', '+turn.findingValue);
        button.setAttribute('aria-pressed','false');
        button.title = turn.speaker+': '+turn.text;
        button.append(element('strong','',turn.findingValue),element('small','',description));
        row.addEventListener('pointerenter',event=>{
          if (event.pointerType==='mouse' && !result.hidden) preview(turn.id);
        });
        row.addEventListener('pointerleave',()=>preview(null));
        button.addEventListener('click',()=>select(turn.id));
        result.append(button);
        result.hidden = true;
        row.append(result);
        evidenceRows.push({turn,status,result,button});
      }
      section.append(row);
    }
    root.append(section);
  }
  const caption = reference
    ? (reference.intakeNoteId?'Intake assessment':'Reference assessment')+' · '+
      new Date(reference.date+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})+', '+
      window.SecureScribeEngine.formatTime(reference.time)
    : 'No baseline recorded before this encounter';
  group('Standard baseline',Object.entries(standard).map(([key,label])=>[key,label,priors.get(key)]),caption);
  group('Personalized baseline',criteria.map(item=>[item.id,item.label,item.value]),criteria.length?'':'No personalized criteria on file.');
  const extra = turns.filter(t=>t.findingKey && !(t.findingKey in standard) && !criteria.some(item=>item.id===t.findingKey));
  if (extra.length) group('Additional observations',extra.map(t=>[t.findingKey,observationLabels[t.findingKey]||t.findingKey,'']));
  return {
    update(lines, completed) {
      for (const {turn,status,result} of evidenceRows) {
        const found = completed.has(turn.id) && lines.has(turn.speaker+': '+turn.text);
        result.hidden = !found;
        status.hidden = found;
        status.textContent = completed.has(turn.id) ? 'Review edited transcript' : 'Not reassessed';
      }
    },
    select(id) {
      for (const {button,turn} of evidenceRows) button.setAttribute('aria-pressed',String(id===turn.id));
    }
  };
}
