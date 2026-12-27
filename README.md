# Set Ledger

A JP, Fortitude, and DC training companion. Open `index.html` in a browser. The app has no dependencies, accounts, or backend.

## Overload

Enter the load, unit, and reps from your last working set. The unit applies to the number you enter.

- **Straight, Rest-Pause, and Myo-Rep Match** default to 8-12, 11-15, and 10-15 reps. You can edit the range. Below the ceiling, keep the load and add a rep. At the ceiling, add 10%, round to the nearest 5 lb or 2.5 kg, and restart at the low end of the range.
- **Muscle Round 6x4** uses 24 total reps as the ceiling and as the target after a load increase.
- **DC Stretch** builds to 60 seconds, then 90. After 90 seconds, add 5 lb or 2.5 kg and return to 60 seconds.
- **Feeder ramp** uses 50% × 6, 70% × 3, and 85% × 1 of the next working load. Loads round to the same plate increments, with ties rounded up.

## DC Timer

Pick 60 or 90 seconds and press **Start timer**. You have five seconds to get in position. A tone starts the hold and two chimes end it. Use **Reset** to cancel.

## Zig-Zag

Edit the Anterior and Posterior samples or add exercises. Use **Pair** to group a row with the one above it. The arrows move exercises between positions. Changes save in this browser. Use **Copy Markdown** for Discord, **CSV** for a spreadsheet, or **JSON** for a copy of the routine data. Clearing browser data removes the local routine.

## Test and publish

```sh
node --test tests/engine.test.mjs
```

- **GitHub Pages.** Push `main`, then set **Settings → Pages → Source** to **Deploy from a branch**. Select `main` and `/ (root)`. [GitHub Pages docs](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- **Vercel.** Import the repository with the **Other** preset. Enable **Build Command** override and leave it blank. The preset serves the repository root. [Vercel docs](https://vercel.com/docs/builds#skipping-the-build-step)
