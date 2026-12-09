// One visitor's picks on /sliceoflife?pick.
//   GET  /api/hearts?voter=ID                      -> { hearts: [file], lead: file|null, closed }
//   POST /api/hearts {voter, file, action}         -> the same, after the change
// action: heart | unheart | lead | unlead. A lead (the star) also hearts its photo; un-hearting the
// lead photo also removes the star. Each voter has at most one lead: a new one replaces the old.
import { closed, cors, FILE, MAX_HEARTS, setup, sql, state, VOTER } from "../lib/db.js";

const ACTIONS = new Set(["heart", "unheart", "lead", "unlead"]);

export default async function handler(req, res) {
  if (cors(req, res, "GET, POST, OPTIONS")) return;
  try {
    await setup();
    if (req.method === "GET") {
      const voter = String(req.query.voter ?? "");
      if (!VOTER.test(voter)) return res.status(400).json({ error: "bad voter" });
      return res.status(200).json(await state(voter));
    }
    if (req.method !== "POST") return res.status(405).json({ error: "method" });

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body ?? {};
    const voter = String(body.voter ?? ""), file = String(body.file ?? ""), action = String(body.action ?? "");
    if (!VOTER.test(voter) || !FILE.test(file) || !ACTIONS.has(action)) return res.status(400).json({ error: "bad request" });
    if (closed) return res.status(403).json({ error: "closed", ...(await state(voter)) });

    if (action === "heart" || action === "lead") {
      const [{ n }] = await sql`select count(*)::int as n from hearts where voter = ${voter}`;
      if (n >= MAX_HEARTS) return res.status(429).json({ error: "too many" });
    }
    if (action === "heart") {
      await sql`insert into hearts (voter, file) values (${voter}, ${file}) on conflict do nothing`;
    } else if (action === "unheart") {
      await sql.transaction([
        sql`delete from hearts where voter = ${voter} and file = ${file}`,
        sql`delete from leads where voter = ${voter} and file = ${file}`,
      ]);
    } else if (action === "lead") {
      await sql.transaction([
        sql`insert into hearts (voter, file) values (${voter}, ${file}) on conflict do nothing`,
        sql`insert into leads (voter, file) values (${voter}, ${file})
            on conflict (voter) do update set file = excluded.file, at = now()`,
      ]);
    } else {
      await sql`delete from leads where voter = ${voter} and file = ${file}`;
    }
    return res.status(200).json(await state(voter));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "server" });
  }
}
