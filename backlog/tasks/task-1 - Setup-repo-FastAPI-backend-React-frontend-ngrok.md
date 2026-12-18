---
id: TASK-1
title: 'Setup: repo, FastAPI backend, React frontend, ngrok'
status: Done
assignee: []
created_date: '2026-12-18 12:38'
updated_date: '2026-12-18 14:30'
labels: []
dependencies: []
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Skeleton for Batchready, a mock accelerator-interview video agent.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 GET /healthz answers 200 through the public ngrok URL
- [x] #2 Secrets load from .env, which git ignores
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
ngrok not needed: backend polls Mazed for the transcript. Backend runs on 127.0.0.1:8765.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Public via ngrok fixed domain, kept alive by scripts/serve.sh (auto-reload backend, vite build --watch, restarts on exit). .env git-ignored.
<!-- SECTION:FINAL_SUMMARY:END -->
