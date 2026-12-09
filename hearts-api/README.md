# Hearts API for /sliceoflife

The page `/sliceoflife?pick` lets a visitor heart photos and star one lead photo. `/sliceoflife?results` shows the totals. This folder is the small API behind them (issue #165). GitHub Pages does not run it: it is deployed to Vercel as the project `sliceoflife-hearts` (team pvlk, Hobby) at https://sliceoflife-hearts.vercel.app. Its database is a free Neon Postgres (resource `sliceoflife-hearts`, region pdx1), connected through the Vercel Marketplace, which sets `DATABASE_URL`.

## Endpoints

- `GET /api/hearts?voter=ID`: one visitor's picks, `{ hearts: [file], lead, closed }`.
- `POST /api/hearts` with `{ voter, file, action }`, where `action` is `heart`, `unheart`, `lead` or `unlead`: changes the picks and returns them. A lead also hearts its photo. Un-hearting the lead photo also removes the lead. A visitor has at most one lead.
- `GET /api/results`: totals, `{ voters, files: { file: { hearts, leads } }, closed }`. Counts only, no voter IDs.

A voter is a random ID that the browser makes and keeps in localStorage. A file is the tile's file name (`167.jpg`, `race-2026.mp4`), so the votes stay correct when tiles are added or removed. Only bushuyeu.com and a local preview (`localhost:8000`) may call the API (CORS). The tables are made on first use.

## Deploy

```sh
cd hearts-api
vercel link --yes --project sliceoflife-hearts   # once per checkout
vercel deploy --prod --yes
```

## Close the vote

Add `VOTE_CLOSED=1` to the production environment, then deploy again. The page then hides the buttons and says the vote is closed. `?results` keeps working.

```sh
printf 1 | vercel env add VOTE_CLOSED production
vercel deploy --prod --yes
```

## Delete all votes

Pull the database URL to a temporary file, run `truncate hearts, leads` against it, then delete the file.
