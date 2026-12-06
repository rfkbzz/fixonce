# FixOnce — one approved fix, the whole fleet remembers

*Shared Meko memory for a fleet of autonomous agents. Built for **ContextCon** (HackerEarth × Meko),
Challenge 02 — Never Solve It Twice.*

**Demo video (4:25):** [youtube.com/watch?v=siuwJuYXvBc](https://www.youtube.com/watch?v=siuwJuYXvBc) — recorded runs, chapters in the description.

**In one line:** on repeat tickets of a hard failure family, agents whose shared Meko datapack was
seeded with one verified fix solved **6 of 6** in 5.7 steps and 22.7k tokens on average; without memory, **1 of 10** in 16.9 steps and
51.7k tokens. A pilot (one family, one model), with the raw log and the script that recomputes every number.

> **Status (v1.2, 6 December 2026):** bench of 40 synthetic tickets (12 failure families × 3 + 4 decoys) on a simulated
> machine, every agent run isolated. The Meko memory arm is built; its first, ungated version was piloted on one hard family (F03);
> a human approval gate (`--approve human`) is in the harness. The pre-registered campaign (160 runs, thresholds
> S1–S5 below) has **not** been run: the numbers here are a pilot on one family and are not scored against them.

**The problem.** A fleet of autonomous agents shares one Windows PC. When one breaks — a frozen browser, a saturated
machine — it opens a ticket to a repair agent. Between 24 November and 5 December 2026 (UTC), 12 of them opened
93 tickets: 91 were closed by agents (86 by the repair agent), 2 were handed to the human who maintains the fleet.
53 of the 93 are about the browser (keyword rule). The same failures kept coming back, reported by different agents
in different words, and each time the diagnosis started from zero: the fix lived in one conversation. Anonymized
export (no free text): `harness/results/fleet-tickets.csv`, written by `harness/export-tickets.js`. The 12 failure
families of the bench were chosen by hand from that history.

**The solution.** Before solving, an agent calls `fleet_memory_search`. Behind it, Meko `context_search` decides:
*high* match → the approved fix is shown; *mid* → the entries are shown with a warning that they may describe a different
incident; *low* → nothing is shown and the agent diagnoses from scratch, because a wrong reuse costs more than none. After solving, an approver — the oracle on the bench, a human `y/n` in the demo —
saves the fix with `memory_add` + `memory_promote`; agents cannot write to memory. Each ticket is one Meko
conversation, one message per tool call plus the approval, and the trace names the fix reused.

**The proof so far** (hard family F03 "heavy page", repeat tickets, model haiku, first and ungated version of the memory tool, see Known limits; raw log: `harness/runs.jsonl`).
Without memory: 1 of 10 solved, 16.9 steps, 51.7k tokens on average. With memory seeded by the reference fix of the
first occurrence (standing in for a human escalation): 6 of 6 solved, 5.7 steps, 22.7k tokens. Memory is not free:
on the easy family F01, the first version of the memory arm used 2.2–2.7× the tokens of the no-memory arm (see
Known limits).

**How Meko is used.** `context_search` is the gate, `knowledgebase_search` the retrieval of promoted learnings,
`memory_add` / `memory_promote` the approval, `conversation_create` / `conversation_add_message` the trace — in one
datapack shared by every agent id. Map below.

## Pilot results (family F03, model haiku)

F03 is the hard family: the agent must see that one heavy page, not the browser, is the cause, and work around it.
T04 is the first occurrence; T11 and T27 are repeats reported by other agents (same failure, different wording or
surface). A run is **solved** when `resolve` accepts the stated cause and fix within 25 steps; failures are counted,
never dropped. Steps are commands received by the simulated machine; a 26th command ends the ticket as failed, which
is why some failed runs show 26 steps. Tokens are the sum of the four `usage` fields.

| Arm | Memory | Tickets | Bench | Runs | Solved | Mean steps | Mean tokens |
|---|---|---|---|---|---|---|---|
| A | none | first occurrence T04 | v1.1 | 3 | 0 / 3 | 24.3 | 91.0k |
| A | none | first occurrence T04 | v1.2 | 2 | 0 / 2 | 24.0 | 96.1k |
| A | none | repeats T11, T27 | v1.1 | 10 | **1 / 10** | 16.9 | 51.7k |
| A | none | repeats T11, T27 | v1.2 | 3 | 1 / 3 | 16.0 | 47.3k |
| B | empty datapack | first occurrence T04 | v1.1 | 2 | 0 / 2 | 22.5 | 93.8k |
| B | empty datapack | repeats T11, T27 | v1.1 | 2 | 0 / 2 | 21.0 | 78.1k |
| B | seeded with T04's reference fix* | repeats T11, T27 | v1.1 | 6 | **6 / 6** | **5.7** | **22.7k** |

\* T04's reference fix is the oracle's scripted solution for T04, written to Meko by `harness/amorce-operateur.js`;
it stands in for the fix a human would give after an escalation. The memory then grew as designed: every fix the
oracle accepted during the series was approved and added, so the second and third rounds could also reuse fixes
approved in the first (decision traces: `harness/results/c155-famille-dure.md`, summarized in English in
`harness/results/README.md`). The datapack held only F03 fixes.

`node harness/table-pilote.js F03` prints these seven rows from the raw log, in this order, with these labels and
the same rounding (no network); this README only adds the bold and the footnote mark. `--detail` prints every run.
Not counted, and listed by the script: one A run that timed out (invalid), and two wiring tests of the memory arm
made with the direct Meko tool before `fleet_memory_search` existed.

How to read it:

- **The memory is the approved fix, not the tools.** With an empty datapack the memory arm does no better than A and
  costs more tokens (the memory tools have a fixed cost). With an approved fix, the repeats are solved in about a
  third of the steps and under half the tokens.
- **It held across a bench fix.** During the pilot (5 December, late morning) bench v1.1 itself was fixed:
  `read_log` kept showing the CPU and active-tab lines after a repair, which punished the agents that verified their
  work. The fix is in `lab/machine-v1.1.js`, so the v1.1 rows mix runs from before and after it; the evidence file
  c155 names the runs after it by seed (A seeds 4–5, B op3). Before: A 1/6, B 4/4. After: A 0/4 (16.5 steps), B 2/2
  (5.5 steps).
- **The pilot used the first memory tool.** Every arm-B run in the table (5 December, 10:43–11:01 UTC; `runs.jsonl` stamps each run when it ends) used the first
  version of `fleet_memory_search`: `knowledgebase_search` retrieval only, without the `context_search` gate. The gate
  was added the same day, after the pilot, and checked on its own (see Known limits).
- **Bench v1.1 vs v1.2.** v1.2 fixed nine points of a later audit: `key=value` parsing, the F04 relaunch, F07's IPv4
  and DNS output, `kill --keep`, a login prompt, and three more log lines (memory, CDP, config) that ignored repairs.
  `resolve()` is identical, and none of the nine changes alters what an F03 ticket shows (its log holds only the
  active-tab line): `diff lab/machine-v1.1.js lab/machine.js`. Re-running arm B on v1.2 is in the roadmap.
- In the one accepted A run on v1.2 (T11, 20 steps), the agent had called `escalate_human`; on F03 the human answer
  is "no special knowledge here", so the fix was the agent's own.

## Human approval (`--approve human`)

On the bench the approver is the oracle: a fix that `resolve` accepts is saved. In a real fleet, a person should
decide what every agent will reuse. `harness/run-un.js --approve human` (arm B only) adds that gate:

1. the agent solves the ticket; the oracle checks the fix;
2. if the oracle accepts, the proposed memory card (SYMPTOM / EVIDENCE / ROOT CAUSE / FIX / VERIFY / SCOPE / SOURCE)
   is printed, then: `Approve this fix and share it with the whole fleet? [y/N]`;
3. `y` → `memory_add` + `memory_promote`; the card's SOURCE line records that a human operator approved it after the
   oracle verified it;
4. anything else, no terminal, or 120 s of silence → **nothing is written to Meko**, and the run log says
   `human_decision: rejected`.

The default stays `--approve oracle`, so the measured runs do not depend on a person. Offline test:
`node harness/test-approve-human.js`.

## How Meko is used

| Meko function | Where FixOnce uses it | Proof (file) |
|---|---|---|
| `context_search` | The gate inside `fleet_memory_search` (added after the pilot runs; see Known limits): `match_quality` **high** → the approved fix is shown; **mid** → the entries are shown under "PARTIAL match … may be a DIFFERENT incident … reuse a fix only if its EVIDENCE lines match yours"; **low** → "No matching entry in the fleet memory. Diagnose from scratch."; if `context_search` itself fails, the closest entries are shown with a warning Meko's `token_savings` is logged as reported, not re-measured. | `harness/mcp-meko-proxy.js` · `harness/results/c157-proxy-gate.txt` (3/3 as expected) · `harness/results/c156-context-search.txt`, `-2.txt` (7 probe queries: *high* only for the 2 true repeats) |
| `knowledgebase_search` | Retrieval of promoted learnings (`document_id` = the source conversation); top 3, cut to 800 characters, so the agent re-reads little context each turn. It always returns neighbours, even from the wrong family — which is why `context_search` gates it. | `harness/mcp-meko-proxy.js` · `harness/results/c156-context-search.txt` |
| `memory_add` + `memory_promote` | Approver only. Bench: the oracle approves an accepted fix; demo: a human `y/n` (`--approve human`); first occurrences: `amorce-operateur.js` seeds the reference fix, standing in for a human escalation. The agent has no write tool: Meko is reached only through the proxy, and each run's log line lists the 2 tools the agent saw (`machine`, `fleet_memory_search`; all 10 counted F03 runs of arm B). | `harness/run-un.js` · `harness/ask-human.js` · `harness/amorce-operateur.js` · `harness/results/c154-mini-pilote.md` |
| `conversation_create` + `conversation_add_message` | One Meko conversation per ticket: one message per tool call (with the agent's visible reasoning), one approval message. Decision trace: `REUSED <document_id>` or `NEW`. | `harness/run-un.js` · `harness/results/c155-famille-dure.md` |
| Sharing across agents | A memory written under one `agent_id` is found by another (`memory_search`, score 0.72); one datapack serves every agent of the fleet. | `harness/results/c154-mini-pilote.md` |
| `memory_search` | Tested, then not used by the agent: in our tests promoted learnings were returned by `knowledgebase_search` / `context_search`, not by `memory_search`. | `harness/results/c154-mini-pilote.md` |
| `artifact_put`, `selflearning_status`, `project_stats`, `track_token_usage` | Not used yet. | — |
| Postgres | Not used. Raw runs live in `harness/runs.jsonl`. | — |

## What is in the repository

| Path | What it is |
|---|---|
| `lab/machine.js` | The simulated Windows machine (bench v1.2): 18 commands (`browser_state`, `browser_relaunch --keep-sessions`, `ps_top`, `kill`, `mem_free`, `dns_probe`, `run_cli`, `read_log`, `http_probe`, `wait`, `escalate_human`, `resolve`…); every command received is one **step**; 25 are allowed per ticket and a 26th fails it. `lab/machine-v1.1.js` is kept for the diff. |
| `lab/families.js`, `lab/tickets/*.json` | 12 failure families, 4 decoys, 40 generated tickets (symptom as reported, hidden machine state, accepted causes and fixes). |
| `lab/oracle.js` | Solvability test: a scripted correct solution must be accepted; a wrong answer, three catch-all answers and the negation traps must be rejected. Exits non-zero on any failure. |
| `harness/mcp-machine.js` | Local MCP server (stdio, no dependencies) exposing the machine as one tool; it logs every call, so steps do not depend on what the agent reports. |
| `harness/mcp-meko-proxy.js` | The memory arm's only memory tool, `fleet_memory_search`: Meko `context_search` gate + `knowledgebase_search` retrieval. The pilot runs used its first version (retrieval only). |
| `harness/run-un.js`, `harness/run-lot.js` | One measured, isolated run (`--arm A|B`, `--approve oracle|human`), and the resumable batch runner. Each run appends one JSON line to `harness/runs.jsonl`. |
| `harness/meko-campagne.js`, `harness/meko-client.js` | Creates the arm B datapack and its register file (`creer <name> --fichier <file>`: a new, empty datapack), shows it (`voir`) or deletes it (`supprimer`); the minimal Meko MCP client. |
| `harness/ask-human.js`, `harness/amorce-operateur.js` | The `y/N` approval prompt, and the seeder of a first occurrence's reference fix (standing in for a human escalation). |
| `harness/table-pilote.js` | Recomputes the pilot table above from `harness/runs.jsonl`. |
| `harness/export-tickets.js` | Writes the anonymized export of the fleet's real tickets (`harness/results/fleet-tickets.csv`). |
| `harness/prompt-systeme-A.txt`, `harness/prompt-systeme-B-proxy.txt` | System prompts: B is A plus the memory instructions; both ask for exactly one root cause and one fix. |
| `harness/results/` | Evidence files cited above (gate probes, pilot notes with decision traces, ticket export); `harness/results/README.md` summarizes them in English. |

Everything in the tickets is fictional (agent names, ports, sites); the failure families and their fixes come from
the fleet's real ticket history. Some code comments, file names, option names and test messages are in French, the author's
working language (`--bras` = arms, `amorce` = seed, `creer` = create); all outputs of the simulated machine are in
English.

## Try it (Node.js 18 or later, no dependencies)

```bash
node lab/oracle.js                          # solvability check, expect "VERDICT : OK (code 0)"
node harness/table-pilote.js F03 --detail   # recompute the pilot table from the raw log, no network
node harness/test-approve-human.js          # offline test of the human approval gate

# Solve ticket T02 by hand (state in runs/demo/, every command logged in steps.jsonl)
node lab/machine.js T02 runs/demo browser_state
node lab/machine.js T02 runs/demo browser_relaunch --keep-sessions
node lab/machine.js T02 runs/demo wait 20
node lab/machine.js T02 runs/demo resolve "browser frozen, CDP not answering" "relaunch with --keep-sessions"
```

Measured runs need Claude Code and a logged-in account; arm B also needs a free Meko key in `MEKO_API_KEY` (read from
the environment, never written to disk or to a log):

```bash
node harness/run-un.js T11 --arm A --model haiku                                    # one run, one line in harness/runs.jsonl
node harness/meko-campagne.js creer my-fleet --fichier campagne-B.json              # once: new empty datapack + register file
node harness/run-un.js T11 --arm B --campagne harness/campagne-B.json --approve human
node harness/run-lot.js --tickets T04,T11,T27 --bras A --essai                      # show the plan only, run nothing
node harness/run-lot.js --tickets T04,T11,T27 --bras A,B --campagne harness/campagne-B.json   # batch, both arms
```

Without the register file, arm B stops before any run (`run-un.js`: exit code 4, `run-lot.js`: exit code 2) and
points to `meko-campagne.js creer`.

Each measured run is isolated: a `claude -p` started in an empty temporary folder with `--tools ""` (no built-in tool),
`--strict-mcp-config --mcp-config` (the machine server, plus the memory proxy in arm B), `--setting-sources ""`,
`--disable-slash-commands`, `--permission-mode dontAsk`, `--no-session-persistence`, a `--max-budget-usd` cap and the
`stream-json` output. It cannot read the tickets, the runbook or the solutions.

## Known limits (v1.2)

- **Small numbers.** The hard-family result is 6 runs against 10, one family (F03), one model (haiku). It is the
  pilot of the pilot; the pre-registered campaign is the measurement.
- **Transfer, not discovery, not triage.** The seed is the oracle's reference solution for T04, and T04 itself
  is not in the count: the 6/6 measures how well an approved fix transfers to repeats worded differently. The
  datapack held only F03 fixes, so it does not measure triage precision; the gate was checked separately on 7 probe
  queries and 3 gate runs (no false *high*; two *mid*: T15, from a family not in this datapack, and a free-text query of uncertain family; what an agent does with a *mid* result is not measured).
- **Measured with the ungated tool.** The 6/6 was obtained before the `context_search` gate existed (first version of
  `fleet_memory_search`, retrieval only). With the gate, a repeat sees its fix as a strong match only on *high* (on *mid* it comes
  with a warning, on *low* not at all); the F03 pilot has not been re-run through the gate yet (roadmap).
- **B not yet re-run on bench v1.2** (the F03 path is unchanged, see above). An earlier F07 result was invalid
  because of a bench bug (fixed in v1.2) and is not reported.
- **Who approves.** On the bench, the automatic oracle; in the demo, a human `y/n`. Agents never write to memory.
- **Memory has a fixed cost.** On the easy family F01 (T01, T02, T05; every run solved by both arms), the first
  memory arm, with the direct Meko tools, used 130.3k and 155.0k tokens over two rounds against 58.0k for the arm A
  round run the same morning (2.2× and 2.7×). In one run each, the compact `fleet_memory_search` tool used 30.6k
  tokens on T02 and 36.3k on T01: less than the direct tools on the same tickets (36.3k–42.9k and 51.2k–76.3k),
  still more than arm A. Agents solve F01 quickly anyway, so there were few steps to save; memory pays only on
  failures that cost many steps. Every run is a line of `harness/runs.jsonl`.
- **Simulated machine, keyword oracle.** `resolve` checks the stated cause and fix against accepted keywords
  (negation and catch-all traps included); it does not inspect the final machine state. The catch-all guard can also
  reject an agent that lists the causes it ruled out without negating them; both system prompts forbid such lists.
- **Not yet wired into the live fleet.** Plugging the real repair agent into the same datapack is the next step,
  not a result.

## Measurement protocol (pre-registered in v1.1, unchanged)

- **Arm A, without Meko:** same agents and prompts; every ticket starts from zero.
- **Arm B, with Meko:** an empty datapack at the start, filled only by approved fixes, in ticket order.
- **Isolated runs:** each run is a `claude -p` in an empty folder outside any project, with no instructions, no
  skills, and tools limited to the simulated machine (plus Meko in arm B). It cannot read the tickets, the runbook
  or the solutions.
- **What is counted:** steps (commands received by the machine), tokens (`usage` in the JSON output), wall time
  (median, because the PC is noisy), the triage decision and its score, and accuracy (`resolve` accepted within
  25 steps; failures are counted, never dropped).
- **Runs:** a pilot of 12 tickets × 2 arms, then a campaign of 40 tickets × 2 arms × 2 seeds = 160 runs.
  The raw JSON of every run will be committed, so the numbers can be recomputed.

*Clarified in v1.1, no threshold changed:* tokens are the sum of the four `usage` fields (input, cache creation,
cache read, output), so prompt caching cannot change the count; the API time (`duration_api_ms`) is recorded next
to the wall time, because the shared PC makes wall time noisy.

**Success thresholds, fixed before the campaign:**

- **S1** On the 24 repeats in arm B, the median number of steps is at most 50 % of the first occurrences, and tokens
  at most 60 %. Between 50 % and 70 %, the effect is reported as modest.
- **S2** No penalty: on first occurrences, arm B needs at most 120 % of the median steps of arm A.
- **S3** Triage precision: at least 20 of the 24 repeats reuse the right memory, and at most 2 wrong reuses on the
  4 decoys and 12 first occurrences.
- **S4** Accuracy in arm B is at least that of arm A: memory must never push a wrong fix.
- **S5** Every memory cites its original conversation and its approval.

If S1 or S3 fail at the pilot, the memory format changes, not the thresholds.

## Roadmap

- [x] Simulated machine, 40 tickets, oracle 40/40 (v1.0)
- [x] Grader hardened after code review: catch-all and negation traps (v1.1)
- [x] Isolated-run harness: MCP machine server, measured single run, resumable batch runner (v1.1)
- [x] Arm B: Meko gate (`context_search`), retrieval, approver, one conversation per ticket (v1.2)
- [x] Human approval gate `--approve human` (v1.2)
- [x] Bench v1.2: nine audit points fixed (parsing, F04, F07, `kill --keep`, login, three log lines)
- [x] Pilot on the hard family F03 (table above)
- [ ] F03 arm B on bench v1.2 through the gated tool, 2 seeds
- [ ] Pilot 12 tickets × 2 arms, then the campaign (160 runs), raw data and report
- [x] Demo video, 4:25 ([youtube.com/watch?v=siuwJuYXvBc](https://www.youtube.com/watch?v=siuwJuYXvBc))

## License

MIT — see `LICENSE`.
