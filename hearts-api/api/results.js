// Totals for /sliceoflife?results. Anonymous: counts only, no voter IDs.
//   GET /api/results -> { voters, files: { file: { hearts, leads } }, closed }
import { closed, cors, setup, sql } from "../lib/db.js";

export default async function handler(req, res) {
  if (cors(req, res, "GET, OPTIONS")) return;
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  try {
    await setup();
    const hearts = await sql`select file, count(*)::int as n from hearts group by file`;
    const leads = await sql`select file, count(*)::int as n from leads group by file`;
    const [{ voters }] = await sql`select count(distinct voter)::int as voters from hearts`;
    const files = {};
    for (const r of hearts) files[r.file] = { hearts: r.n, leads: 0 };
    for (const r of leads) (files[r.file] ??= { hearts: 0, leads: 0 }).leads = r.n;
    return res.status(200).json({ voters, files, closed });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "server" });
  }
}
