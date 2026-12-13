# SecureScribe | Demo V2

**Document once. See what changed. Know what still needs attention.**

[Open V2](https://ansonwasheck.github.io/securescribe-demo-v2/) · [Two-minute Zoom guide](PRESENTER.md) · [Original demo](https://ansonwasheck.github.io/securescribe-capture-demo/)

This interactive concept uses fictional patients. Do not enter real patient or personal information. It uses scripted dialogue, local text-matching rules and simulated shift times. It has no microphone access, transcription service, analytics or EHR integration. It cannot establish that a clinical assessment occurred or validate clinical decisions.

## Try it

Open Evan Brooks, start the reassessment and let the simulated capture finish. Select the new anxiety value to check its source. Review the draft, add the example care if desired, and decide whether to plan a follow-up. Approve the note, preview the chart, then review the handoff. The pilot inquiry link opens the SecureScribe website in a separate tab.

Maya demonstrates recording consent and the full intake. Nina has history and a general manual note with a medication-refusal sample. Try a different patient midway through a note, then return to resume the draft. Use **Reset demo** to restore the initial shift.

## Show both sides of approval

Choose **Open Chartside** before the reassessment to place a simulated inpatient chart beside SecureScribe. A same-origin browser channel pairs the second window with this session. The chart follows patient selection, approved notes and corrections, including after a page transition. It has no write controls. The worklist’s sample chart drawer remains available without opening another window.

New typed notes open directly in encounter capture. **Document manually** expands a separate text area under the waveform and leaves playback running. The timeline preserves the transcript and nurse’s original observations separately. A recording refusal removes the recording controls. **Start another note** follows every approval and keeps existing follow-ups intact. The previous editor remains available for legacy drafts and corrections.

## Run and test

Use Node.js 22.12 or later. Run `node serve.mjs 4180` and open [the local worklist](http://127.0.0.1:4180/). Restart that server after changing source files. The static build alone is `node build.mjs`. It has no runtime package dependencies.

For browser checks, make Playwright and Chromium available in a development environment. Run the following in another shell while the server is running.

```sh
node --test tests/*.test.mjs
node tests/walkthrough.cjs
node tests/encounters.cjs
node tests/combined.cjs
node tests/followup.cjs
node tests/presentation.cjs
```

The browser checks accept a local Chromium executable in `CHROMIUM_PATH` and a site URL with a trailing slash in `DEMO_URL`. Set `PREVIEWS` to a screenshot directory for the walkthrough. The keyboard check includes the full animation. Timing in automation does not measure usability with first-time visitors.

## How the demo works

- `chart/chart-assets/shift-store.js` keeps each patient’s entries, recording decision and independent drafts in V2-only session storage. A shared root link starts a fresh shift. Internal routes retain patient and task identity. Reloading a capture restores it paused.
- `recognition.js` in the chart assets supplies the same local language rules to the capture and manual editors. Unsupported wording stays visible. Confirmation is required for recognized safety wording. The checks only cover example phrases.
- `encounter.js`, `chart-actions.js` and `chart-capture.js` build the source-linked draft and save the approved entry. The worklist, chart drawer and handoff read that entry. A follow-up links to its originating entry. Correcting a note keeps its ID and invalidates a stale review.
- Daily times are scripted. The event starts at 6:45 AM, the first approval advances the clock to 6:48 AM and the handoff opens at 7:00 AM. Opening the 7:15 AM follow-up simulates moving to that encounter.

## Publish V2 independently

The source branch is [codex/securescribe-demo-v2](https://github.com/AnsonWasheck/securescribe-capture-demo/tree/codex/securescribe-demo-v2). The [separate Pages repository](https://github.com/AnsonWasheck/securescribe-demo-v2) serves generated files at its root from its own `main` branch.

1. Build and test a clean checkout of the V2 source branch.
2. In a separate clone of the V2 Pages repository, replace its generated files with the contents of `dist/`, including `.nojekyll`. Inspect the staged diff and confirm the remote is `AnsonWasheck/securescribe-demo-v2`.
3. Commit and push that output. Verify the published assets and run the walkthrough at the live URL.

The source repository’s existing workflow publishes V1. Leave its `main` branch, Pages settings and workflow alone. Manually dispatching that workflow can overwrite V1.
