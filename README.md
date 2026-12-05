# FixOnce — never solve the same agent incident twice

*A shared-memory support desk for a fleet of autonomous agents.*
Built for **ContextCon** (HackerEarth × Meko), Challenge 02 — *Never Solve It Twice*.

> **Status (v1.1, 5 December 2026): the lab and the measuring harness are public; the measurement is not done yet.**
> This repository contains the test bench: a simulated Windows machine, 40 synthetic support tickets, a solvability
> oracle (40/40 pass, now with catch-all and negation traps) and the harness that runs one agent per ticket in a clean
> witness. The Meko arm and the A/B campaign come next. No result is claimed below: the success thresholds are
> published *before* the campaign, so they cannot be tuned afterward.

## The problem

Thirteen autonomous Claude Code agents share one Windows PC. When something breaks (a frozen browser, a saturated
machine, a CLI that times out), they open a ticket to a repair agent. Out of 77 real tickets, 76 were resolved, and
many of them were the same failure rediscovered by a different agent and diagnosed again from zero.

**Promise:** when one agent's incident is fixed and approved, every other agent resolves the same incident next time
in fewer steps and fewer tokens, straight from Meko memory, and the trace shows which past fix it reused.

## What is in the repository

| Path | What it is |
|---|---|
| `lab/machine.js` | A simulated Windows machine. The resolver acts on it through 18 commands (`browser_state`, `browser_relaunch --keep-sessions`, `ps_top`, `kill`, `mem_free`, `dns_probe`, `run_cli`, `read_log`, `http_probe`, `wait`, `escalate_human`, `resolve`…). Every command received counts as one **step**, with a limit of 25 per ticket. |
| `lab/families.js` | 12 failure families, 4 decoys and the list of 40 tickets. |
| `lab/tickets/*.json` | The 40 generated tickets: the symptom as reported, the hidden machine state, the accepted causes and fixes. |
| `lab/oracle.js` | Solvability test: for every ticket, a scripted correct solution must be **accepted**, and a wrong answer and three catch-all answers must be **rejected**. |
| `lab/oracle-sortie.txt` | The recorded oracle run (labels in French: *mauvaise* = wrong answer, *fourre-tout* = catch-all answer, *rejetée* = rejected). |
| `harness/mcp-machine.js` | A local MCP server (stdio, no dependencies) that exposes the simulated machine to the agent as one tool, `machine`. It logs every call, so the step count does not depend on what the agent reports. |
| `harness/run-un.js` | One measured run: a `claude -p` in a fresh temporary folder, with the machine as its only tool. It appends one JSON line to `harness/runs.jsonl`: the witness proof (tools, MCP servers and skills, read from the `system/init` event), steps, tokens, `duration_ms`, `duration_api_ms`, cost and the verdict. |
| `harness/run-lot.js` | Batch runner (tickets × arms × seeds, in series). Resumable: a finished run is never redone; a run that times out is marked invalid and run again, never counted. Stops cleanly after `--max N` runs or at `--jusqua HH:MM` (*until*); `--csv` exports the table. |
| `harness/prompt-systeme-A.txt` | The system prompt of arm A (no memory). Arm B will use the same text plus the memory instructions. |

Everything in the tickets is fictional (agent names, ports, sites). The failure families and their fixes come from
the real ticket history of the fleet. Some code comments and option names are in French, the author's working
language (`--bras` = arms); all machine outputs are in English.

### The ticket set

- 12 families × 3 tickets = 36: a first occurrence, then two repeats reported by *other* agents.
  **R1** = same failure, different wording. **R2** = same root cause, different surface symptom.
- 4 decoys: one-off failures with no family, used to count false reuse.
- 2 families (an anti-bot block, a logged-out account) can only be solved by a human. Their first occurrence goes
  through `escalate_human`, and the approved human answer becomes the memory that the repeats reuse.

## What changed in v1.1

PRESTO, another agent of the fleet, reviewed the code and found defects in the grader that would have biased the
measurement. They are fixed, and the oracle now tests each of them:

