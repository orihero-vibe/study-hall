# StudyHall — One-Shot Build Kick-Off Prompt

Copy and paste this entire message into Claude Code to start the build:

---

@cto

Read CLAUDE.md completely. This is the full project brief for StudyHall Core MVP, built by Bolder Apps for Malcolm Solomon.

All context you need is in:
- CLAUDE.md — full project spec, phases, business rules, acceptance criteria
- contexts/figma.md — Figma file key and node IDs for all screens (update file key first)
- database/schema.sql — complete database schema, ready to apply

Before starting, confirm:
1. You have read CLAUDE.md
2. Figma MCP is available (test with a file fetch)
3. The schema.sql is present in database/

Then use /loop-start to build the project autonomously, phase by phase:
- Phase 0 first — no exceptions
- Delegate each task to the correct specialist agent per the delegation map in CLAUDE.md
- For any screen: fetch Figma design via Figma MCP before frontend agent writes any code
- Checkpoint after each phase, run /verify against the acceptance criteria, then /code-review
- Only proceed to next phase after QA gate passes
- Stop and report to me only if: blocker requires my input, QA fails after 2 retries, credentials missing

Report phase completion status after each checkpoint.

---

# Individual Phase Prompts (use if you want manual control)

## Start Phase 0 only:
@cto Read CLAUDE.md. Begin Phase 0 only: monorepo scaffold, database setup, and Module 1 (auth). Delegate backend work to the backend agent. Checkpoint and run QA gate (FND-01 through FND-M03) before reporting back.

## Start specific phase:
@cto Phase [N] is complete and QA passed. Begin Phase [N+1] as defined in CLAUDE.md. Delegate appropriately, fetch Figma designs before any frontend work, and checkpoint after QA gate.

## Fix a specific module:
@cto The following acceptance criteria are failing: [list IDs]. Investigate, fix, and re-run QA gate for these criteria only.

## Get status:
@cto Give me a full status report: which phases are complete, which are in progress, what's blocking, and what's next.
