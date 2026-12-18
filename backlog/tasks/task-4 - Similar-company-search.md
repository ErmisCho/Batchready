---
id: TASK-4
title: Similar-company search
status: Done
assignee: []
created_date: '2026-12-18 12:38'
updated_date: '2026-12-18 12:54'
labels: []
dependencies: []
priority: high
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Find funded YC startups closest to a pitched idea.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 An idea returns the 5 closest companies in under 3 s
- [x] #2 Results look relevant on 3 test ideas
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
tf-idf cosine in backend/app.py, 0.01 s per query; Grok picks the best 5 of the top 25.
<!-- SECTION:FINAL_SUMMARY:END -->
