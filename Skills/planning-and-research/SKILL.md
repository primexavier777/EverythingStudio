---
name: planning-and-research
description: >-
  Structured multi-phase workflow for deep research, technical architecture,
  actionable project/product planning, and prompt engineering. Use when the user
  asks to research a topic, compare technologies or options, design an
  architecture, create a roadmap or implementation plan, break down a complex
  task, investigate a problem space, or craft/optimize prompts for agents,
  LLMs, or asset generation (e.g., "plan", "research", "roadmap", "compare",
  "investigate", "architect", "prompt", "system prompt", "planla", "araştır",
  "yol haritası", "karşılaştır", "mimari", "analiz et", "prompt yaz",
  "prompt hazırla").
---

# Planning, Research & Prompt Engineering Workflow

A unified, evidence-grounded workflow for **deep research**, **technical/product planning**, and **prompt engineering**. Always communicate and author user-facing deliverables in the user's language (unless a prompt explicitly targets another language).

## Core Principles

1. **Look Before You Leap:** Inspect existing workspace files, reference folders, constraints, and official documentation before proposing plans or prompts.
2. **Evidence Over Assumption:** Ground every technical claim, file path, API, and external fact in observed tool output or verified sources. Explicitly label any inference or unverified gap.
3. **Progressive Disclosure:** Keep working context lean. Load only the reference files needed for the current task.
4. **Hard Stopping Criteria:** Avoid infinite research loops. Stop probing after 3 consecutive low-yield searches, summarize what is known vs. unknown, and move to synthesis.

---

## 5-Phase Workflow

### Phase 1: Scope & Clarify
- Identify the deliverable type:
  - **Research Report** (market, tech, or game/reference analysis)
  - **Technical / Implementation Plan** (architecture, slices, verification gates)
  - **Product / Strategy Roadmap**
  - **Prompt / System Prompt / Agent Handoff**
  - **Hybrid** (e.g., Research $\rightarrow$ Plan $\rightarrow$ Execution Prompt)
- Define the goal, target executor (human, coding agent, subagent, image/3D model), constraints, and explicit definition of "done".
- Check the workspace first; only ask the user for decisions that cannot be discovered from files.

### Phase 2: Grounded Discovery (Inner Loop)
- **Local context:** Use targeted file reads for known paths, or delegate broad exploration to the `research` subagent.
- **External context:** Run focused `search_web` queries prioritizing primary/official sources, or use `browser` when visual/interactive web inspection is required.
- **Long-running tasks:** For multi-session or `/goal` tasks, persist working memory on disk (`task_plan.md`, `findings.md`) using [planning-templates.md](./references/planning-templates.md).
- For search, triangulation, and citation rules, load [research-protocol.md](./references/research-protocol.md).

### Phase 3: Synthesis & Trade-off Analysis (Outer Loop)
- Step back from raw findings to check coverage against Phase 1 goals.
- Cross-verify critical facts across at least two independent sources.
- When comparing options or architectures, evaluate them using [decision-matrix.md](./references/decision-matrix.md).
- Surface key risks, assumptions, and open questions early.

### Phase 4: Drafting (Plan, Report, or Prompt)
- **Plans & Roadmaps:** Structure into vertical slices or time-boxed phases with explicit verification gates using [planning-templates.md](./references/planning-templates.md). Use Mermaid diagrams (`flowchart LR`/`TD`, `sequenceDiagram`) for architectures or flows.
- **Prompts & Agent Handoffs:** Structure with the 6-part contract (Role/Objective, Context, Procedure, Constraints, Output Contract, Verification) using [prompt-engineering.md](./references/prompt-engineering.md).

### Phase 5: Audit & Handoff
- Run the **Plan Quality Rubric** in [decision-matrix.md](./references/decision-matrix.md) and/or the **Prompt Audit Checklist** in [prompt-engineering.md](./references/prompt-engineering.md).
- Verify all cited file paths, symbols, numbers, and URLs match observed outputs.
- Deliver a concise summary with clickable file/artifact links and ready-to-use deliverables.

---

## Reference Guide (Load On Demand)

Load these files only when their phase or deliverable applies:

| Reference | When to Read |
| :-------- | :----------- |
| [research-protocol.md](./references/research-protocol.md) | During Phase 2–3 when conducting web/literature research, verifying claims, or managing citations. |
| [decision-matrix.md](./references/decision-matrix.md) | During Phase 3 & 5 when comparing options, writing an ADR, or auditing plan quality. |
| [planning-templates.md](./references/planning-templates.md) | During Phase 2 (`task_plan.md`/`findings.md`) and Phase 4 (formatting plans/roadmaps). |
| [prompt-engineering.md](./references/prompt-engineering.md) | During Phase 1, 4 & 5 when designing, refactoring, or auditing prompts and agent handoffs. |
