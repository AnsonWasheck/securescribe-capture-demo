# SecureScribe V2 | A two-minute shift handoff

[Open a fresh demo](https://ansonwasheck.github.io/securescribe-demo-v2/) · [Discuss a unit pilot](https://securescribe.health/pilot)

**Document once. See what changed. Know what still needs attention.**

Share the worklist at normal browser zoom. Let the director know the patients, recording, clock and chart connection are simulated. Use only fictional details. The demo never turns on the microphone. Open a fresh link or use **Reset demo** before each call.

## Optional side-by-side chart demonstration

Before sharing, choose **Open Chartside** in the worklist header. Place SecureScribe on the left and Chartside on the right. Share the screen containing both windows in Zoom and keep unrelated content off that screen. If the browser blocks the popup, the sample EHR drawer is still available after approval.

1. Point out the 5:45 AM baseline of 4/10 in both windows. The right-hand chart has no new value yet.
2. Start Evan’s reassessment. Choose **Document manually** while the waveform is moving. Type “Mood is anxious.” The recording continues. The typed observation and the conversation will appear in one draft.
3. Pause at **Review note**. Point out that the chart still shows the earlier entry. Add sample care and select **Plan reassessment**.
4. Click **Approve and save** once. Chartside shows the new nursing note and the 7/10 assessment at 6:45, the approval at 6:48, and the follow-up at 7:15. The director can see the result without the nurse switching windows or entering it twice.

Describe this as a simulation of one possible handoff to a chart. The nurse approves inside this demo. In an actual deployment, where a nurse reviews, signs and files the documentation would depend on the receiving system and facility workflow.

## Presenter notes

| Time | Show | Say |
| --- | --- | --- |
| 0–15 sec | Evan’s amber task | “It’s 6:45. One nurse is covering three patients. Evan’s anxiety reassessment is due before handoff.” |
| 15–35 sec | **Start reassessment**. Let the waveform run. | “Evan prefers a written outline. That’s right here while the nurse talks with him.” |
| 35–50 sec | Select **7/10** to highlight the exact words. | “His baseline was four. Today he says seven. The nurse can check the source. Anything they didn’t reassess stays open.” |
| 50–70 sec | **Review note**. Pause at the two open circles. | “Evan asked for company on a walk. Did the walk happen? We don’t know. The nurse can see what still needs documenting before finishing the note.” |
| 70–85 sec | **Add sample care provided**, then **Plan reassessment**. | “In this example the nurse gave him a written plan. He said it felt more manageable. The nurse chooses to check again at 7:15.” |
| 85–100 sec | **Approve and save**, then **View sample EHR chart**. Close with Escape. | “Here’s how that same reviewed entry could appear in a chart. This preview has no live connection.” |
| 100–115 sec | **Review handoff**. Point to the change, response and next check. | “The day nurse can see what changed, what helped and when to follow up. The request for company is still a request.” |
| 115–120 sec | **Mark reviewed**. Pause for the director’s answer. | “Which part of your nurses’ current documentation workflow would you want to test first?” |

If the director is interested, agree on a pilot-scoping conversation. **Discuss a unit pilot** opens the inquiry page. **Copy demo link** gives them a fresh scenario with no session data in the URL.

## Independent walkthrough

Let the prospect use the clean link without coaching. The seven primary actions are **Start reassessment** → **Review note** → **Add sample care provided** → **Plan reassessment** → **Approve and save** → **Review handoff** → **Mark reviewed**. Source inspection, skipping playback and previewing the chart are optional.

Observe whether they identify the first action in five seconds and finish in about 90 seconds. Both are design targets. Ask what they would change before trying this with their nurses.

## If the director asks

- **Interrupted mid-note?** Pause, go back to the worklist and select Nina. Return to Evan and resume. Drafts are local to the current browser session.
- **Patient declines recording?** Start Maya’s intake and choose **No**. Use the admission sample to explore all 38 items. Recording consent stays with that fictional patient. After approval, use **Start another note** to document again. With consent, **Simulated capture** and **Document manually** open the same workspace. A refusal leaves only typing available.
- **What if the transcript is wrong?** Change “Seven” to “Five” in Evan’s transcript and check the finding before approval. An approved note can be corrected from the timeline.
- **What about the next shift?** Open Evan’s 7:15 task from handoff. A second linked assessment closes that task and keeps the earlier history.
- **What else can nurses try?** Ask Quill what helps Evan, view Nina’s previous notes or select Nina’s manual medication-refusal example. Manual samples start only on request.
- **Can we integrate with our EHR?** This is a generic preview. Ask which fields, approvals and destinations a pilot would need. Integration, governance, security and clinical validation require separate evaluation.

## Track outcomes manually

Use a private tally outside the demo. Keep this public guide blank. Record only anonymous categories. Do not collect clinical text, patient information, names, contact details or session contents.

| Demo number | Qualified? | Pilot discussion agreed? | Independent completion | First action within 5 sec? | Within 90 sec? | Most useful feature | Remaining objection category |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | Yes / No | Yes / No / Pending | Yes / No / Unobserved | Yes / No / Unknown | Yes / No / Unknown | — | — |

**Pilot conversation rate** = qualified demonstrations with an agreed pilot-scoping conversation ÷ all qualified demonstrations. Count each qualified demonstration once. A click on the inquiry button does not establish agreement.

## Background for the presenter

These findings informed the design. None measures SecureScribe performance or predicts pilot conversion.

- [AONL nurse leader survey, page 3](https://www.aonl.org/system/files/media/file/2026/03/AONL-Insight-8x11-Brochure_Digital_Reading_Version.pdf#page=3) reports staffing as the top challenge for 51% of 1,019 responding nurse leaders.
- [AHRQ hospital database appendix, page 47](https://www.ahrq.gov/sites/default/files/wysiwyg/sops/databases/hospital/2024-hospital-database-report-appendix.pdf#page=47) gives psychiatric and behavioral health units 53% positive responses for staffing and work pace and 61% for handoffs.
- [Gehri and colleagues](https://doi.org/10.1111/jpm.12978) report that 21.3% of respondents to the relevant question frequently left symptom-focused assessments undone.
- [Pérez-Toribio and colleagues](https://onlinelibrary.wiley.com/doi/10.1155/2024/7392388) found both intervention and response in 17.1% of the 1,198 psychiatric nursing notes describing patient experiences.
- [National Council for Mental Wellbeing, page 20](https://www.thenationalcouncil.org/wp-content/uploads/2023/04/Workforce-Shortage-Survey-Results-1.pdf#page=20) reports that 68% of surveyed staff balancing care and administrative work said those duties took time from patients.
- [HHS electronic records data](https://healthit.gov/data/data-briefs/electronic-health-record-adoption-and-exchange-capabilities-among-substance-use-and-mental-health-treatment-facilities-2024/) found 68% of surveyed facilities used electronic records exclusively and 25% used hybrid records.
- Vendor studies informed the ungated format. [Walnut](https://www.walnut.io/blog/product-demos/interactive-demos-conversion-rates-b2b-2026-data/) reports a median 86 seconds and six screens for shared links. [Storylane](https://www.storylane.io/blog/should-you-gate-your-interactive-demos) reports 19.4% engagement for ungated demos and 9.2% with upfront gating.
