// Shared code of the two endpoints: database, CORS, checks.
import { neon } from "@neondatabase/serverless";

export const sql = neon(process.env.DATABASE_URL);

// The vote is open until Pavel closes it: VOTE_CLOSED=1 in the project's environment, then redeploy.
export const closed = process.env.VOTE_CLOSED === "1";

// The tables are made on first use, so a new database needs no setup step.
let ready = null;
export function setup() {
  ready ??= (async () => {
    await sql`create table if not exists hearts (
      voter text not null, file text not null, at timestamptz not null default now(),
      primary key (voter, file))`;
    await sql`create table if not exists leads (
      voter text primary key, file text not null, at timestamptz not null default now())`;
  })().catch((error) => { ready = null; throw error; });
  return ready;
}

// Pages that may call the API: the site, and a local preview of it.
const ORIGINS = new Set([
  "https://bushuyeu.com",
  "https://www.bushuyeu.com",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);

// Returns true when the request is finished (a preflight).
export function cors(req, res, methods) {
  const origin = req.headers.origin;
  if (ORIGINS.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.status(204).end(); return true; }
  return false;
}

// A voter is a random ID made in the visitor's browser; a file is a tile's file name (167.jpg, race-2026.mp4).
export const VOTER = /^[A-Za-z0-9-]{8,64}$/;
export const FILE = /^[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|mp4)$/i;

// More hearts than the page has tiles means a script, not a person.
export const MAX_HEARTS = 400;

export async function state(voter) {
  const hearts = await sql`select file from hearts where voter = ${voter} order by at`;
  const lead = await sql`select file from leads where voter = ${voter}`;
  return { hearts: hearts.map((r) => r.file), lead: lead[0]?.file ?? null, closed };
}
