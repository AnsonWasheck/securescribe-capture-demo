// Translate only the fictional examples we actually recognize. Everything else
// stays available verbatim, both during review and in the saved source.
const parse = text => globalThis.DemoRecognition.parse(text);
const walkRequest = 'Evan asked for company on a walk after breakfast.';
const processing = 'Evan answered both parts without pausing.';
const summaries = {
  'evan-plans':walkRequest,
  'nurse-observation':processing,
  'evan-processing':'He said it was easier to respond today.',
  'maya-sleep':'Maya slept about six hours and woke once.',
  'maya-sleep-followup':'She read for a while and fell back asleep.',
  'nina-routine':'Nina read her book before bed.',
  'nina-reading-followup':'She requested that her book stay within reach.'
};

export function transcriptFindings(text, turns) {
  const {facts, conflict} = parse(text);
  const findings = new Map(facts.map(f => [f.key, f]));
  for (const turn of turns) {
    if (!turn.findingKey || turn.findingKey === 'anxiety') continue;
    const line = turn.speaker + ': ' + turn.text;
    if (!text.split(/\r?\n/).some(value => value.trim() === line)) continue;
    const start = text.indexOf(line) + turn.speaker.length + 2;
    findings.set(turn.findingKey,{value:turn.findingValue, evidence:turn.text,
      sourceStart:start,sourceEnd:start + turn.text.length});
  }
  return {findings,conflict};
}

export function draftFromTranscript(text, turns, patient, priorRating) {
  const {findings} = transcriptFindings(text,turns);
  const anxiety = findings.get('anxiety');
  const clauses = [];
  const first = patient.name.split(' ')[0];
  for (const match of text.matchAll(/[^\r\n]+/g)) {
    const line = match[0].trim();
    const turn = turns.find(t => line === t.speaker + ': ' + t.text);
    if (turn && summaries[turn.id]) {
      // An answer alone doesn't establish what the nurse asked or observed.
      const preceding = turns[turns.indexOf(turn)-1];
      if (turn.speaker !== 'Patient' || text.slice(0,match.index).trimEnd().endsWith('Nurse: ' + preceding.text)) {
        clauses.push(summaries[turn.id]);
        continue;
      }
    }
    if (turn?.speaker === 'Nurse' && !turn.findingKey) continue;
    if (anxiety && anxiety.sourceStart >= match.index && anxiety.sourceEnd <= match.index+match[0].length &&
        /^Patient:/i.test(line) && (turn || /^Patient:\s*(?:about |a |i’d say )?(?:\w+|\d+) (?:out )?of (?:ten|10)\./i.test(line))) {
      clauses.push(first + ' reports anxiety ' + anxiety.value + '.');
      if (priorRating && /^\d{1,2}\/10$/.test(priorRating)) clauses.push('Baseline was ' + priorRating + '.');
      const rest = match[0].slice(anxiety.sourceEnd-match.index).replace(/^[., ]+/, '');
      if (rest) clauses.push('“' + rest + '”');
    } else if (line) clauses.push(line);
  }
  return clauses.join(' ') || text.trim();
}

export function reviewData(note, text, turns) {
  const {facts, safety, conflict} = parse(note);
  const {findings} = transcriptFindings(text,turns);
  const rating = facts.find(f => f.key==='anxiety');
  const sourceRating = findings.get('anxiety');
  const mismatch = sourceRating && rating && sourceRating.value !== rating.value;
  const personalizedFindings = turns.flatMap(turn => {
    const key = turn.findingKey;
    if (!key || key === 'anxiety' || !findings.has(key) || !summaries[turn.id] || !note.includes(summaries[turn.id])) return [];
    const label = {cognition:'Processing speed', sleep:'Sleep', 'evening-routine':'Evening routine'}[key];
    return [{key, label, value:turn.findingValue, evidence:turn.text}];
  });
  return {
    note, facts, safety, conflict, mismatch, rating, sourceRating, personalizedFindings,
    request:note.includes(walkRequest) ? walkRequest : '',
    // Keep source-sensitive statements visible if a draft edit would omit them.
    omittedSafety:parse(text).safety.filter(value=>!note.includes(value))
  };
}

// Keep the nurse's observations exactly as typed, even if the audio contains
// the same words. Changes to one source never rewrite the other one.
export function draftFromSources({transcript, typedText, intake},turns,patient,priorRating) {
  if (intake) {
    if (typedText.trim()) return Intake.reviewedText(typedText,intake.values);
    return Intake.fields.map(([key,label])=>label+': '+intake.values[key]).join('\n');
  }
  return [draftFromTranscript(transcript,turns,patient,priorRating),typedText].filter(Boolean).join('\n\n');
}
