---
name: Dark Factory issue
about: A fully labelled specification a Dark Factory subagent can deliver without asking questions
title: ""
labels: dark-factory
---
<!--
Also needed on the project board before the factory will start this issue (python -m darkfactory.validate BOARD checks it):
one factory-* label, one `kind:` label, Workstream, Priority, Estimate (days), Forecast start and finish (working days),
and native blocked-by links that match the Prerequisites below. Confirm the active pickup owner before setting Ready. The retired Metatron Python worker cannot pick up issues.
-->
## Outcome

One or two sentences: what is true when this is done.

## Scope

What to build or change, and what not to touch.

## Prerequisites

None.

## Acceptance and evidence

- [ ] The specific, checkable result.
- [ ] All existing tests pass.
- [ ] Record exact revisions, commands, actual results and limitations on this issue, distinguishing local from CI evidence.

## Delivery

<!-- Record worksheet assertion markers separately from measured deployment evidence. -->
<!-- Identify any explicit release delegation, candidate, target, receipt digest and independent acceptance owner. -->
<!-- List required measurements by profile and phase, regression counts, digests and the receipt publisher for integrated checks. -->
<!-- Separate permitted offline preparation paths from operator-only checks and final sign-off. -->
<!-- Specify check-to-capability mappings, structured failure evidence and the owner who consumes the verified runtime. -->
<!-- Declare each host capability, the probe and evidence, approved source and digest,
local scope, cleanup, recovery owner and escalation if unavailable. Keep native blockers separate. -->
<!-- For unattended boards specify the allowed paths, required checks, evidence files, acceptance owner and repair limits per finding and per issue (defaults of two and six). Record the watchdog owner, work type, capabilities, evidence, stage deadlines and allowed recovery or escalation. Identify the durable worktree and post-boot checkpoint owner for implementation tasks. For milestones name the report path, child receipts, integration checks, host handoff and successor. Record true dependencies separately from parent links. -->
The board's designated reviewer accepts verified work. The implementer never self-approves. On autonomous boards the controller records Done and closes as completed.

Owning repository: JWebMP/WebAssembly. Worked by a subagent in an isolated clone and pushed directly to the default branch of the owning
repository. Evidence is posted as a comment on this issue and the agent moves the board status. Never open a pull request or force-push. If direct delivery is rejected, record the rejection on the issue and set **Blocked**. Release, publication, deployment, deletion and secrets stop for the maintainer.

## Timeline

[Priority] · [Workstream] · [estimate] working days. Forecast [start] to [finish] on South African working days. Planned dates are unset. [Project link]
