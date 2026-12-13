(() => {
  'use strict';

  const quill = globalThis.QuillBaseline;

  const startingFields = [
    { key: 'orientation', label: 'Orientation' },
    { key: 'behavior', label: 'Behavior' },
    { key: 'mood', label: 'Mood' },
    { key: 'anxiety', label: 'Anxiety' },
    { key: 'thought', label: 'Thought/perception' },
    { key: 'sleep', label: 'Sleep/rest' },
    { key: 'intake', label: 'Intake' },
  ];

  const destinations = [
    { id: 'assessment', label: 'Assessment' },
    { id: 'interventions', label: 'Interventions and response' },
    { id: 'care-plan', label: 'Care-plan draft' },
    { id: 'shift-note', label: 'Shift-note draft' },
  ];

  const examples = [
    {
      id: 'anxiety-increased',
      label: 'Anxiety after a phone call',
      description: 'A change in anxiety, a coping intervention, and a later rating.',
      text: 'At 1:00 PM, anxiety increased to 7/10 after a phone call. Patient pacing. Guided breathing exercises. At 1:20 PM, patient reported anxiety 5/10.',
      time: '13:00',
    },
    {
      id: 'reassessment-missing',
      label: 'Reassessment missing',
      description: 'A change and an intervention with no documented follow-up rating.',
      text: 'At 2:05 PM, patient reported anxiety 8/10. Pacing observed. Guided breathing exercises provided.',
      time: '14:05',
    },
    {
      id: 'paced-breathing',
      label: 'Paced breathing and follow-up',
      description: 'Different wording for a complete reassessment.',
      text: 'At 3:10 PM, patient rated anxiety 6/10. Patient was restless. Coached paced breathing. At 3:25 PM, on reassessment, patient rated anxiety 3/10.',
      time: '15:10',
    },
  ];

  const checkDefinitions = [
    {
      id: 'anxiety',
      label: 'Initial anxiety rating',
      detail: 'The note can include a rating such as “anxiety 7/10.”',
      matches: (fact) => fact.key === 'anxiety' && fact.kind === 'observation',
    },
    {
      id: 'behavior',
      label: 'Observed behavior',
      detail: 'The note can name a behavior such as pacing or restlessness.',
      matches: (fact) => fact.key === 'behavior',
    },
    {
      id: 'intervention',
      label: 'Coping intervention',
      detail: 'The note can name an action such as guiding breathing exercises.',
      matches: (fact) => fact.kind === 'intervention',
    },
    {
      id: 'reassessment',
      label: 'Patient response',
      detail: 'Record any patient response observed or reported after the intervention.',
      matches: (fact) => fact.kind === 'response',
    },
  ];

  const templates = [
    { id: 'auto', label: 'Psychiatric note', prompt: 'Write what you observed, the care you provided, and the patient’s response. Events are identified automatically.' },
    { id: 'general', label: 'General note', prompt: 'Document your observations, interventions, and the patient’s response.' },
    { id: 'refusal', label: 'Medication refusal', prompt: 'Record what was declined, any patient-stated reason, and the action you took.' },
    { id: 'prn', label: 'As-needed medication', prompt: 'Record what was given and any response observed or reported.' },
    { id: 'change', label: 'Change in condition', prompt: 'Describe the observed change, the action taken, and any known response.' },
    { id: 'reassessment', label: 'Reassessment', prompt: 'Document the finding or response you reassessed.' },
  ];

  const eventChecks = {
    refusal: [
      { id: 'refusal', label: 'Medication declined', detail: 'Identify the medication the patient declined.', matches: (fact) => fact.key === 'refusal' },
      { id: 'reason', label: 'Patient-stated reason', detail: 'Record the patient’s reason when they give one.', matches: (fact) => fact.key === 'reason' },
      { id: 'action', label: 'Action taken', detail: 'Record the action you took, if applicable.', matches: (fact) => fact.key === 'action' },
    ],
    prn: [
      { id: 'prn', label: 'Medication given', detail: 'Identify the as-needed medication given.', matches: (fact) => fact.key === 'prn' },
      { id: 'response', label: 'Response', detail: 'Record the response observed or reported.', matches: (fact) => fact.kind === 'response' },
    ],
    change: [
      { id: 'change', label: 'Observed change', detail: 'Describe what changed.', matches: (fact) => fact.kind === 'observation' || fact.key === 'change' },
      { id: 'action', label: 'Action taken', detail: 'Describe the action you took, if applicable.', matches: (fact) => fact.kind === 'intervention' },
      { id: 'response', label: 'Response', detail: 'Record the response observed or reported, when available.', matches: (fact) => fact.kind === 'response' },
    ],
    reassessment: [
      { id: 'response', label: 'Reassessment finding', detail: 'Describe what you reassessed and what you observed or the patient reported.', matches: (fact) => fact.kind === 'response' || fact.kind === 'reassessment' },
    ],
  };

  const eventFields = {
    refusal: [
      ['refusal', 'Medication declined', 'event', /^(?:(?:(?:the )?patient|pt\.?)\s+(?:declined|refused)\s+|medication (?:declined|refused)\s*:\s*)(.+)$/i],
      ['reason', 'Patient-stated reason', 'event', /^(?:patient[- ]stated reason|patient[- ]reported reason|reason given)\s*:\s*(.+)$/i],
      ['action', 'Action taken', 'intervention', /^(?:action(?: taken)?|provider notified)\s*:\s*(.+)$/i],
    ],
    prn: [
      ['prn', 'Medication given', 'intervention', /^(?:(?:prn|medication|as-needed medication) (?:administered|given)|(?:administered|gave|given) (?:prn|as-needed medication))(?:\s*:\s*|\s+)(.+)$/i],
      ['response', 'Response', 'response', /^(?:patient[- ]reported response|patient response|response|effect)\s*:\s*(.+)$/i],
    ],
    change: [
      ['change', 'Observed change', 'event', /^(?:observed change|change observed|change in condition)\s*:\s*(.+)$/i],
      ['action', 'Action taken', 'intervention', /^(?:action(?: taken)?|intervention)\s*:\s*(.+)$/i],
      ['response', 'Response', 'response', /^(?:patient[- ]reported response|patient response|response)\s*:\s*(.+)$/i],
    ],
    reassessment: [
      ['response', 'Reassessment finding', 'response', /^(?:reassessment(?: finding)?|response|patient[- ]reported response)\s*:\s*(.+)$/i],
    ],
  };

  const assessmentDrafts = ['assessment', 'shift-note'];
  const interventionDrafts = ['interventions', 'care-plan', 'shift-note'];
  const allDrafts = destinations.map(({ id }) => id);
  // Additional reference categories are contextual, never bulk-confirmed as unchanged.
  const reassessableKeys = new Set(['orientation', 'behavior', 'mood', 'anxiety']);
  const safetyLanguage = /\b(?:suicid\w*|homicid\w*|self[\s-]*(?:harm|injur\w*)|[sh][./ ]?i|c-?ssrs|safety|avh|elopement|harm to (?:self|others)|(?:harm|kill)(?:ing)? (?:myself|himself|herself|themself|themselves|others)|command hallucinations?)\b/i;
  const clock = String.raw`(?:\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?)`;
  const leadingTime = new RegExp(`^(?:at\\s+)?(${clock})(?=[\\s,:–—-]|$)[\\s,:–—-]*`, 'i');
  const trailingTime = new RegExp(`\\s+at\\s+(${clock})$`, 'i');
  const leadingDate = /^(?:on\s+)?(\d{4}-\d{2}-\d{2})(?:T|\s+)(?=(?:at\s+)?\d)/i;
  let sequence = 0;

  function normalizeDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return '';
    const date = new Date(value + 'T00:00:00Z');
    return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value ? '' : value;
  }

  function occurrence(date, time) {
    return date ? `${date}T${time}` : time;
  }

  function compareOccurred(a, b) {
    return (a.date ?? '').localeCompare(b.date ?? '') || a.time.localeCompare(b.time);
  }

  function normalizeTime(value) {
    const time = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?m?$/i.exec(
      String(value ?? '').trim().replace(/\./g, ''),
    );
    if (!time) return '';

    let hour = Number(time[1]);
    const minutes = Number(time[2] ?? 0);
    const meridiem = time[3]?.toLowerCase();
    if (minutes > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return '';
    if (meridiem) hour = (hour % 12) + (meridiem === 'p' ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  function formatTime(value) {
    const time = normalizeTime(value);
    if (!time) return '';

    const [hour, minutes] = time.split(':');
    return `${Number(hour) % 12 || 12}:${minutes} ${Number(hour) < 12 ? 'AM' : 'PM'}`;
  }

  function sentence(value) {
    return value.charAt(0).toUpperCase() + value.slice(1).replace(/[.]+$/, '');
  }

  function splitClauses(text) {
    const quoted = [...text.matchAll(/“[^”]*”|"[^"\n]*"/g)];
    const separators = /[.!?](?=\s|$)|(?<=[.!?])["”](?=\s|$)|[;\n]+|,\s*(?=(?:at\s+\d|guided\b|coached\b|provider notified\b|correction\b|corrected\b|entered in error\b))|\s+(?=and\s+(?:at\s+\d|guided\b|coached\b))/gi;
    const clauses = [];
    let start = 0;
    for (const separator of text.matchAll(separators)) {
      const end = separator.index;
      if (quoted.some((match) => match.index < end && end < match.index + match[0].length - 1)) continue;
      // A comma/semicolon inside an explicitly confirmed reference value is data,
      // rather than a second observation. Keep it attached to the generated clause.
      const currentClause = text.slice(start, end).trim().replace(leadingDate, '').replace(leadingTime, '').trim();
      if (/^(?:Orientation|Behavior|Mood|Anxiety) reassessed and unchanged:/i.test(currentClause) &&
          /^[,;]/.test(separator[0]) && !separator[0].includes('\n')) continue;
      // Common clinical/person titles contain periods that do not end a clause.
      if (separator[0] === '.' && /\b(?:pt|dr|mr|mrs|ms|prof|sr|jr)$/i.test(text.slice(start, end))) continue;
      if (separator[0].startsWith(',') && /^\s*[“"]/.test(text.slice(end + 1))) continue;
      const bodyEnd = /^["”]$/.test(separator[0]) ? end + 1 : end;
      const rawStart = start;
      const body = text.slice(start, bodyEnd).trim();
      const raw = text.slice(start, end + separator[0].length).trim();
      start = end + separator[0].length;
      if (body) clauses.push({ body, raw, offset: rawStart + text.slice(rawStart, bodyEnd).indexOf(body) });
    }
    const body = text.slice(start).trim();
    if (body) clauses.push({ body, raw: body, offset: text.indexOf(body, start) });
    return clauses;
  }

  const scoreWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  function comparisonValue(key, value) {
    const text = value.toLowerCase().replace(/[“”"]/g, '').trim().replace(/[.!]+$/, '')
      .replace(/ (?:during|at) (?:the )?(?:intake|interview|assessment)$/, '');
    const numeric = text.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g, word => scoreWords.indexOf(word));
    if (key === 'anxiety') {
      const score = /^(?:(?:(?:the (?:patient|pt)|patient|pt) )?(?:(?:reports?|rates?|rated|reported) )?anxiety(?: (?:was|is|at|as|rated))?[: ]+)?(?:a )?(10(?:\.0+)?|[0-9](?:\.\d+)?|\.\d+)\s*(?:[/⁄–—-]|out of|over|of)\s*10$/.exec(numeric);
      return score ? String(Number(score[1])) : undefined;
    }
    if (key === 'mood' || key === 'behavior') {
      const vocabulary = key === 'mood'
        ? /^(?:anxious|sad|depressed|euthymic|happy|worried|calm|irritable|low|angry|hopeful|good|okay|fearful|frustrated|fine|upset)$/
        : /^(?:calm|cooperative|restless|pacing|agitated|tearful|withdrawn|guarded|engaged|fidgeting)$/;
      const terms = text.replace(/co-operative/g, 'cooperative').split(/\s*(?:,|\band\b|&)\s*/).filter(Boolean);
      if (terms.length && terms.every(term => vocabulary.test(term))) return [...new Set(terms)].sort().join('/');
    }
    return undefined;
  }

  const orientationDomains = ['person', 'place', 'time', 'situation'];
  const orientationAliases = { self: 'person', location: 'place', hospital: 'place', hosp: 'place',
    date: 'time', year: 'time' };

  function orientationProfile(values) {
    const oriented = new Set();
    const disoriented = new Set();
    let count;
    for (const value of values) {
      const text = value.trim().toLowerCase().replace(/[.!]+$/, '');
      const short = /^(?:orientation\s*[:=]\s*)?(?:(?:alert (?:and|&) oriented|oriented|a\s*(?:[&+/]\s*)?o|aao)\s*)?(?:times|[x×])\s*([0-4]|zero|one|two|three|four)$/.exec(text);
      if (short) {
        const currentCount = /^\d$/.test(short[1]) ? Number(short[1]) : scoreWords.indexOf(short[1]);
        if (count !== undefined && currentCount !== count) return null;
        count = currentCount;
        continue;
      }
      const named = /^(?:alert (?:and|&) )?(oriented|disoriented) to (.+?)( only)?$/.exec(text);
      if (!named) return null;
      const domains = named[2].split(/\s*(?:,\s*(?:and\s+)?|[/+]|\band\b)\s*/)
        .map(domain => orientationAliases[domain] || domain);
      if (domains.some(domain => !orientationDomains.includes(domain))) return null;
      const target = named[1] === 'oriented' ? oriented : disoriented;
      domains.forEach(domain => target.add(domain));
      if (named[3] && target === oriented) {
        orientationDomains.filter(domain => !domains.includes(domain)).forEach(domain => disoriented.add(domain));
      }
    }
    if ([...oriented].some(domain => disoriented.has(domain))) return null;
    const min = oriented.size;
    const max = orientationDomains.length - disoriented.size;
    if (count !== undefined && (count < min || count > max)) return null;
    return { oriented, disoriented, min: count ?? min, max: count ?? max };
  }

  function compareOrientation(priorValues, currentValues) {
    const before = orientationProfile(priorValues);
    const after = orientationProfile(currentValues);
    if (!before || !after) return 'review';
    if (orientationDomains.some(domain =>
      (before.oriented.has(domain) && after.disoriented.has(domain)) ||
      (before.disoriented.has(domain) && after.oriented.has(domain)))) return 'changed';
    if (before.max < after.min || after.max < before.min) return 'changed';
    const sameDomains = orientationDomains.every(domain =>
      before.oriented.has(domain) === after.oriented.has(domain) &&
      before.disoriented.has(domain) === after.disoriented.has(domain));
    const sameRange = before.min === after.min && before.max === after.max;
    if (sameRange && (sameDomains || before.min === 0 && before.max === 0 ||
        before.min === 4 && before.max === 4)) return 'same';
    return 'review';
  }

  function compareBaseline(key, reference, finding) {
    const prior = String(reference ?? '').trim();
    const values = Array.isArray(finding) ? finding.map(String).map(value => value.trim()).filter(Boolean) : [String(finding ?? '').trim()].filter(Boolean);
    const current = values.join(', ');
    if (!current) return 'unmentioned';
    if (!prior) return 'new';
    if (prior.toLowerCase() === current.toLowerCase()) return 'same';
    if (key === 'orientation') return compareOrientation([prior], values);
    const before = comparisonValue(key, prior);
    const after = comparisonValue(key, current);
    if (before == null || after == null) return 'review';
    return before === after ? 'same' : 'changed';
  }

  function readTemplateFact(body, template) {
    const fields = template === 'auto' ? Object.values(eventFields).flat() : eventFields[template] ?? [];
    for (const [key, label, kind, pattern] of fields) {
      const match = pattern.exec(body);
      if (match) {
        return { key, label, value: match[1], kind, destinations: kind === 'event' ? ['shift-note'] : ['interventions', 'shift-note'] };
      }
    }
    return readFact(body);
  }

  function readFact(body) {
    const unchanged = /^(Orientation|Behavior|Mood|Anxiety) reassessed and unchanged:\s*(.+)$/i.exec(body);
    if (unchanged && !safetyLanguage.test(unchanged[2])) {
      const field = startingFields.find(({ label }) => label.toLowerCase() === unchanged[1].toLowerCase());
      return { key: field.key, label: field.label, value: unchanged[2], kind: 'reassessment', destinations: assessmentDrafts };
    }
    // These optional reference domains accept only explicit, source-labelled values.
    // Safety language remains narrative and none of these domains can be bulk-reassessed.
    const contextual = /^(Thought\/perception|Sleep\/rest|Intake):\s*(.+)$/i.exec(body);
    if (contextual) {
      if (safetyLanguage.test(contextual[2])) return null;
      const field = startingFields.find(({ label }) => label.toLowerCase() === contextual[1].toLowerCase());
      return { key: field.key, label: field.label, value: contextual[2], kind: 'observation', destinations: assessmentDrafts };
    }
    const guidedBreathing = /^(?:(?:nurse |rn )?(?:guided (?:the )?patient (?:in|through)|guided|coached|provided|led) (?:guided |paced )?breathing(?: exercises)?|(?:guided|paced) breathing(?: exercises)? (?:provided|completed))$/i;
    if (guidedBreathing.test(body)) {
      return { key: 'coping', label: 'Coping intervention', value: sentence(body), kind: 'intervention', destinations: interventionDrafts };
    }

    return null;
  }

  function routedDestinations(facts) {
    return allDrafts.filter((id) => facts.some((fact) => fact.destinations.includes(id)));
  }

  function routeRatings(facts) {
    return facts.map((fact, index) => {
      if (!fact.ratingContext) return fact;

      const { followUp, moreAnxiety, afterBreathing } = fact.ratingContext;
      const earlierCoping = facts.some((candidate, candidateIndex) => {
        const order = compareOccurred(candidate, fact);
        return candidate.kind === 'intervention' && (order < 0 || (order === 0 && candidateIndex < index));
      });
      const earlierRating = facts.some((candidate) => candidate.key === 'anxiety' && compareOccurred(candidate, fact) < 0);
      const isResponse = followUp || (earlierCoping && earlierRating && !moreAnxiety);
      return {
        ...fact,
        kind: isResponse ? 'response' : 'observation',
        destinations: isResponse && (earlierCoping || afterBreathing) ? allDrafts : assessmentDrafts,
      };
    });
  }

  function needsReassessment(facts) {
    return facts.some(fact => fact.key === 'prn' || fact.key === 'coping') &&
      !facts.some(fact => fact.kind === 'response' || fact.kind === 'reassessment');
  }

  function detectedFamilies(facts) {
    const families = [];
    if (facts.some(fact => fact.key === 'refusal')) families.push('refusal');
    if (facts.some(fact => fact.key === 'prn')) families.push('prn');
    if (facts.some(fact => fact.key === 'change')) families.push('change');
    if (facts.some(fact => (fact.key === 'anxiety' && fact.kind !== 'reassessment') || fact.key === 'coping')) families.push('general');
    if (!families.length && facts.some(fact => fact.kind === 'response' || fact.kind === 'reassessment')) families.push('reassessment');
    return families;
  }

  function reviewFacts(enteredFacts, template = 'general') {
    const facts = routeRatings(enteredFacts);
    const families = template === 'auto' ? detectedFamilies(facts) : [template];
    const definitions = families.flatMap(family => (eventChecks[family] ?? checkDefinitions).map(check => ({
      ...check, id: template === 'auto' ? family + '-' + check.id : check.id,
    })));
    const checks = definitions.map(({ id, label, detail, matches }) => {
      const matchingFacts = facts.filter(matches);
      const firstMatch = matchingFacts[0];
      return {
        id,
        label,
        status: firstMatch ? 'matched' : 'missing',
        evidence: firstMatch?.evidence ?? '',
        time: firstMatch?.time ?? '',
        date: firstMatch?.date ?? '',
        detail,
        factIds: matchingFacts.map(({ id: factId }) => factId),
      };
    });
    return {
      facts,
      checks: checks.sort((left, right) => Number(left.status === 'matched') - Number(right.status === 'matched')),
      destinations: routedDestinations(facts),
    };
  }

  function checksFor(facts, template = 'general') {
    return reviewFacts(facts, template).checks;
  }

  function correctFacts(facts, factId, text, time, date, template = 'general') {
    const existing = facts.find((fact) => fact.id === factId);
    const correctedTime = normalizeTime(time);
    if (!existing || !correctedTime) return null;

    const correctedDate = normalizeDate(date ?? existing.date);
    const result = interpret(text, correctedTime, correctedDate, template);
    const [corrected] = result.facts;
    if (result.facts.length !== 1 || result.conflict || result.safety.length || corrected.key !== existing.key ||
      corrected.time !== correctedTime || corrected.date !== correctedDate) {
      return null;
    }

    return routeRatings(facts.map((fact) => fact.id === factId ? {
      ...corrected,
      id: factId,
      evidence: existing.evidence,
      sourceEvidence: existing.sourceEvidence ?? existing.evidence,
      sourceStart: existing.sourceStart,
      sourceEnd: existing.sourceEnd,
      ...(existing.noteClause ? { noteClause: existing.noteClause } : {}),
      ...(existing.source != null ? {source: existing.source} : {}),
    } : fact));
  }


  function interpret(text, time, date, template = "auto") {
    // Keep the entire narrative intact. Facts are a source-linked index into
    // it, never replacement text for the nurse's original descriptions.
    const { facts, safety, conflict } = globalThis.DemoRecognition.parse(text);
    const reviewed = reviewFacts(facts.map(fact => ({ ...fact, time, date })), template);
    return {
      ...reviewed, safety, conflict, reviewCandidates: [],
      unmatched: text.trim() ? [text] : [],
      unmatchedDetails: text.trim() ? [{ text, time, date }] : [],
    };
  }

  function makeEntry(kind, text, time, facts, date, enteredAt) {
    const id = globalThis.crypto?.randomUUID?.() ?? `entry-${Date.now()}-${++sequence}`;
    const eventDate = normalizeDate(date);
    return {
      id,
      kind,
      text,
      time: normalizeTime(time),
      date: eventDate,
      enteredAt: enteredAt ?? (eventDate ? new Date().toISOString() : null),
      facts: facts.map((fact, index) => ({ ...fact, date: normalizeDate(fact.date) || eventDate, id: `${id}-${index + 1}` })),
      destinations: routedDestinations(facts),
    };
  }

  function makeStartingEntry(values = {}, time = '08:00', date, enteredAt) {
    const facts = startingFields.flatMap(({ key, label }) => {
      const value = String(values[key] ?? '').trim();
      if (!value) return [];

      const text = `${label}: ${value}`;
      return [{ key, label, value, text, time: normalizeTime(time), kind: 'observation', destinations: assessmentDrafts, canReassess: reassessableKeys.has(key) && !safetyLanguage.test(value) }];
    });
    return makeEntry('starting', '', time, facts, date, enteredAt);
  }

  function baselineReference(entries, date, time) {
    const target = { date: normalizeDate(date), time: normalizeTime(time) };
    if (!target.date || !target.time) return null;
    let latest = null;
    for (const entry of entries) {
      const recorded = { date: normalizeDate(entry.date), time: normalizeTime(entry.time) };
      if (entry.kind !== 'starting' || !recorded.date || !recorded.time) continue;
      if (compareOccurred(recorded, target) > 0) continue;
      const order = latest ? compareOccurred(recorded, { date: normalizeDate(latest.date), time: normalizeTime(latest.time) }) : 1;
      const entered = Date.parse(entry.enteredAt) || 0;
      const priorEntered = Date.parse(latest?.enteredAt) || 0;
      if (order > 0 || order === 0 && entered >= priorEntered) latest = entry;
    }
    return latest;
  }

  function makeUpdateEntry({
    text, time, date, enteredAt, facts = [], narrative = [], narrativeDetails = [], template = 'general',
    followUp = null, followUpTo = null, source = null, verbatim = false,
  }) {
    const entry = makeEntry('update', text, time, routeRatings(facts), date, enteredAt);
    const reviewedNarrative = narrative.filter((line) => typeof line === 'string' && line.trim());
    const reviewedDetails = [...narrativeDetails];
    const narrativeEvents = reviewedNarrative.map((line) => {
      const index = reviewedDetails.findIndex((candidate) => candidate.text === line);
      const [detail] = index < 0 ? [] : reviewedDetails.splice(index, 1);
      return { text: line, time: normalizeTime(detail?.time) || entry.time, date: normalizeDate(detail?.date) || entry.date };
    });
    return {
      ...entry, verbatim,
      destinations: reviewedNarrative.length ? [...new Set([...entry.destinations, 'shift-note'])] : entry.destinations,
      template: templates.some((item) => item.id === template) ? template : 'general',
      narrative: reviewedNarrative,
      narrativeEvents,
      followUp: followUp ? { ...followUp, dueAt: followUp.dueAt || null, owner: String(followUp.owner ?? '').trim() || 'Assigned nurse' } : null,
      followUpTo: followUpTo || null,
      source,
    };
  }

  function makeReassessmentEntry(selectedLatestFacts, time, date, enteredAt) {
    const reassessmentTime = normalizeTime(time);
    const reassessmentDate = normalizeDate(date);
    const facts = selectedLatestFacts
      .filter((fact) => shortcutEligible(fact) && compareOccurred({ time: reassessmentTime, date: reassessmentDate }, fact) >= 0)
      .map(({ key, label, value, time: previousTime, date: previousDate }) => ({
        key, label, value, previousTime, previousDate,
        text: `${label} reassessed and unchanged: ${value}`,
        time: reassessmentTime,
        kind: 'reassessment',
        destinations: assessmentDrafts,
        canReassess: true,
      }));
    return makeEntry('reassessment', '', reassessmentTime, facts, reassessmentDate, enteredAt);
  }

  function shortcutEligible(fact) {
    return fact.canReassess && reassessableKeys.has(fact.key) && !safetyLanguage.test(`${fact.value} ${fact.text}`);
  }

  function latestFindings(entries) {
    const latest = new Map();
    for (const entry of entries) {
      for (const fact of entry.facts) {
        if (!reassessableKeys.has(fact.key)) continue;
        const occurrence = { ...fact, date: fact.date || entry.date || '' };
        const prior = latest.get(fact.key);
        if (!prior || compareOccurred(occurrence, prior) >= 0) {
          latest.set(fact.key, { ...occurrence, canReassess: shortcutEligible(fact) });
        }
      }
    }
    return startingFields.flatMap(({ key }) => latest.has(key) ? [latest.get(key)] : []);
  }

  function timeline(entries) {
    const events = [];
    for (const entry of entries) {
      const groups = new Map();
      function groupAt(item) {
        const date = item.date || entry.date || '';
        const occurredAt = occurrence(date, item.time);
        if (!groups.has(occurredAt)) {
          groups.set(occurredAt, { date, time: item.time, occurredAt, facts: [], narrative: [] });
        }
        return groups.get(occurredAt);
      }

      for (const fact of entry.facts) {
        groupAt(fact).facts.push(fact);
      }
      const narrativeEvents = entry.narrativeEvents ?? (entry.narrative ?? []).map((text) => ({text, time: entry.time, date: entry.date}));
      for (const narrative of narrativeEvents) {
        groupAt(narrative).narrative.push(narrative.text);
      }

      for (const group of groups.values()) {
        const { facts, narrative, occurredAt } = group;
        const [first] = facts;
        const intervention = facts.find((fact) => fact.kind === 'intervention');
        let title = first?.text ?? narrative[0];
        if (entry.kind === 'update' && first && intervention && first !== intervention) {
          const topic = first.text.replace(/ after (?:a |the )?phone call$/i, '');
          const action = intervention.text.charAt(0).toLowerCase() + intervention.text.slice(1);
          title = `${topic} · ${action}`;
        }
        if (title.length > 124) title = `${title.slice(0, 121).trimEnd()}…`;
        if (entry.kind === 'starting') title = 'Starting assessment';
        if (entry.kind === 'reassessment') title = 'Reassessment confirmed';
        events.push({
          ...group,
          id: `${entry.id}-${occurredAt}`,
          entryId: entry.id,
          title,
          kind: entry.kind,
          verbatim: Boolean(entry.verbatim),
          enteredAt: entry.enteredAt ?? null,
          template: entry.template ?? 'general',
          followUp: entry.followUp ?? null,
          followUpTo: entry.followUpTo ?? null,
          source: entry.source ?? null,
        });
      }
    }

    return events.sort(compareOccurred);
  }

  function requiresAnxiety(entry) {
    return entry?.followUp?.key ? entry.followUp.key === "anxiety" : Boolean(entry?.facts?.some(fact => fact.key === "anxiety"));
  }

  function hasAnxiety(facts) {
    return facts.some(fact => fact.key === "anxiety" && /^(?:[0-9]|10)\/10$/.test(fact.value));
  }

  function openFollowUps(entries) {
    const events = timeline(entries);
    const followUps = [];
    for (const entry of entries.filter((item) => item.followUp)) {
      const recorded = events.filter((event) => event.entryId === entry.id);
      const origin = recorded.find((event) => event.facts.some((fact) => fact.kind === 'intervention')) ?? recorded[0];
      if (!origin) continue;
      const answered = events.some((event) => event.entryId !== entry.id && event.followUpTo === entry.id &&
        compareOccurred(event, origin) >= 0 && (!requiresAnxiety(entry) || hasAnxiety(event.facts)));
      if (!answered) {
        const { entryId, title, time, date, occurredAt } = origin;
        followUps.push({
          entryId, title, time, date, occurredAt,
          dueAt: entry.followUp.dueAt ?? null,
          owner: entry.followUp.owner || 'Assigned nurse',
        });
      }
    }
    return followUps.sort(compareFollowUpDue);
  }

  function followUpTiming(dueAt, now = globalThis.ShiftStore?.now?.() ?? new Date()) {
    const due = dueAt ? new Date(dueAt).valueOf() : NaN;
    if (!Number.isFinite(due)) return 'Time not set';
    return due < new Date(now).valueOf() ? 'Overdue' : 'Due';
  }

  function compareFollowUpDue(left, right) {
    const due = item => item.dueAt && Number.isFinite(new Date(item.dueAt).valueOf())
      ? new Date(item.dueAt).valueOf() : Infinity;
    const a = due(left), b = due(right);
    return a === b ? String(left.occurredAt || '').localeCompare(String(right.occurredAt || '')) : a - b;
  }

  function latestResponse(entries) {
    return timeline(entries).findLast((event) =>
      event.followUpTo || event.facts.some((fact) => fact.kind === 'response' || fact.kind === 'reassessment')
    ) ?? null;
  }

  function narrativeForDisplay(text, date, time) {
    // Source narrative remains untouched in the entry. Canonical notes already
    // contain occurrence prefixes when reopened for correction; render each once.
    let result = String(text ?? '');
    while (result) {
      let body = result.trimStart();
      const writtenDate = leadingDate.exec(body);
      if (writtenDate) {
        if (normalizeDate(writtenDate[1]) !== date) break;
        body = body.slice(writtenDate[0].length);
      }
      const writtenTime = leadingTime.exec(body);
      if (!writtenTime || normalizeTime(writtenTime[1]) !== time) break;
      body = body.slice(writtenTime[0].length);
      if (!body.trim()) break;
      result = body;
    }
    return result.trimStart();
  }

  function noteLines(facts) {
    const lines = [];
    let lastGroup = null;
    for (const fact of facts) {
      const part = fact.noteClause;
      const text = part ? part.lead + fact.text + part.tail : fact.text;
      if (part && lastGroup === part.group) lines[lines.length - 1] += text;
      else lines.push(text);
      lastGroup = part?.group;
    }
    return lines.map(line => line.trim()).filter(Boolean);
  }

  function shiftNote(entries) {
    return timeline(entries)
      .map(({ time, date, facts, narrative, verbatim }) => {
        if (verbatim && narrative.length) return `${date ? date + ' ' : ''}${time}: ${narrative.join('\n')}`;
        const lines = noteLines(facts).map(text => /[.!?]["”]?$/.test(text) ? text : text + '.');
        const displays = narrative.map(text => narrativeForDisplay(text, date, time));
        const currentHeader = lines.length ? displays.find(display =>
          quill?.sectionHeading?.(display.split('\n')[0])?.status === "current") : null;
        const firstLine = currentHeader?.split('\n')[0];
        let body = (firstLine ? firstLine + '\n' : '') + lines.join(' ');
        for (const display of displays) {
          if (display === firstLine) continue;
          const section = quill?.sectionHeading?.(display.split('\n')[0]);
          body += (body ? section ? '\n' : ' ' : '') + display;
        }
        return `${date ? date + ' ' : ''}${time}: ${body}`;
      })
      .join('\n\n');
  }

  function documentation(entries) {
    const events = timeline(entries);
    return destinations.map(({ id, label }) => ({
      id,
      label,
      detail: id === 'care-plan' ? 'Goal: Patient uses a coping strategy for anxiety.' : '',
      lines: events.flatMap(({ time, date, facts, narrative, verbatim }) => {
        const lines = verbatim && id === "shift-note" ? [] : noteLines(facts.filter(fact => fact.destinations.includes(id)));
        if (id === 'shift-note') lines.push(...narrative.map(text => narrativeForDisplay(text, date, time)));
        return lines.map((text) => `${date ? date + ' ' : ''}${formatTime(time)} · ${text}`);
      }),
    }));
  }

  globalThis.SecureScribeEngine = {
    startingFields,
    examples,
    templates,
    destinations,
    interpret,
    checksFor,
    detectedFamilies,
    needsReassessment,
    correctFacts,
    makeStartingEntry,
    baselineReference,
    compareBaseline,
    makeUpdateEntry,
    makeReassessmentEntry,
    latestFindings,
    latestResponse,
    openFollowUps,
    requiresAnxiety,
    hasAnxiety,
    followUpTiming,
    compareFollowUpDue,
    timeline,
    narrativeForDisplay,
    documentation,
    shiftNote,
    formatTime,
  };
})();
