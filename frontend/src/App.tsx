import { useState, useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import './App.css';
import type { Interview, Score, Company } from './types';

const API_BASE = '/api';

function App() {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  const [interview, setInterview] = useState<Interview | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [role, setRole] = useState<'end_user' | 'agent'>('end_user');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const eventSourceRef = useRef<EventSource | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleHashChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const currentPath = hash.replace('#', '');
  const isHome = currentPath === '/' || currentPath === '';
  const liveMatch = currentPath.match(/^\/live\/(.+)$/);
  const reportMatch = currentPath.match(/^\/report\/(.+)$/);
  const liveId = liveMatch ? liveMatch[1] : null;
  const reportId = reportMatch ? reportMatch[1] : null;

  const fetchInterview = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/interviews/${id}`);
      if (!res.ok) throw new Error('Failed to fetch');
      const data: Interview = await res.json();
      setInterview(data);
      if ((data.status === 'done' || data.status === 'failed') && liveId) {
        window.location.hash = `/report/${id}`;
      }
      return data;
    } catch (e) {
      setError('Failed to load interview');
      return null;
    }
  };

  const startInterview = async (manual: boolean) => {
    setIsLoading(true);
    setError('');
    try {
      const body: any = { manual };
      if (meetingUrl.trim()) body.meeting_url = meetingUrl.trim();
      const res = await fetch(`${API_BASE}/interviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 503) {
        const msg = await res.text();
        setError(msg || 'Service unavailable. Try manual mode.');
        setIsLoading(false);
        return;
      }
      if (!res.ok) throw new Error('Failed to start');
      const data: Interview = await res.json();
      setInterview(data);
      window.location.hash = `/live/${data.id}`;
      setupEventSource(data.id);
    } catch (e) {
      setError('Failed to start interview');
    } finally {
      setIsLoading(false);
    }
  };

  const setupEventSource = (id: string) => {
    if (eventSourceRef.current) eventSourceRef.current.close();
    const es = new EventSource(`${API_BASE}/interviews/${id}/events`);
    eventSourceRef.current = es;
    es.onmessage = (e) => {
      try {
        const data: Interview = JSON.parse(e.data);
        setInterview(data);
        if (data.status === 'done' || data.status === 'failed') {
          es.close();
          window.location.hash = `/report/${data.id}`;
        }
      } catch (_) {}
    };
    es.onerror = () => {
      es.close();
      eventSourceRef.current = null;
    };
  };

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveId || !manualInput.trim() || !interview) return;
    setIsLoading(true);
    try {
      await fetch(`${API_BASE}/interviews/${liveId}/say`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, text: manualInput.trim() }),
      });
      setManualInput('');
      await fetchInterview(liveId);
    } catch (_) {
      setError('Failed to send message');
    } finally {
      setIsLoading(false);
    }
  };

  const endInterview = async () => {
    if (!liveId || !interview) return;
    setIsLoading(true);
    try {
      await fetch(`${API_BASE}/interviews/${liveId}/end`, { method: 'POST' });
      await fetchInterview(liveId);
    } catch (_) {
      setError('Failed to end interview');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (liveId && !interview) {
      fetchInterview(liveId).then(data => {
        if (data && (data.status === 'live' || data.status === 'scoring')) {
          setupEventSource(liveId);
        }
      });
    }
    if (reportId && !interview) {
      fetchInterview(reportId);
    }
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [liveId, reportId]);

  useEffect(() => {
    if (transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [interview?.transcript]);

  const renderScore = (key: string, scoreData: Score | undefined) => {
    const s = scoreData || { score: null, evidence: null, note: null };
    const percent = s.score ? (s.score / 5) * 100 : 0;
    const color = s.score && s.score >= 4 ? 'var(--success)' : s.score && s.score >= 3 ? 'var(--warning)' : 'var(--yc-orange)';
    return (
      <div key={key} className="score-card">
        <div className="score-header">
          <span style={{ textTransform: 'capitalize' }}>{key}</span>
          <span style={{ fontWeight: 600, color }}>{s.score ?? '—'}</span>
        </div>
        <div className="score-bar">
          <div className="score-fill" style={{ width: `${percent}%`, background: color }} />
        </div>
        {s.note && <p style={{ marginTop: '0.75rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>{s.note}</p>}
      </div>
    );
  };

  const renderCompany = (company: Company) => (
    <a href={company.url} target="_blank" rel="noopener noreferrer" className="company-card" key={company.name}>
      <img src={company.logo} alt={company.name} className="company-logo" onError={(e) => { (e.target as HTMLImageElement).src = 'https://placehold.co/48x48/333/fff?text=YC'; }} />
      <div>
        <div style={{ fontWeight: 600, fontSize: '1.1rem' }}>{company.name}</div>
        <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{company.batch} · {company.status}</div>
        <div style={{ marginTop: '0.5rem', fontSize: '0.95rem' }}>{company.one_liner}</div>
        {company.why && <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{company.why}</div>}
      </div>
    </a>
  );

  if (isHome) {
    return (
      <div className="app home">
        <div>
          <h1 style={{ color: 'white' }}>Rehearse your YC interview with an AI partner</h1>
          <p style={{ fontSize: '1.35rem', maxWidth: '32ch', color: 'var(--text-muted)', margin: '1rem auto 2rem' }}>
            Pitch live or type your answers. Get real-time scores, YC comps, and a full partner report.
          </p>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button onClick={() => startInterview(false)} disabled={isLoading} className="start-btn">
              {isLoading ? 'Starting...' : 'Start Live Interview'}
            </button>
            <button onClick={() => startInterview(true)} disabled={isLoading} className="manual-btn">
              Practice by typing
            </button>
          </div>
          <div style={{ marginTop: '2rem', maxWidth: '420px' }}>
            <input
              type="text"
              placeholder="Optional: Google Meet link"
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              style={{ width: '100%', padding: '0.75rem', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white', fontSize: '1rem' }}
            />
          </div>
        </div>
        {error && <p style={{ color: '#ef4444', marginTop: '1rem' }}>{error}</p>}
        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  if (reportId && interview?.report) {
    const r = interview.report;
    const verdictClass = r.verdict === 'likely invite' ? 'likely' : r.verdict === 'borderline' ? 'borderline' : 'not-yet';
    return (
      <div className="app report-container">
        <div>
          <div className={`verdict-badge ${verdictClass}`}>{r.verdict.toUpperCase()}</div>
          <h1>{r.headline}</h1>
          <p style={{ fontSize: '1.35rem', color: 'var(--text-muted)', marginTop: '1rem' }}>{r.one_liner}</p>
        </div>

        <div>
          <h2>Scores</h2>
          <div className="score-grid">
            {Object.entries(r.scores).map(([k, v]) => renderScore(k, v))}
          </div>
        </div>

        <div>
          <h2>Key improvements</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {r.improvements.map((imp, i) => (
              <div key={i} className="improvement">
                <div style={{ fontWeight: 600 }}>{imp.title}</div>
                <div style={{ marginTop: '0.5rem' }}>{imp.detail}</div>
                {imp.inspired_by && (
                  <div style={{ marginTop: '1rem' }}>
                    Inspired by <a href="#" onClick={(e) => { e.preventDefault(); window.location.hash = `/report/${reportId}`; }}>{imp.inspired_by}</a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2>The question a partner would still ask</h2>
          <p style={{ fontSize: '1.25rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>{r.next_question}</p>
        </div>

        {interview.similar.length > 0 && (
          <div>
            <h2>Similar funded YC companies</h2>
            <div className="company-grid">
              {interview.similar.map(renderCompany)}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
          <button onClick={() => { navigator.clipboard.writeText(window.location.href); alert('Link copied'); }} style={{ padding: '0.75rem 2rem', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '9999px' }}>
            Copy link
          </button>
          <button onClick={() => { window.location.hash = '#/'; setInterview(null); }} className="manual-btn">
            Try again
          </button>
        </div>
        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  if (liveId && interview) {
    const isManual = !interview.join_url;
    return (
      <div className="app" style={{ padding: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ color: 'white' }}>Batchready Live</h2>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button onClick={endInterview} disabled={isLoading || interview.status === 'scoring'} style={{ background: 'var(--yc-orange)', color: 'white', padding: '0.6rem 1.5rem', borderRadius: '9999px', border: 'none' }}>
              {interview.status === 'scoring' ? 'Partners deliberating...' : 'End interview & get verdict'}
            </button>
            <button onClick={() => { window.location.hash = '#/'; }} className="manual-btn">Exit</button>
          </div>
        </div>

        <div className="live-container">
          <div className="call-panel">
            <div className="call-frame">
              {interview.join_url ? (
                <>
                  <iframe src={interview.join_url} allow="camera; microphone; autoplay; display-capture" />
                  <a href={interview.join_url} target="_blank" style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'rgba(0,0,0,0.7)', color: 'white', padding: '0.5rem 1rem', borderRadius: '6px', fontSize: '0.9rem' }}>
                    Open in new tab
                  </a>
                </>
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexDirection: 'column', gap: '1rem', padding: '2rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '4rem' }}>💬</div>
                  <div>Manual practice mode</div>
                  <div style={{ maxWidth: '300px' }}>Type what the founder would say. The AI partner will respond live.</div>
                </div>
              )}
            </div>

            {isManual && (
              <div className="manual-chat">
                <form onSubmit={sendMessage} style={{ display: 'flex', gap: '0.75rem' }}>
                  <select value={role} onChange={(e) => setRole(e.target.value as 'end_user' | 'agent')} style={{ padding: '0.75rem', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}>
                    <option value="end_user">Founder</option>
                    <option value="agent">Partner</option>
                  </select>
                  <input
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="Type your response..."
                    style={{ flex: 1, padding: '0.75rem', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '8px', color: 'white' }}
                    disabled={isLoading}
                  />
                  <button type="submit" disabled={isLoading || !manualInput.trim()} style={{ background: 'var(--yc-orange)', color: 'white', padding: '0 2rem', border: 'none', borderRadius: '8px' }}>
                    Send
                  </button>
                </form>
              </div>
            )}

            <div className="transcript">
              {interview.transcript.map((entry, i) => (
                <div key={i} className={`transcript-entry ${entry.role}`}>
                  <div className="transcript-bubble">
                    <strong style={{ textTransform: 'uppercase', fontSize: '0.75rem', opacity: 0.6 }}>{entry.role === 'end_user' ? 'Founder' : entry.role}</strong>
                    <div>{entry.text}</div>
                  </div>
                </div>
              ))}
              <div ref={transcriptEndRef} />
            </div>
          </div>

          <div className="sidebar">
            {interview.idea && (
              <div className="idea-card">
                <h3>Your idea, as heard</h3>
                <p style={{ marginTop: '1rem', fontSize: '1.1rem', lineHeight: 1.5 }}>{interview.idea}</p>
              </div>
            )}

            <div>
              <h3>Scores (live)</h3>
              <div className="score-grid">
                {Object.entries(interview.scores).map(([k, v]) => renderScore(k, v))}
              </div>
            </div>

            {interview.similar.length > 0 && (
              <div>
                <h3>Funded YC companies like yours</h3>
                <div className="company-grid" style={{ marginTop: '1rem' }}>
                  {interview.similar.map(renderCompany)}
                </div>
              </div>
            )}

            {interview.error && <div style={{ color: '#ef4444', padding: '1rem', background: '#450a0a', borderRadius: '8px' }}>{interview.error}</div>}
            {interview.status === 'waiting' && <div className="status-waiting">Waiting for connection...</div>}
          </div>
        </div>
        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  return <div className="app">Loading...</div>;
}

export default App;
