# StudyHall — Claude Code Setup

## Files in This Package

```
studyhall-claude-setup/
├── CLAUDE.md                    # Main project brief — the brain of the CTO agent
├── KICKOFF_PROMPT.md            # Copy-paste prompts to start the build
├── .mcp.json                    # Figma MCP configuration for Claude Code
├── database/
│   └── schema.sql               # Complete DB schema — apply this first
├── contexts/
│   └── figma.md                 # Figma file key + screen → node ID map
└── .claude/
    └── agents/
        ├── cto.md               # CTO orchestrator (your single point of contact)
        ├── backend.md           # Backend specialist (API, DB, integrations, jobs)
        ├── frontend.md          # Frontend specialist (React Native + admin panel)
        └── qa.md                # QA specialist (all acceptance criteria)
```

## Setup Steps

### 1. Copy files into your project root
Copy everything from this package into the root of your `studyhall/` monorepo.

### 2. Add your Figma file key
Open `contexts/figma.md` and replace:
- `[REPLACE WITH YOUR FIGMA FILE URL]` → your actual Figma file URL
- `[REPLACE WITH YOUR FIGMA FILE KEY]` → the key from the URL

How to find the file key:
```
https://figma.com/file/ABC123XYZ/StudyHall-Designs
                         ^^^^^^^^^
                         This is your file key
```

### 3. Fill in Figma node IDs
In `contexts/figma.md`, update the node ID column for each screen.
You can get node IDs by right-clicking a frame in Figma → Copy link → the ID is in the URL.

Or let the CTO agent do it: on first run, it will call Figma MCP to list all pages and frames.

### 4. Verify .mcp.json is picked up by Claude Code
The `.mcp.json` in the project root tells Claude Code to connect to the Figma MCP server.
Claude Code picks this up automatically when you open the project.

Verify in Claude Code:
```
/plugin list
```
You should see Figma tools available.

### 5. Install everything-claude-code (if not already done)
```bash
git clone https://github.com/affaan-m/everything-claude-code.git
cd everything-claude-code
./install.sh --profile full
```

In Claude Code:
```
/plugin marketplace add affaan-m/everything-claude-code
/plugin install everything-claude-code@everything-claude-code
```

### 6. Start the build
Open Claude Code in your project root and paste the prompt from `KICKOFF_PROMPT.md`.

---

## Agent Hierarchy

```
You
 └─► @cto (CTO Orchestrator)
       ├─► /loop-start (autonomous loop operator)
       ├─► backend agent (API, DB, Stripe, Checkr, jobs)
       ├─► frontend agent (React Native + admin, always Figma-first)
       └─► qa agent (validates all acceptance criteria)
```

You only ever talk to `@cto`. It handles everything else.

## What Requires Your Input

The loop will stop and ask you only for:
- Missing API credentials (Stripe, Checkr, Twilio, etc.)
- QA gate failure after 2 retry attempts
- Ambiguous business rule not in CLAUDE.md
- Figma frame not found or design unclear
- Scope decision (something that might be Phase 2)

Everything else runs autonomously.
