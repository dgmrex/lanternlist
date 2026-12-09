# Lanternlist

Find tabletop RPG cons near you, what the trip costs, and the signup dates that are actually posted.

Lanternlist is a static site. It reads `data/cons.json` and `data/deadlines.json` in the browser. There is no server. GitHub Pages can host it as-is.

Convention listings come from [Basecon](https://basecon.io). The footer credits Basecon and links there. Basecon allows that free use and asks that the file be fetched only a few times a day.

## Preview locally

From this folder:

```bash
python3 -m http.server
```

Open `http://127.0.0.1:8000`. Opening `index.html` as a file does not load the data, because browsers block `fetch` on `file://` pages.

## Deploy on GitHub Pages

1. Push this repository to GitHub as a public repo named `lanternlist` under the account that should host it.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Choose branch `main` and folder **`/ (root)`**. Save.
5. When the deploy finishes, the site is at `https://dgmrex.github.io/lanternlist/`.
6. `og:url`, `og:image`, and `twitter:image` in `index.html` already use that absolute image URL: `https://dgmrex.github.io/lanternlist/assets/og.png`.

A file named `.nojekyll` is included so Pages serves every file as-is.

## Payments, the contact form, and visit counts

The planner works with all three left unset.

### PAYMENT_LINK

In `js/config.js`, set `PAYMENT_LINK` to your Stripe Payment Link (`https://buy.stripe.com/...`). Until then the feature button does not go anywhere, and the page says payments are off.

`FEATURED_SLUGS` is the list of con slugs that paid for the slot at the top of the list, in the order they should appear. Leave it empty until someone pays. Those cards are labeled **Featured**. The empty slot is labeled **Featured** and says the spot is open, so it is never presented as a convention.

### FORM_EMAIL

In `js/config.js`, set `FORM_EMAIL` to the inbox that should receive notes. The form posts to [FormSubmit](https://formsubmit.co/). The first submission makes FormSubmit email that inbox a confirmation link. Notes are not delivered until that link is confirmed. Leave `FORM_EMAIL` as `""` and the send button stays off.

### GoatCounter

At the bottom of `index.html`, just before `</body>`, a comment holds a GoatCounter script tag. Replace the comment with the script from your GoatCounter dashboard. While it stays commented out, the page does not load analytics.

## Refresh the convention list

`data/cons.json` is upcoming conventions whose Basecon listing includes role-playing games (`rpg`). Past conventions are left out. Street addresses are not stored.

Refresh it by hand:

```bash
python3 scripts/update.py
```

That downloads `https://basecon.io/api/cons.json` and rewrites `data/cons.json` only when the filtered list changed. Pass `--input some.json` to rebuild from a file you already have, or `--today YYYY-MM-DD` to pin the cutoff.

`.github/workflows/update-cons.yml` runs the script once a day and commits `data/cons.json` when it changes. On GitHub, turn Actions on for the repository. Scheduled workflows run from the default branch, so this file has to be on `main`. The workflow uses the default `GITHUB_TOKEN` and needs permission to push.

The script never writes deadline dates.

## Cities and distance

The city box suggests places from `data/cities.json`. Coordinates are from [GeoNames](https://www.geonames.org/) populated places in the United States and Canada, used under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The file keeps places of about 20,000 people or more, plus smaller towns that host a convention in this list. **Use my location** asks the browser for a position and sorts from there. Distances are straight-line miles. A radius of 50, 150, or 300 miles hides cons farther away. Anywhere keeps the distance sort and shows every con.

## Party plans

On a con page, **Plan with my group** puts the con, the cost inputs, and the checklist into the page's URL hash (`#party=`). There is no account and no server. Someone who opens the link sees that plan. Checking a box rewrites only the link in their browser. **Make your own plan** clears the checklist so they can share a different copy.

## Deadlines

`data/deadlines.json` is edited by hand. Add a row only when a public page states the date. Do not guess.

Each entry has:

- `con_id`: the con's `slug` from `data/cons.json`
- `type`: `badge_registration`, `hotel`, `gm_submission`, or `event_registration`
- `date`: `YYYY-MM-DD` from the source
- `label`: what the source says happens that day
- `source_url`: the page you checked
- `verified`: `true` only after that check

A deadline with no source URL is ignored by the page.

## My cons, sharing, and calendars

Saving a con stores its slug in this browser (`localStorage` key `lanternlist.savedCons`). **Share plan** copies a link with `?plan=` and those slugs. Opening the link shows the same cons. If this browser already had a different list, the shared plan is shown without replacing the saved list until **Keep this plan on this device** is clicked.

**Add to calendar** downloads an `.ics` file for one con or one deadline. **Download plan (.ics)** bundles the saved cons that have announced dates, plus their sourced deadlines. Cons without an announced start date do not get a calendar file.

## Checks

```bash
python3 scripts/test_update.py
node scripts/test_ics.mjs
```

## Fonts

Fraunces and Outfit are in `assets/fonts/` under the SIL Open Font License. The license text is in `Fraunces-OFL.txt` and `Outfit-OFL.txt` beside the files.
