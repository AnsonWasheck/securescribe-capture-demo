# SecureScribe capture demo

[Open the interactive demo](https://ansonwasheck.github.io/securescribe-capture-demo/).

Start with **Maya Rivera → Start intake** to document an admission. Choose **Evan Brooks → Document care** to reassess a patient with a saved baseline. Both encounters show the patient card above the recording and transcript. The right panel holds the intake requirements or the patient's baseline comparison.

Maya’s intake asks whether she consents to recording. Her choice is saved in this browser tab. **Yes** opens silent capture with the Remotion waveform from the SecureScribe homepage. **No** opens manual documentation. Later visits use the stored choice. Evan and Nina’s sample charts already include recording consent.

In capture, choose **Start recording** to begin the scripted conversation. **Skip to end** completes it. Open **Full transcript** to edit the words. The intake checklist groups its 38 requirements into five sections, each with a completion count.

Save Maya's completed intake to establish her baseline. The next **Document care** visit compares new observations with that baseline. In a reassessment, hover over a captured finding to see its source or select it to edit the transcript.

Refresh any demo screen to start Quill’s conversation over. Saved patient notes and confirmed snapshot additions stay in the chart. **Reset demo** on the worklist starts the entire demo over.

## Run locally

Use Node.js 22.12 or newer. From the demo folder, run:

```sh
node serve.mjs
```

Open the [local worklist](http://127.0.0.1:4173/). To use another port, run `node serve.mjs 4180`. For static hosting, run `node build.mjs` and serve the generated `dist/` directory. All fonts, icons and fictional patient scenarios are included. Changes stay in the browser's demo session.

## Publish demo updates

Push each finished demo update to `main` in [securescribe-capture-demo](https://github.com/AnsonWasheck/securescribe-capture-demo). The **Publish demo** workflow deploys it to GitHub Pages. Verify the updated interaction on the live demo before sharing its link.
