# Brief: "Agents at work" strip (NEW files only)

Write two new files: `frontend/src/AgentsBar.tsx` and `frontend/src/AgentsBar.css`. Do not output any other file.

`AgentsBar.tsx` default-exports `function AgentsBar({ agents }: { agents: Record<string, { status: 'idle' | 'working' | 'done' | 'failed'; detail: string; at: number }> | undefined })` and imports './AgentsBar.css'. React 19 + TypeScript strict (noUnusedLocals). No dependencies.

Render a minimal, intuitive horizontal strip titled "Agents at work" with one compact pill per agent in this fixed order, always showing all six (missing ones = idle with the default text):
- partner: label "Partner", subtitle "Mazed video agent", default "Ready"
- scorer: "Scorer", "Grok", default "Waiting for your first answer"
- matcher: "Matcher", "6,260 YC startups", default "Waiting"
- vision: "Vision", "Grok", default "Watching for slides or products"
- researcher: "Researcher", "Grok + web search", default "Ask the partner to look something up"
- judge: "Judge", "Grok", default "Writes your verdict at the end"
Each pill: a status dot (working = pulsing #f26522, idle = grey, done = green #22c55e, failed = red #ef4444), the label in bold, and the detail text (one line, ellipsis, full text in title attribute). While working, a subtle animated shimmer on the pill border. Show "just now" / "12s ago" from `at` (unix seconds) in tiny muted text, updating every second via a timer (clean up on unmount). Wrap to two rows on narrow screens. Dark theme matching the app (background #1a1a1a, border #2a2a2a, text #eee, muted #888). Never use em dashes.

Return JSON {"files": {"frontend/src/AgentsBar.tsx": "...", "frontend/src/AgentsBar.css": "..."}}.
