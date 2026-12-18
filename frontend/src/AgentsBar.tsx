import { useState, useEffect, useMemo } from 'react';
import './AgentsBar.css';

const AGENT_ORDER = ['partner', 'scorer', 'matcher', 'vision', 'researcher', 'judge'] as const;

const DEFAULTS: Record<string, { label: string; subtitle: string; default: string }> = {
  partner: { label: 'Partner', subtitle: 'Mazed video agent', default: 'Ready' },
  scorer: { label: 'Scorer', subtitle: 'Grok', default: 'Waiting for your first answer' },
  matcher: { label: 'Matcher', subtitle: '6,260 YC startups', default: 'Waiting' },
  vision: { label: 'Vision', subtitle: 'Grok', default: 'Watching for slides or products' },
  researcher: { label: 'Researcher', subtitle: 'Grok + web search', default: 'Ask the partner to look something up' },
  judge: { label: 'Judge', subtitle: 'Grok', default: 'Writes your verdict at the end' },
};

function timeAgo(at: number): string {
  const diff = Math.max(0, Math.round(Date.now() / 1000 - at));
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  const min = Math.floor(diff / 60);
  return `${min}m ago`;
}

export default function AgentsBar({ agents, provider }: { provider?: string; agents: Record<string, { status: 'idle' | 'working' | 'done' | 'failed'; detail: string; at: number }> | undefined }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const processed = useMemo(() => {
    const res: Record<string, { status: 'idle' | 'working' | 'done' | 'failed'; detail: string; at: number; ago: string }> = {};
    for (const key of AGENT_ORDER) {
      const a = agents?.[key];
      const def = DEFAULTS[key];
      const status = a?.status ?? 'idle';
      const detail = a?.detail ?? def.default;
      const at = a?.at ?? 0;
      res[key] = {
        status,
        detail,
        at,
        ago: at > 0 ? timeAgo(at) : '',
      };
    }
    return res;
  }, [agents, now]);

  return (
    <div className="agents-bar">
      <div className="agents-bar-header">Agents at work</div>
      <div className="agents-bar-grid">
        {AGENT_ORDER.map((key) => {
          const info = processed[key];
          const meta = DEFAULTS[key];
          const isWorking = info.status === 'working';
          return (
            <div
              key={key}
              className={`agent-pill ${info.status}`}
              title={info.detail}
            >
              <div className={`status-dot ${info.status} ${isWorking ? 'pulse' : ''}`} />
              <div className="agent-content">
                <div className="agent-label">
                  {meta.label}
                  <span className="agent-subtitle">{key === 'partner' && provider === 'tavus' ? 'Tavus avatar, Grok brain' : key === 'partner' && provider === 'manual' ? 'Grok' : meta.subtitle}</span>
                </div>
                <div className="agent-detail">{info.detail}</div>
                {info.ago && <div className="agent-time">{info.ago}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
