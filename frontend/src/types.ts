export type Score = {
  score: number | null;
  evidence: string | null;
  note: string | null;
};

export type Company = {
  name: string;
  batch: string;
  one_liner: string;
  status: string;
  url: string;
  logo: string;
  why?: string;
};

export type TranscriptEntry = {
  role: 'agent' | 'end_user' | 'tool' | 'system';
  text: string;
};

export type Report = {
  verdict: 'likely invite' | 'borderline' | 'not yet';
  headline: string;
  scores: Record<string, Score>;
  improvements: { title: string; detail: string; inspired_by: string | null }[];
  one_liner: string;
  next_question: string;
  quality?: 'quick' | 'final';
  vs_previous?: string | null;
};

export type Task = {
  id: string;
  title: string;
  query: string;
  status: 'running' | 'done' | 'failed';
  result: string | null;
  sources: string[];
};

export type Interview = {
  id: string;
  session_id: string | null;
  join_url: string | null;
  status: 'waiting' | 'live' | 'scoring' | 'done' | 'failed';
  transcript: TranscriptEntry[];
  idea: string | null;
  similar: Company[];
  scores: Record<'clarity' | 'problem' | 'insight' | 'market' | 'progress' | 'team', Score>;
  report: Report | null;
  error: string | null;
  provider?: string;
  agents?: Record<string, { status: 'idle' | 'working' | 'done' | 'failed'; detail: string; at: number }>;
  seen?: string[];
  tasks?: Task[];
  previous?: {
    idea: string | null;
    verdict: string | null;
    scores: Record<string, number | null>;
  } | null;
  previous_id?: string | null;
};

export type HistoryItem = {
  id: string;
  idea: string | null;
  status: string;
  verdict: string | null;
  previous_id: string | null;
};
