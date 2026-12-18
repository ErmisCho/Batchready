import { useState, useEffect, useRef, useCallback } from 'react';
import type { FormEvent } from 'react';
import './App.css';
import AgentsBar from './AgentsBar';
import PhoneQR from './PhoneQR';

// Phones let only one thing use the camera: leave it to the call window.
const isPhone = window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
import type { Interview, Score, Company, Task, HistoryItem } from './types';

const API_BASE = '/api';

const HISTORY_KEY = 'batchready.history';

const MAX_HISTORY = 20;

async function api(path: string, init: RequestInit = {}): Promise<any> {
  const headers = new Headers(init.headers);
  headers.set('ngrok-skip-browser-warning', '1');
  if (init.method === 'POST' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const config: RequestInit = { ...init, headers };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, config);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    await reportClientError(`fetch-${path}`, msg).catch(() => {});
    throw new Error('The server is busy, please try again in a few seconds.');
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    let bodyText = '';
    try {
      bodyText = await res.text();
      let json;
      try {
        json = JSON.parse(bodyText);
      } catch (_) {}
      if (json && typeof json === 'object' && json.detail) {
        detail = json.detail;
      } else if (bodyText) {
        detail = bodyText.slice(0, 120);
      }
    } catch (_) {}
    await reportClientError(`api-${path}`, `${res.status} ${detail.slice(0, 200)}`).catch(() => {});
    throw new Error(detail);
  }

  if (res.headers.get('content-type')?.includes('application/json')) {
    return res.json();
  }
  const text = await res.text();
  if (text) {
    await reportClientError(`api-${path}`, `unexpected non-json: ${text.slice(0, 100)}`).catch(() => {});
    throw new Error('The server is busy, please try again in a few seconds.');
  }
  return null;
}

