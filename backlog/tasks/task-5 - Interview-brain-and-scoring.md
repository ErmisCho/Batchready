---
id: TASK-5
title: Interview brain and scoring
status: Done
assignee: []
created_date: '2026-12-18 12:38'
updated_date: '2026-12-18 12:54'
labels: []
dependencies: []
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
YC-style questions, push back on vague answers, score with evidence.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each rubric score (team, problem, insight, market, progress, clarity) cites a quote from the transcript
- [ ] #2 Agent reads the idea back in one line and waits for confirmation
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Live scoring with grok-4.20 non-reasoning (~3 s); verdict quick (~10 s) then final grok-4.7 (~70 s). Read-back is in the Mazed agent instructions (TASK-9). Tested on a typed transcript.
<!-- SECTION:FINAL_SUMMARY:END -->