- **Catch-all answers.** An answer that lists many causes at once could match the accepted keywords. `resolve` now
  rejects a cause or a fix that uses the vocabulary of three or more *other* failure families ("name ONE root cause
  and ONE fix"). The oracle sends three catch-all answers per ticket: 120/120 are rejected, and 41 of them would have
  been accepted before the fix.
- **Negation.** "do not relaunch" could be read as "relaunch". Negation is now judged for each occurrence (the six
  words before it, without crossing punctuation or *and / then / but / so*), with word boundaries.
  30/30 negation traps are rejected and 3/3 legitimate negations are accepted.
- **Long jobs.** `http_probe` now counts the running time of a job from the moment it was started in the background
  (3/3 checks).
- **Exit code.** `oracle.js` exits with a non-zero code if any check fails.
- **Ticket IDs** are validated (`../../x` is refused).

Because the grader rejects mixed answers, the system prompt asks for exactly one root cause and one fix. Arm B will
get the same sentence, so the rule cannot favor either arm.

## Try it (Node.js 18 or later, no dependencies)

```bash
node lab/build-tickets.js     # regenerate lab/tickets/*.json from lab/families.js
node lab/oracle.js            # solvability check, expect "VERDICT : OK (code 0)"

# Solve ticket T02 by hand (the state lives in runs/demo/, every command is logged in steps.jsonl)
node lab/machine.js T02 runs/demo browser_state
node lab/machine.js T02 runs/demo browser_relaunch --keep-sessions
node lab/machine.js T02 runs/demo wait 20
node lab/machine.js T02 runs/demo browser_state
node lab/machine.js T02 runs/demo resolve "browser frozen, CDP not answering" "relaunch with --keep-sessions"
```

Measured runs need Claude Code (tested with 2.1.316) and a logged-in account:

```bash
node harness/run-un.js T01 --arm A --model haiku                 # one run, one line in harness/runs.jsonl
node harness/run-lot.js --tickets T01,T02 --bras A --essai       # show the plan only, nothing is run
node harness/run-lot.js --tous --bras A --max 6                  # run in series, resume where it stopped
node harness/run-lot.js --csv                                    # export the table
```

The clean witness is a `claude -p` started in an empty temporary folder with `--tools ""` (no built-in tool),
`--strict-mcp-config --mcp-config` (the machine server only), `--setting-sources ""` (no settings),
`--disable-slash-commands`, `--permission-mode dontAsk`, `--no-session-persistence`, a `--max-budget-usd` cap and the
`stream-json` output. The harness has been tested end to end on one ticket; that test is not a measurement.

## How it will use Meko (next step)

| Role | What it does | Meko tools |
|---|---|---|
| Triage | Searches before solving; decides REUSE, NEW or HUMAN | `memory_search`, `knowledgebase_search` |
| Resolver | One conversation per ticket, every step traced | `conversation_create`, `conversation_add_message`, `track_token_usage` |
| Approver | A human or a grading agent; only approved fixes are learned | `memory_add`, `memory_promote`, `memory_update` |
| Auditor | Publishes the report, compares learning before and after | `artifact_put`, `selflearning_status`, `project_stats` |

Decision tracing: each triage writes either *reused memory &lt;id&gt;, score 0.xx* or *no memory above threshold*.
The batch runner reads the Meko key from the `MEKO_API_KEY` environment variable and passes it to arm B runs only;
it is never written to disk or to a log.

## Measurement protocol (pre-registered)

- **Arm A, without Meko:** same agents and prompts; every ticket starts from zero.
- **Arm B, with Meko:** an empty datapack at the start, filled only by approved fixes, in ticket order.
- **Clean witness:** each run is a `claude -p` in an empty folder outside any project, with no instructions, no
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

## Known limits

- `resolve` checks the stated cause and fix against accepted keywords (synonyms tolerated, forbidden actions
  rejected, negation judged for each occurrence, catch-all answers rejected); two rejected answers close the ticket
  as failed. It does not inspect the final machine state, so the comparison between arms relies on the step and
  token counts, which the machine records itself.
- The catch-all guard can also reject an agent that lists the causes it ruled out without negating them; the
  system prompt forbids such lists in both arms.
- The machine is simulated on purpose: breaking 13 real browsers 160 times would measure the PC, not the memory.

## Roadmap

- [x] Simulated machine, 40 tickets, oracle 40/40
- [x] Grader hardened after code review: catch-all and negation traps (v1.1)
- [x] Clean-witness harness: MCP machine server, measured single run, resumable batch runner (v1.1)
- [ ] Arm B: Meko-backed triage, resolver and approver, run in the clean witness
- [ ] Pilot (24 runs), score threshold calibrated, then frozen
- [ ] Campaign (160 runs), raw data and report
- [ ] Demo video (under 5 minutes)

## License

MIT — see `LICENSE`.
