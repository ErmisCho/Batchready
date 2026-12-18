---
id: TASK-2
title: 'Mazed spike: live call reaches our backend'
status: Done
assignee: []
created_date: '2026-12-18 12:38'
updated_date: '2026-12-18 14:30'
labels: []
dependencies: []
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Mazed docs are empty; learn by testing with MAZED_API_KEY.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Mazed call triggers a request logged by our backend
- [x] #2 Known: can Mazed see the camera, use our LLM, pass the transcript
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Mazed API key + video room created; live session transcript polled every 3 s. Agent cannot use Grok voice (EU region), uses percept-1; vision done on our side via camera snapshots.
<!-- SECTION:FINAL_SUMMARY:END -->
