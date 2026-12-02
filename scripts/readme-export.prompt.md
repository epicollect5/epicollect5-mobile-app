# Prompt: export every project README question as CSV

Paste everything below this line into the agent that has access to the
production server. It produces the input file for
`scripts/audit-readme-content.js`.

---

You are working on the Epicollect5 server (Laravel, PHP, production database).
I need a read-only export of every README question in every published project,
as a CSV file that a Node audit script will consume. The exact byte sequence of
each question value matters: it is stored entity-encoded and the audit decodes
it itself.

## Why

The mobile/PWA client changed how README markup is decoded and sanitized
before rendering (`utilsService.htmlDecode` now decodes the whole content and
runs DOMPurify; the old code kept only the first DOM node and stripped bare
`<script>` tags). I need to audit what is actually stored in production: which
READMEs carry active content that the old code rendered executable, and which
rows will render differently (including content the old code silently dropped)
under the new harness.

## Where the data is

- The project definition is the JSON structure returned as
  `meta.project_extra` by the API. Find the column that stores it on the
  `projects` table (inspect the schema first — do not assume the column name,
  and check whether it is stored as JSON, TEXT, or compressed/encoded, in which
  case decode it).
- Inside that structure, `inputs` is a map keyed by input ref. Each entry looks
  like `{"data": {"ref": "...", "type": "...", "question": "..."}}`.
- Only inputs whose `data.type` is exactly `readme` are wanted.

## Output contract (follow exactly)

One row per README input across all projects. Header:

```
project_ref,project_slug,input_ref,input_type,question,structure_last_updated
```

- `project_ref` — the project's unique ref (the value in deeplinks and errors).
- `project_slug` — the public slug.
- `input_ref` — `inputs[ref].data.ref` (fall back to the map key if absent).
- `input_type` — `data.type` (always `readme`; emit verbatim anyway).
- `question` — `data.question`, **byte for byte as stored** (entity-encoded
  HTML; may contain commas, quotes, newlines, non-ASCII).
- `structure_last_updated` — the project version value, as stored.

Rules that the audit script depends on, in order of how easily they are broken:

1. **RFC 4180 CSV.** Quote any field containing a comma, a double quote or a
   newline; double an embedded quote as `""`. Never use backslash escaping —
   README questions contain quotes and newlines, and `\"` is not CSV.
2. **No extra escaping layer.** Do not use `SELECT ... INTO OUTFILE`,
   `mysqldump --tab`, or anything that applies its own `ESCAPED BY`. Use PHP
   `fputcsv` in an artisan command (preferred: it handles quoting per RFC 4180
   and lets you stream), or on PostgreSQL
   `COPY (...) TO STDOUT WITH (FORMAT csv, HEADER true)`.
3. **No transformation of `question`.** No `trim()`, no HTML entity decoding,
   no `htmlspecialchars`/`htmlentities` re-encoding, no whitespace
   normalisation, no newline replacement. The value must round-trip exactly:
   the audit's decode step must see the same bytes the app downloads.
4. **Empty vs missing.** Rows are emitted only for README inputs with a
   non-empty `question`. Do not emit `NULL`/`\N` markers.
5. **Encoding.** UTF-8, no BOM needed (a BOM is tolerated).
6. **Completeness.** No row limit, no pagination cut-off, no `LIMIT`. Stream in
   chunks of projects so memory stays flat; write the file with a stream.
7. **Determinism.** Order by `project_ref`, then `input_ref`.

## Verify before handing it over

Run these and include the numbers with the file:

1. Row count: `wc -l` on the CSV is NOT meaningful (question values contain
   newlines). Parse the file with a real CSV parser and assert the row count
   equals a SQL count of all README inputs with a non-empty question across all
   projects (write that count query against the same project set you exported).
2. Byte-exactness spot check: pick a README question containing an encoded tag
   such as `&lt;p&gt;` and confirm the parsed CSV value equals the database
   value character for character — no decoded `<p>`, no double-encoded
   `&amp;lt;`, no trimmed whitespace.
3. No accidental escaping: parse the file as CSV and count rows whose
   `question` column contains `&amp;` followed later by verification that the
   same rows do NOT contain `&amp;amp;` (a doubled-encoding signature). A
   handful of `&amp;` hits are expected — encoded text legitimately contains
   them; `&amp;amp;` on many rows means the export re-encoded the value.
4. A question containing a comma, a quote and a newline round-trips: pick one,
   open it in a CSV parser (Python `csv` module is fine) and confirm the parsed
   value equals the value stored in the database.

## Deliverables

- The artisan command (or the SQL) you used, committed-ready, read-only.
- The exported CSV path and its size.
- The four verification results above.
- Anything in the schema that surprised you (compressed structures, README
  content stored decoded rather than entity-encoded, projects with no
  structure at all).

Do not write to the database, do not run migrations, and do not include any
table data other than what the header above describes.
