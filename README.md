# Set Ledger

[Live App](https://rillenahan1234.github.io/set-ledger/) · [Progression rules](#progression-rules) · [Run locally](#run-locally)

A browser toolkit for JP, Fortitude and DC training. Log sets, plan your next working set, time a stretch and build paired routines. No account, dependencies or backend.

## Logbook

Pick a saved Zig-Zag exercise or type a new one. Log load and reps, or seconds for a DC Stretch. Use zero load for bodyweight. The Beat Target uses the best comparable set from your most recent earlier training date. When you are logging your first session, it uses the best set already logged that day. Charts track daily peak Epley e1RM and top-set load, with reps for bodyweight and hold time for DC stretches.

**Export Log CSV** downloads the 13 columns in the Companion Workbook's **12-Week Log**. Week 1 starts on your earliest logged date. For longer histories, choose the 12-week period to export. Select the unit you use in the workbook because it has no Unit column. Day and Pair come from matching Zig-Zag slots when available. To keep the workbook's live formulas, paste the exported data from columns A:J below its header starting at **12-Week Log!A8**.

**Backup JSON** saves all your sets. **Restore JSON** adds sets from an earlier backup without duplicating entries that are already saved. Export a backup before clearing browser data or switching devices.

## Overload calculator

Enter your last working set in pounds or kilograms. The calculator shows the next target and three feeder sets based on that target.

For example, **190 lb × 12** at the top of an 8-12 range gives **210 lb × 8**. The feeder sets are **105 lb × 6**, **145 lb × 3** and **180 lb × 1**.

![Set Ledger showing the 190 lb working set, the 210 lb target and all three feeder sets](docs/01-overload-calculator-desktop.png)

## Fortitude zig-zag

Start with the Anterior and Posterior examples. Select **Pair** on the lower exercise to group it with the row above. Use the arrows to reorder exercises.

![A1 and A2 pair the leg press and seated calf raise. B1 and B2 pair the incline press and cable lateral raise. Markdown, CSV and JSON exports are visible.](docs/03-routine-builder-desktop.png)

**Copy Markdown** keeps the pair labels when you paste into Discord. **CSV** exports Block, Position, Exercise and Style for a spreadsheet. **JSON** saves the routine data. Edits stay in this browser. Export a copy before clearing browser data.

## DC stretch timer

Choose **60 sec** or **90 sec** and press **Start timer**. The five-second setup countdown runs before the hold. One tone starts the hold and two chimes end it. Press **Reset** to cancel.

## Progression rules

| Set style | Default target | What changes next |
| --- | --- | --- |
| Straight | 8-12 reps | Add one rep until the top of the range. |
| Rest-Pause | 11-15 total reps | Count all efforts together and add one rep until the ceiling. |
| Myo-Rep Match | 10-15 opening reps | Progress the opening set and match it on later sets. |
| Muscle Round 6x4 | 24 total reps | Add one rep below 24. After a load increase, aim for 24 again. |
| DC Stretch | 60 then 90 seconds | After 90 seconds, add 5 lb or 2.5 kg and return to 60 seconds. |

The first three ranges are editable. At the rep ceiling, the calculator adds 10%, rounds to the nearest 5 lb or 2.5 kg and restarts at the bottom of the range. The feeder ramp uses 50% × 6, 70% × 3 and 85% × 1 of the next load, with the same rounding. Ties round up.

Switching units changes how the app reads the number you entered. It does not convert the load.

## Run locally

Open `index.html` in a browser. No install or build step is required. Run the engine tests with Node.js.

```sh
node --test tests/engine.test.mjs
```

## Publish

- **GitHub Pages.** Push `main`, then set **Settings → Pages → Source** to **Deploy from a branch**. Select `main` and `/ (root)`. [GitHub Pages docs](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel.** Import the repository with the **Other** preset. Enable **Build Command** override and leave it blank. The preset serves the repository root. [Vercel docs](https://vercel.com/docs/builds#skipping-the-build-step)
