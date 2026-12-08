# SEQ//LAB

Guided computer science projects drawn from real MRI department work — for a
technologist learning to build software. Nine projects from first script to a
Django app, each broken into steps with code, a checkpoint, and a saved
completion state.

No build step, no dependencies, no accounts. Plain HTML, CSS and JavaScript,
ready to publish with GitHub Pages.

## Run it locally

```bash
python3 -m http.server 3000
```

Then open <http://localhost:3000>. (Any static server works; `file://` also
loads, but a server matches GitHub Pages more closely.)

## Publish to GitHub Pages

1. Create a repository and push these files to `main`.
2. On GitHub: **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select branch `main` and folder `/ (root)`, then **Save**.
5. The site appears at `https://<username>.github.io/<repo>/` in a minute or two.

Everything is relative-path linked, so it works from a project subpath without
configuration. `.nojekyll` stops GitHub from running Jekyll over the folder.

## What's inside

| Path | Purpose |
| --- | --- |
| `index.html` | Home: hero, level filters, search, project roadmap |
| `project.html` | Walkthrough view (`project.html?id=<project-id>`) |
| `assets/css/style.css` | All styling — dark imaging-console theme |
| `assets/js/data-beginner.js` | 3 beginner projects |
| `assets/js/data-intermediate.js` | 3 intermediate projects |
| `assets/js/data-advanced.js` | 2 advanced + 1 expert project |
| `assets/js/common.js` | Project ordering, progress storage, escaping, highlighting |
| `assets/js/app.js` | Home page rendering |
| `assets/js/project.js` | Step navigation, checkpoints, copy buttons |

Progress is stored in `localStorage` under `seqlab.progress.v1`, as
`{ projectId: { done: [step numbers] } }`. Nothing leaves the browser.

## The projects

Beginner
1. **DICOM Series Sorter** — read headers with pydicom, group instances, copy into readable folders.
2. **Protocol Parameter Calculator** — scan time, voxel volume and self-tests in pure Python.
3. **Scanner Queue Simulator** — FIFO vs urgent-first scheduling with `deque` and `heapq`.

Intermediate
4. **Exam Log Database** — SQLite schema, CSV loading, joins, window functions, indexes.
5. **K-Space Filter Lab** — FFT a synthetic slice, mask k-space, measure noise and detail.
6. **Protocol Audit Tool** — dataclasses, JSON rules, pytest, CLI exit codes.

Advanced
7. **Django Scanner Scheduler** — models, admin, overlapping-slot validation, tests.
8. **Recon Service and Viewer** — FastAPI PNG endpoint plus a canvas window/level viewer.

Expert
9. **Bloch Equation Spin Simulator** — relaxation, RF pulses, spoiled GRE, Ernst angle.

## Adding a project

Append to any `assets/js/data-*.js` file:

```js
window.MRI_PROJECTS = window.MRI_PROJECTS || [];
window.MRI_PROJECTS.push({
  id: "my-project",                 // unique, used in the URL
  title: "My Project",
  level: "Beginner",                // Beginner | Intermediate | Advanced | Expert
  track: "Python",
  minutes: 45,
  tagline: "One sentence pitch.",
  mriAngle: "Why this matters in an MRI department.",
  outcome: "What the reader has when they finish.",
  topics: ["File I/O", "Testing"],
  prereqs: ["Python basics"],
  steps: [
    {
      title: "Step title",
      goal: "What this step accomplishes.",
      concepts: ["concept one", "concept two"],
      instructions: ["Short paragraph. Inline `code` and **bold** work."],
      code: String.raw`print("hello")`,
      language: "python",           // python | sql | javascript | html | bash | text
      check: "What the reader should see.",
      hint: "One nudge if they get stuck."
    }
  ],
  extensions: ["A harder version to try next."]
});
```

Use `String.raw` template literals for `code` so backslashes in regexes and
f-strings survive. Avoid backticks and `${` inside snippets.

## Notes on accuracy

MRIs are clinical equipment. The projects here are software exercises: sample
data is synthetic, protocol numbers are illustrative, and nothing is a clinical
recommendation. The DICOM project uses real header fields and pydicom; it does
not claim filenames encode series numbers.

## License

Do what you like with it. Attribution appreciated but not required.