async function reportClientError(where: string, message: string) {
  try {
    await fetch(`${API_BASE}/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'ngrok-skip-browser-warning': '1' },
      body: JSON.stringify({ where, message: message.slice(0, 300) }),
    });
  } catch (_) {}
}

function loadHistory(): string[] {
  try {
    const stored = localStorage.getItem(HISTORY_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (_) {
    return [];
  }
}

function saveHistory(ids: string[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(ids));
  } catch (_) {}
}

function App() {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  const [interview, setInterview] = useState<Interview | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [role, setRole] = useState<'end_user' | 'agent'>('end_user');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [seenList, setSeenList] = useState<string[]>([]);

  useEffect(() => {
    const handleHashChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    const handleError = (e: ErrorEvent) => {
      reportClientError('window.onerror', e.message + ' ' + (e.filename || '')).catch(() => {});
    };
    const handleRejection = (e: PromiseRejectionEvent) => {
      reportClientError('unhandledrejection', String(e.reason)).catch(() => {});
    };
    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  const currentPath = hash.replace('#', '');
  const isHome = currentPath === '/' || currentPath === '';
  const liveMatch = currentPath.match(/^\/live\/(.+)$/);
  const reportMatch = currentPath.match(/^\/report\/(.+)$/);
  const liveId = liveMatch ? liveMatch[1] : null;
  const reportId = reportMatch ? reportMatch[1] : null;

  const loadHistoryList = async () => {
    const ids = loadHistory();
    if (!ids.length) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const items: HistoryItem[] = await api(`/history?ids=${ids.join(',')}`);
      setHistory(items);
    } catch (e) {
      setError('Could not load history');
    } finally {
      setHistoryLoading(false);
    }
  };

  const addToHistory = (id: string) => {
    let ids = loadHistory();
    ids = [id, ...ids.filter(x => x !== id)].slice(0, MAX_HISTORY);
    saveHistory(ids);
  };

  const fetchInterview = async (id: string) => {
    try {
      const data: Interview = await api(`/interviews/${id}`);
      setInterview(data);
      if (data.seen) setSeenList(data.seen);
      if (data.report && (liveId || reportId)) {
        window.location.hash = `/report/${id}`;
      }
      if ((data.status === 'done' || data.status === 'failed') && liveId) {
        window.location.hash = `/report/${id}`;
      }
      return data;
    } catch (e: any) {
      setError(e.message || 'Failed to load interview');
      return null;
    }
  };

  const startInterview = async (manual: boolean, previousId?: string, avatar = localStorage.getItem('batchready.avatar') === '1') => {
    setIsLoading(true);
    setError('');
    try {
      const body: any = { manual, avatar: avatar && !manual };
      localStorage.setItem('batchready.avatar', avatar && !manual ? '1' : '0');
      if (previousId) body.previous_id = previousId;
      if (meetingUrl.trim()) body.meeting_url = meetingUrl.trim();
      const data: Interview = await api('/interviews', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setInterview(data);
      addToHistory(data.id);
      window.location.hash = `/live/${data.id}`;
    } catch (e: any) {
      if (e.message.includes('503') || e.message.includes('502')) {
        setError('Service is busy. Try typed mode instead.');
      } else {
        setError(e.message || 'Failed to start interview');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const setupEventSource = (id: string, isReport = false) => {
    if (eventSourceRef.current) eventSourceRef.current.close();
    const es = new EventSource(`${API_BASE}/interviews/${id}/events`);
    eventSourceRef.current = es;
    es.onmessage = (e) => {
      try {
        const data: Interview = JSON.parse(e.data);
        setInterview(data);
        if (data.seen) setSeenList(data.seen);
        if (data.report && (liveId || reportId || isReport)) {
          window.location.hash = `/report/${data.id}`;
        }
        if (data.status === 'done' || data.status === 'failed') {
          es.close();
          eventSourceRef.current = null;
          window.location.hash = `/report/${data.id}`;
        }
      } catch (_) {}
    };
    es.onerror = () => {
      // The server closes each stream after 25 s; reconnect unless this page has moved on.
      es.close();
      if (eventSourceRef.current !== es) return;
      eventSourceRef.current = null;
      setTimeout(() => {
        if (eventSourceRef.current === null && window.location.hash.endsWith(id)) setupEventSource(id, isReport);
      }, 1500);
    };
  };

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveId || !manualInput.trim() || !interview) return;
    setIsLoading(true);
    try {
      await api(`/interviews/${liveId}/say`, {
        method: 'POST',
        body: JSON.stringify({ role, text: manualInput.trim() }),
      });
      setManualInput('');
      await fetchInterview(liveId);
    } catch (e: any) {
      setError(e.message || 'Failed to send message');
    } finally {
      setIsLoading(false);
    }
  };

  const endInterview = async () => {
    if (!liveId || !interview) return;
    setIsLoading(true);
    try {
      await api(`/interviews/${liveId}/end`, { method: 'POST' });
      await fetchInterview(liveId);
    } catch (e: any) {
      setError(e.message || 'Failed to end interview');
    } finally {
      setIsLoading(false);
    }
  };

  const captureAndSendFrame = useCallback(async (id: string, isManualButton = false) => {
    if (!videoRef.current || !streamRef.current) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const maxWidth = 640;
    let { videoWidth: w, videoHeight: h } = videoRef.current;
    if (w > maxWidth) {
      h = Math.round((h * maxWidth) / w);
      w = maxWidth;
    }
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(videoRef.current, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
    try {
      await api(`/interviews/${id}/frame`, {
        method: 'POST',
        body: JSON.stringify({ image: dataUrl }),
      });
      if (isManualButton) {
        setSeenList(prev => ['Just showed a frame (partner will note it)', ...prev]);
      }
    } catch (_) {}
  }, []);

  const startCamera = async (id: string) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      frameIntervalRef.current = window.setInterval(() => {
        captureAndSendFrame(id);
      }, 12000);
    } catch (_) {
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (frameIntervalRef.current) {
      clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    const id = liveId || reportId;
    if (!id) return;
    setupEventSource(id, !!reportId);
    if (liveId && !isPhone) startCamera(liveId);
    return () => {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      if (liveId) stopCamera();
    };
  }, [liveId, reportId]);

  useEffect(() => {
    if (transcriptEndRef.current) {
      const box = transcriptEndRef.current.parentElement;
      if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [interview?.transcript]);

  useEffect(() => {
    if (isHome) {
      loadHistoryList();
    }
  }, [isHome]);

  const renderScore = (key: string, scoreData: Score | undefined, previousScores?: Record<string, number | null> | null) => {
    const s = scoreData || { score: null, evidence: null, note: null };
    const percent = s.score ? (s.score / 5) * 100 : 0;
    const color = s.score && s.score >= 4 ? 'var(--success)' : s.score && s.score >= 3 ? 'var(--warning)' : 'var(--yc-orange)';
    const displayScore = s.score ?? 'listening...';
    const showBar = s.score !== null;
    let delta: React.ReactNode = null;
    if (previousScores && previousScores[key] !== undefined && previousScores[key] !== null && s.score !== null) {
      const prev = previousScores[key]!;
      const diff = s.score - prev;
      const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '';
      const deltaColor = diff > 0 ? 'var(--success)' : diff < 0 ? 'var(--danger)' : 'var(--text-muted)';
      delta = <span style={{ fontSize: '0.8rem', marginLeft: '0.5rem', color: deltaColor }}>{prev} → {s.score} {arrow}</span>;
    }
    return (
      <div key={key} className="score-card">
        <div className="score-header">
          <span style={{ textTransform: 'capitalize' }}>{key}</span>
          <span style={{ fontWeight: 600, color }}>{displayScore}{delta}</span>
        </div>
        <div className="score-bar">
          {showBar ? (
            <div className="score-fill" style={{ width: `${percent}%`, background: color }} />
          ) : (
            <div style={{ height: '100%', background: 'var(--border)', opacity: 0.4 }} />
          )}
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

  const renderTask = (task: Task, isReport = false) => {
    const isRunning = task.status === 'running';
    const isFailed = task.status === 'failed';
    const resultLines = task.result ? task.result.split('\n') : [];

    const renderResultLine = (line: string, idx: number) => {
      let processed = line.trim();
      if (!processed) return null;

      processed = processed.replace(/\[\[(\d+)\]\]/g, '<sup>$1</sup>');
      processed = processed.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

      if (processed.startsWith('- ')) {
        return (
          <li key={idx} dangerouslySetInnerHTML={{ __html: processed.slice(2) }} />
        );
      }
      return (
        <div key={idx} dangerouslySetInnerHTML={{ __html: processed }} />
      );
    };

    return (
      <div key={task.id} className={`task-card ${isRunning ? 'running' : ''} ${isFailed ? 'failed' : ''}`}>
        <div className="task-header">
          <div style={{ fontWeight: 600 }}>{task.title}</div>
          {isRunning && <span className="spinner">⟳</span>}
          {isRunning && <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>researching...</span>}
        </div>
        {task.query && !isReport && (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem', fontStyle: 'italic' }}>
            {task.query}
          </div>
        )}
        {resultLines.length > 0 && (
          <div className="task-result" style={{ marginTop: '1rem' }}>
            <ul style={{ paddingLeft: '1.25rem', margin: '0.5rem 0' }}>
              {resultLines.map((line, idx) => renderResultLine(line, idx))}
            </ul>
          </div>
        )}
        {task.sources && task.sources.length > 0 && (
          <div className="task-sources" style={{ marginTop: '1rem', fontSize: '0.8rem' }}>
            <div style={{ color: 'var(--text-muted)', marginBottom: '0.25rem' }}>Sources</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {task.sources.map((src, idx) => {
                try {
                  const url = new URL(src.startsWith('http') ? src : 'https://' + src);
                  const host = url.hostname.replace('www.', '');
                  return (
                    <a
                      key={idx}
                      href={src}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--yc-orange)', textDecoration: 'none', fontSize: '0.8rem' }}
                    >
                      {host}
                    </a>
                  );
                } catch {
                  return <span key={idx}>{src}</span>;
                }
              })}
            </div>
          </div>
        )}
        {isFailed && <div style={{ color: '#ef4444', fontSize: '0.85rem', marginTop: '0.5rem' }}>Failed</div>}
      </div>
    );
  };

  const dismissError = () => setError('');

  if (error) {
    return (
      <div className="app error-banner-container">
        <div className="error-banner">
          {error}
          <button onClick={dismissError} style={{ marginLeft: '1rem', background: 'transparent', border: 'none', color: 'white', cursor: 'pointer' }}>×</button>
        </div>
        <div style={{ padding: '2rem', textAlign: 'center' }}>
          <button onClick={() => { setError(''); window.location.hash = '#/'; }} className="manual-btn">
            Return home
          </button>
        </div>
      </div>
    );
  }

  if (isHome) {
    return (
      <div className="app home">
        <div>
          <h1 style={{ color: 'white' }}>Rehearse your YC interview with an AI partner</h1>
          <p style={{ fontSize: '1.35rem', maxWidth: '32ch', color: 'var(--text-muted)', margin: '1rem auto 2rem' }}>
            Pitch live or type your answers. Get real-time scores, YC comps, and a full partner report.
          </p>
          <div style={{ display: 'flex', gap: '2.5rem', justifyContent: 'center', maxWidth: '620px', margin: '2rem auto', fontSize: '1.1rem', color: 'var(--text-muted)' }}>
            <div>Pitch on a live video call</div>
            <div>Scored against 6,260 funded YC startups</div>
            <div>Get a partner-grade verdict</div>
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button onClick={() => startInterview(false, undefined, true)} disabled={isLoading} className="start-btn">
              {isLoading ? 'Starting...' : 'Face-to-face interview'}
            </button>
            <button onClick={() => startInterview(false, undefined, false)} disabled={isLoading} className="manual-btn">
              Voice call (Mazed)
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

        <div style={{ width: '100%', maxWidth: '780px', margin: '3rem auto 0' }}>
          <h2 style={{ marginBottom: '1rem', color: 'white' }}>Your interviews</h2>
          {historyLoading && <div style={{ color: 'var(--text-muted)' }}>Loading...</div>}
          {!historyLoading && history.length === 0 && <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No previous interviews yet.</div>}
          {history.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {history.map((item) => {
                const verdict = item.verdict ? (
                  <span className={`verdict-badge ${item.verdict === 'likely invite' ? 'likely' : item.verdict === 'borderline' ? 'borderline' : 'not-yet'}`}>
                    {item.verdict.toUpperCase()}
                  </span>
                ) : null;
                const statusLabel = item.status === 'waiting' || item.status === 'live' ? ' (live)' : '';
                return (
                  <a
                    key={item.id}
                    href={item.status === 'waiting' || item.status === 'live' ? `#/live/${item.id}` : `#/report/${item.id}`}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--card)', padding: '1rem 1.25rem', borderRadius: '12px', border: '1px solid var(--border)', color: 'white', textDecoration: 'none' }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500 }}>{item.idea || 'Untitled'}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                      {verdict}
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{statusLabel}</div>
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </div>

        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  if (reportId && interview) {
    const r = interview.report;
    const prev = interview.previous;
    const isQuick = r?.quality === 'quick';
    const verdictClass = r && (r.verdict === 'likely invite' ? 'likely' : r.verdict === 'borderline' ? 'borderline' : 'not-yet');
    const hasVsPrevious = r && r.vs_previous;
    return (
      <div className="app report-container">
        <div>
          {r && <div className={`verdict-badge ${verdictClass}`}>{r.verdict.toUpperCase()}</div>}
          {isQuick && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.95rem', marginBottom: '1rem' }}>
              <span>Quick verdict. The full partner review is coming...</span>
              <span style={{ animation: 'spin 1s linear infinite' }}>⟳</span>
            </div>
          )}
          {r && <h1>{r.headline}</h1>}
          {r && <p style={{ fontSize: '1.35rem', color: 'var(--text-muted)', marginTop: '1rem' }}>{r.one_liner}</p>}
        </div>

        {hasVsPrevious && r && r.vs_previous && (
          <div style={{ background: '#052e16', border: '1px solid #22c55e', borderRadius: '12px', padding: '1.25rem', color: 'var(--success)' }}>
            <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Since your last attempt</div>
            <div>{r.vs_previous}</div>
          </div>
        )}

        <div>
          <h2>Scores</h2>
          <div className="score-grid">
            {r && Object.entries(r.scores).map(([k, v]) => renderScore(k, v, prev ? prev.scores : null))}
          </div>
        </div>

        {r && (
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
        )}

        {r && (
          <div>
            <h2>The question a partner would still ask</h2>
            <p style={{ fontSize: '1.25rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>{r.next_question}</p>
          </div>
        )}

        {r && interview.similar.length > 0 && (
          <div>
            <h2>Similar funded YC companies</h2>
            <div className="company-grid">
              {interview.similar.map(renderCompany)}
            </div>
          </div>
        )}

        {interview.seen && interview.seen.length > 0 && (
          <div>
            <h2>What you showed</h2>
            <div style={{ background: 'var(--card)', borderRadius: '12px', padding: '1.5rem', border: '1px solid var(--border)' }}>
              <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                {interview.seen.slice().reverse().map((note, i) => (
                  <li key={i} style={{ marginBottom: '0.75rem', color: 'var(--text-muted)' }}>{note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem', flexWrap: 'wrap' }}>
          <button
            onClick={async () => {
              try {
                await startInterview(false, reportId!);
              } catch (e: any) {
                if (e.message.includes('50')) {
                  try {
                    await startInterview(true, reportId!);
                  } catch (e2: any) {
                    setError(e2.message || 'Could not start follow-up interview');
                  }
                } else {
                  setError(e.message || 'Could not start follow-up interview');
                }
              }
            }}
            disabled={isLoading}
            className="start-btn"
            style={{ padding: '0.75rem 2rem' }}
          >
            Interview again with this idea
          </button>
          <button onClick={() => { window.location.hash = '#/'; setInterview(null); }} className="manual-btn">
            New interview
          </button>
          <button onClick={() => { window.location.hash = '#/'; }} className="manual-btn">
            Your interviews
          </button>
          <button onClick={() => { navigator.clipboard.writeText(window.location.href); alert('Link copied'); }} style={{ padding: '0.75rem 2rem', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '9999px' }}>
            Copy link
          </button>
        </div>
        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  if (liveId && interview) {
    const isManual = !interview.join_url;
    const isEnded = interview.status === 'scoring' || interview.status === 'done' || interview.status === 'failed';
    return (
      <div className="app" style={{ padding: '1rem' }}>
        <div className="live-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ color: 'white' }}>Batchready Live</h2>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button onClick={endInterview} disabled={isLoading || interview.status === 'scoring'} style={{ background: 'var(--yc-orange)', color: 'white', padding: '0.6rem 1.5rem', borderRadius: '9999px', border: 'none' }}>
              {interview.status === 'scoring' ? 'Partners deliberating...' : 'End interview & get verdict'}
            </button>
            <button onClick={() => { window.location.hash = '#/'; }} className="manual-btn">Exit</button>
          </div>
        </div>

        {!isManual && !isEnded && (
          <div className="step-strip">
            <div className={`step ${!interview.transcript.some(t => t.role === 'end_user' || t.role === 'agent') ? 'active' : ''}`}>
              <div className="step-number">1</div>
              <div>Click <strong>Start call</strong> or <strong>Join</strong> in the video window and allow your camera</div>
            </div>
            <div className="step">
              <div className="step-number">2</div>
              <div>Pitch like it&apos;s the real YC interview</div>
            </div>
            <div className="step">
              <div className="step-number">3</div>
              <div>End interview for your verdict</div>
            </div>
            <div className="step" style={{ opacity: 0.6, fontSize: '0.95rem' }}>
              Tip: ask the partner to look something up, like your competitors.
            </div>
          </div>
        )}
        <AgentsBar agents={interview.agents} provider={interview.provider} />
        <div className="live-container">
          <div className="call-panel">
            <div className="call-frame" style={{ position: 'relative' }}>
              {isEnded ? (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexDirection: 'column', gap: '1rem', padding: '2rem', textAlign: 'center', background: '#111' }}>
                  <div style={{ fontSize: '3.5rem' }}>Call ended</div>
                  <div>Your verdict is being written...</div>
                </div>
              ) : interview.join_url ? (
                <>
                  <iframe 
                    src={interview.join_url} 
                    allow="camera; microphone; autoplay; display-capture; fullscreen" 
                    style={{ width: '100%', height: '100%', border: 'none', minHeight: '420px' }} 
                  />
                  {!isPhone && (<>
                  <a href={interview.join_url} target="_blank" style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'rgba(0,0,0,0.7)', color: 'white', padding: '0.5rem 1rem', borderRadius: '6px', fontSize: '0.9rem', zIndex: 10 }}>
                    Open in new tab
                  </a>
                  <PhoneQR url={interview.join_url} />
                  </>)}
                </>
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexDirection: 'column', gap: '1rem', padding: '2rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '4rem' }}>💬</div>
                  <div>Manual practice mode</div>
                  <div style={{ maxWidth: '300px' }}>Type what the founder would say. The AI partner will respond live.</div>
                </div>
              )}
            </div>

            {isManual && !isEnded && (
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
              {interview.transcript
                .filter(entry => !['system', 'tool'].includes(entry.role))
                .map((entry, i) => {
                  const label = entry.role === 'agent' ? 'Partner' : entry.role === 'end_user' ? 'You' : entry.role;
                  return (
                    <div key={i} className={`transcript-entry ${entry.role}`}>
                      <div className="transcript-bubble">
                        <strong style={{ textTransform: 'uppercase', fontSize: '0.75rem', opacity: 0.6 }}>{label}</strong>
                        <div>{entry.text}</div>
                      </div>
                    </div>
                  );
                })}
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

            {(interview.seen && interview.seen.length > 0) || seenList.length > 0 && (
              <div className="seen-panel">
                <h3>What the partner saw</h3>
                <div style={{ background: 'var(--card)', borderRadius: '8px', padding: '1rem', fontSize: '0.9rem', maxHeight: '200px', overflowY: 'auto' }}>
                  {(seenList.length > 0 ? seenList : interview.seen || []).slice(0, 6).map((note, i) => (
                    <div key={i} style={{ padding: '0.5rem 0', borderBottom: i < 5 ? '1px solid var(--border)' : 'none', color: 'var(--text-muted)' }}>
                      {note}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {cameraActive && !isEnded && (
              <div style={{ background: 'var(--card)', borderRadius: '12px', padding: '1rem', border: '1px solid var(--border)' }}>
                <h3 style={{ marginBottom: '0.75rem' }}>Camera preview</h3>
                <video ref={videoRef} style={{ width: '100%', borderRadius: '8px', display: 'block', maxHeight: '160px', objectFit: 'cover' }} muted playsInline />
                <button onClick={() => captureAndSendFrame(liveId!, true)} style={{ marginTop: '0.75rem', width: '100%', padding: '0.5rem', background: 'var(--yc-orange)', color: 'white', border: 'none', borderRadius: '6px', fontSize: '0.9rem' }}>
                  Show this to partner
                </button>
              </div>
            )}

            {interview.tasks && interview.tasks.length > 0 && (
              <div className="tasks-panel">
                <h3>Delegated to the team</h3>
                <div className="task-list">
                  {interview.tasks.slice().reverse().map(t => renderTask(t))}
                </div>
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

            {interview.tasks && interview.tasks.length > 0 && (
              <div className="tasks-panel">
                <h3>Research the team did during your interview</h3>
                <div className="task-list">
                  {interview.tasks.slice().reverse().map(t => renderTask(t, true))}
                </div>
              </div>
            )}

            {interview.error && <div style={{ color: '#ef4444', padding: '1rem', background: '#450a0a', borderRadius: '8px' }}>{interview.error}</div>}
            {interview.status === 'waiting' && <div className="status-waiting">Click <b>Start call</b> or <b>Join</b> in the video window, then pitch. Scores appear after your first answer.</div>}
          </div>
        </div>
        <footer>Not affiliated with Y Combinator.</footer>
      </div>
    );
  }

  return <div className="app">Loading...</div>;
}

export default App;
