// Local demo rules only. Keep each result tied to an exact span of the nurse's
// input. Unrecognized language stays in the note and never implies a finding.
(() => {
  "use strict";

  const labels = {
    anxiety: "Anxiety", behavior: "Behavior", mood: "Mood", orientation: "Orientation",
    sleep: "Sleep", coping: "Intervention", response: "Response", refusal: "Medication declined",
    action: "Action taken", prn: "As-needed medication", reason: "Patient-stated reason", change: "Observed change",
  };
  const digits = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const rating = new RegExp(String.raw`\b(${digits.join("|")}|10|[0-9])\s*(?:\/\s*|(?:out\s+)?of\s+)(?:10|ten)\b`, "gi");
  const anxietyLead = /\banxiety(?:\s+(?:has|is|was|now|rated|level|at|a|as|down|up|to|increased|decreased|currently|about|of|score)){0,6}\s*[:=]?\s*$/i;
  const uncertain = /\b(?:unclear|unsure|uncertain|unknown|maybe|possibly|probably|might|perhaps|approximately|unconfirmed|not sure|cannot rate|unable to rate|declined to rate|in error|correction|corrected|or|between|versus|vs)\b|\d\s*[-–—]\s*\d/i;
  const negative = /\b(?:no|not|denies|denied|never|without|wasn['’]t|isn['’]t|doesn['’]t|didn['’]t)\b/i;
  const historical = /\b(?:yesterday|baseline|previously|histor(?:y|ical)|last week|last shift|prior shift|earlier|usually)\b/i;
  const safetyWords = /\b(?:suicid\w*|homicid\w*|self[\s-]*(?:harm\w*|injur\w*)|[sh][./ ]?i|c-?ssrs|avh|elopement|hallucinat\w*|unsafe|safety|wish\w* to die|(?:harm|kill|hurt)(?:ing)? (?:to )?(?:myself|himself|herself|themself|themselves|self|others|someone|anyone)|end (?:my|his|her|their) life)\b/i;
  const asNumber = token => /^\d+$/.test(token) ? Number(token) : digits.indexOf(token.toLowerCase());
  const capitalize = value => value[0].toUpperCase() + value.slice(1);
  const scaleQuestion = /\banxiety\b/i;
  const answerLead = /^(?:about |a |around |it['’]s |i['’]d say |i['’]d put it at )?$/i;
  const action = /\b(?:(?:nurse|rn|staff|i)\s+)?(?:provided|offered|gave|reviewed|guided|coached|led|used)\s+(?:(?:the|a|an|patient|in|through)\s+)*(?:written (?:outline|plan)|(?:guided |paced |deep )?breathing|quiet (?:room|space)|headphones|emotional support|reassurance|grounding|supportive listening)\b|\b(?:guided|paced) breathing(?: exercises)? (?:provided|completed)\b/i;
  const response = /\b(?:plan (?:felt|feels|was|is) more manageable|(?:reports?|reported|felt|feels?|feeling|appears?|appeared|became|seems?) (?:feeling )?(?:much |more |a little more )?(?:settled|calmer|calm|relaxed|comfortable|manageable|better|less anxious|relieved))\b|^(?:patient[- ]reported response|patient response|response|effect)\s*:\s*\S/i;
  const mood = /\bmood\s*(?:[:=]|is|was|as|of|reported as|described as)?\s*["“]?(anxious|sad|depressed|euthymic|happy|worried|calm|irritable|low|angry|hopeful|good|okay|fearful|frustrated|fine|upset)\b|\b(anxious|sad|depressed|euthymic|irritable|low|hopeful) mood\b/i;
  const orientation = /\b(?:(?:alert (?:and|&) )?oriented|a\s*(?:[&+/]\s*)?o|aao)\s*(?:times\s*|[x×]\s*)[0-4]\b|\b(?:alert (?:and|&) )?(?:oriented|disoriented) to (?:person|place|time|situation|self|date)(?:(?:\s*,\s*(?:and )?| and |\s*\/\s*)(?:person|place|time|situation|self|date))*(?: only)?\b/i;
  const behavior = /\b(?:pacing|restless|agitated|tearful|withdrawn|guarded|engaged|fidgeting|calm and cooperative|cooperative and calm|cooperative)\b|\bbehavior\s*(?:[:=]|is|was)?\s*calm\b/i;
  const sleep = /\b(?:(?:poor|good|disrupted|restless|interrupted|limited|broken|shorter|little|less|trouble) sleep(?:ing)?|sleep (?:was |is )?(?:poor|good|disrupted|restless|broken|limited|interrupted)|slept (?:poorly|well|less|badly|(?:about |for )?(?:[0-9]{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (?:hours?|hrs?))|difficulty sleeping|insomnia)\b/i;

  function parse(input) {
    const text = String(input ?? "");
    const facts = [];
    const safety = [];
    const conflicts = new Set();
    let previous = "";

    function add(key, value, evidence, sourceStart, kind = "observation") {
      const existing = facts.find(f => f.key === key);
      if (existing && existing.value.toLowerCase() === value.toLowerCase()) return;
      if (existing && ["anxiety", "mood", "orientation"].includes(key)) conflicts.add(key);
      const destinations = kind === "intervention" || kind === "response"
        ? ["interventions", "shift-note"] : ["assessment", "shift-note"];
      facts.push({
        id: "finding-" + (facts.length + 1), key, label: labels[key], value, text: evidence,
        evidence, sourceEvidence: evidence, sourceStart, sourceEnd: sourceStart + evidence.length,
        kind, destinations, canReassess: false,
      });
    }

    for (const lineMatch of text.matchAll(/[^\r\n]+/g)) {
      const line = lineMatch[0].trim();
      if (!line) continue;
      const reply = /^patient:/i.test(line) && /^nurse:/i.test(previous) &&
        previous.endsWith("?") && scaleQuestion.test(previous.split(/[.!]/).at(-1)) &&
        !/\b(?:pain|depression|sleep|fatigue|discomfort|cravings?|distress|anger)\b/i.test(previous);
      previous = line;
      const content = line.replace(/^(?:patient|nurse|staff|rn):\s*/i, "");
      const start = lineMatch.index + lineMatch[0].indexOf(line) + line.length - content.length;
      for (const sentenceMatch of content.matchAll(/(?:[^.!?;\n]|\.(?=\d))+(?:[.!?;]+[”"]?|$)/g)) {
        const sentence = sentenceMatch[0].trim();
        if (!sentence || /\?[”"]?$/.test(sentence)) continue;
        const isSafety = safetyWords.test(sentence);
        if (isSafety && !safety.includes(sentence)) safety.push(sentence);
        const sentenceOffset = start + sentenceMatch.index + sentenceMatch[0].indexOf(sentence);
        const contextAnswer = reply && sentenceMatch.index === 0;
        const scores = [...sentence.matchAll(rating)];
        const hasAnxiety = contextAnswer || scaleQuestion.test(sentence);
        if (hasAnxiety && scores.length && (scores.length > 1 ||
            /\d\.\d|\d\/10\s*(?:to|[-–—])\s*\d|\b\d\s+to\s+\d|,\s*(?:possibly|unsure|unclear|maybe|or)\b/i.test(sentence))) conflicts.add("anxiety");

        // Bound the scope of negation and safety language. Never turn a risk
        // statement into a diagnosis or a default denial.
        for (const part of sentence.matchAll(/[^,]+/g)) {
          const clause = part[0].trim();
          if (!clause || safetyWords.test(clause) || negative.test(clause) || historical.test(clause)) continue;
          if (uncertain.test(clause)) {
            if (hasAnxiety && scores.length) conflicts.add("anxiety");
            continue;
          }
          const offset = sentenceOffset + part.index + part[0].indexOf(clause);
          const capture = (key, match, value = match[0], kind) =>
            add(key, capitalize(value), match[0], offset + match.index, kind);

          for (const score of clause.matchAll(rating)) {
            const lead = clause.slice(0, score.index);
            const explicit = anxietyLead.exec(lead);
            const answer = contextAnswer && part.index === 0 && answerLead.test(lead);
            if (!explicit && !answer) continue;
            const begin = explicit?.index ?? score.index;
            add("anxiety", asNumber(score[1]) + "/10", clause.slice(begin, score.index + score[0].length), offset + begin);
          }
          const sleepMatch = sleep.exec(clause);
          if (sleepMatch) capture("sleep", sleepMatch);
          const moodMatch = mood.exec(clause);
          if (moodMatch) capture("mood", moodMatch, moodMatch[1] || moodMatch[2]);
          const behaviorMatch = behavior.exec(clause);
          if (behaviorMatch && !(sleepMatch && sleepMatch[0].includes(behaviorMatch[0]))) {
            capture("behavior", behaviorMatch, behaviorMatch[0].replace(/^behavior\W*(?:is |was )?/i, ""));
          }
          const oriented = orientation.exec(sentence);
          if (oriented && oriented.index >= part.index && oriented.index < part.index + part[0].length) {
            add("orientation", capitalize(oriented[0]), oriented[0], sentenceOffset + oriented.index);
          }

          const value = clause.replace(/[.!;]+$/, "");
          if (/\b(?:declined|refused)\b[^.]*\b(?:medications?|meds?|doses?|tablets?|pills?|scheduled|prn|hydroxyzine|sertraline)\b|^medication (?:declined|refused):/i.test(clause)) {
            add("refusal", value, clause, offset, "event");
          } else if (/^(?:patient[- ](?:stated|reported) reason|reason given)\s*:\s*\S/i.test(clause)) {
            add("reason", value, clause, offset, "event");
          } else if (/^(?:observed change|change observed|change in condition)\s*:\s*\S/i.test(clause)) {
            add("change", value, clause, offset, "event");
          } else if (/\b(?:(?:prn|as-needed medication) (?:administered|given)|(?:administered|gave|given) (?:prn|as-needed medication))\b/i.test(clause)) {
            add("prn", value, clause, offset, "intervention");
          } else if (action.test(clause) && !/\b(?:plan to|will|may|consider|declined|refused)\b/i.test(clause)) {
            add("coping", value, clause, offset, "intervention");
          } else if (/^(?:action taken|intervention|provider notified)\s*:\s*\S|\b(?:provider|prescriber|physician) notified\b/i.test(clause)) {
            add("action", value, clause, offset, "intervention");
          }
          if (response.test(clause)) add("response", value, clause, offset, "response");
        }
      }
    }
    return { facts: facts.filter(fact => !conflicts.has(fact.key)), safety, conflict: conflicts.size > 0 };
  }

  globalThis.DemoRecognition = { parse };
})();
