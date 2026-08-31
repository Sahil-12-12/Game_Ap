import type { GameResult, LeaderboardEntry, Question, UserStats } from '@/types';
import { shuffle } from '@/utils/format';
import { computeStreak, getTodayDateString } from '@/utils/streak';
import { getLevelFromXp } from '@/utils/levels';

const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'dc_api_token';

function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore quota errors */
  }
}

const DEFAULT_USER: UserStats = {
  username: 'Guest',
  xp: 0,
  level: 1,
  streak: 0,
  highestScore: 0,
  lastPlayedDate: null,
  todayBestScore: 0,
  todayDate: null,
  totalGamesPlayed: 0,
};

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'omit',
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Request failed (${res.status})`;
    try {
      const err = JSON.parse(text);
      message = err.error || err.message || message;
    } catch {
      message = text || message;
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

async function ensureAuth(): Promise<void> {
  let token = getToken();
  if (token) {
    try {
      await apiRequest<any>('/users/me');
      return;
    } catch {
      setToken(null);
    }
  }
  const data = await apiRequest<{ token: string; user: any }>('/users/guest', {
    method: 'POST',
  });
  setToken(data.token);
}

function mapUserToStats(u: any): UserStats {
  return {
    username: u.username,
    xp: u.xp ?? 0,
    level: u.level ?? 1,
    streak: u.streak ?? 0,
    highestScore: u.highestScore ?? 0,
    lastPlayedDate: u.lastPlayedDate ?? null,
    todayBestScore: u.todayBestScore ?? 0,
    todayDate: u.todayDate ?? null,
    totalGamesPlayed: u.totalGamesPlayed ?? 0,
  };
}

function writeStats(stats: UserStats): void {
  try {
    localStorage.setItem('dc_user_stats', JSON.stringify(stats));
  } catch {
    /* ignore quota errors */
  }
}

function readStats(): UserStats {
  try {
    const raw = localStorage.getItem('dc_user_stats');
    return raw ? JSON.parse(raw) : DEFAULT_USER;
  } catch {
    return DEFAULT_USER;
  }
}

export const api = {
  async getQuestions(): Promise<Question[]> {
    const data = await apiRequest<{ questions: any[] }>('/questions');
    const mapped: Question[] = data.questions.map((q) => ({
      id: String(q._id),
      question: q.question,
      options: q.options,
      correctAnswer: q.correctAnswer,
      category: q.category as Question['category'],
      difficulty: q.difficulty as Question['difficulty'],
    }));
    return shuffle(mapped);
  },

  async getUserStats(): Promise<UserStats> {
    await ensureAuth();
    try {
      const data = await apiRequest<{ user: any }>('/users/me');
      const stats = mapUserToStats(data.user);
      writeStats(stats);
      return stats;
    } catch {
      return readStats();
    }
  },

  async getResults(): Promise<GameResult[]> {
    await ensureAuth();
    try {
      const data = await apiRequest<{ results: any[] }>('/game/history');
      return data.results.map((r) => ({
        score: r.score,
        correctAnswers: r.correctAnswers,
        attemptedQuestions: r.attemptedQuestions,
        xpEarned: r.xpEarned,
        date: r.date,
        createdAt: r.createdAt || r.created_at || new Date().toISOString(),
      }));
    } catch {
      return [];
    }
  },

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const data = await apiRequest<{ entries: any[] }>('/leaderboard?scope=all');
    return data.entries.map((e, i) => ({
      rank: e.rank ?? i + 1,
      username: e.username,
      score: e.score,
      xp: e.xp,
      streak: e.streak,
    }));
  },

  async getDailyLeaderboard(): Promise<LeaderboardEntry[]> {
    const data = await apiRequest<{ entries: any[] }>('/leaderboard?scope=daily');
    return data.entries.map((e, i) => ({
      rank: e.rank ?? i + 1,
      username: e.username,
      score: e.score,
      xp: e.xp,
      streak: e.streak,
    }));
  },

  async submitScore(result: {
    score: number;
    correctAnswers: number;
    attemptedQuestions: number;
    xpEarned: number;
  }): Promise<{ stats: UserStats; result: GameResult }> {
    await ensureAuth();
    const data = await apiRequest<{
      stats: any;
      result: any;
    }>('/game/submit', {
      method: 'POST',
      body: JSON.stringify(result),
    });
    const stats = mapUserToStats(data.stats);
    writeStats(stats);
    return {
      stats,
      result: {
        score: data.result.score,
        correctAnswers: data.result.correctAnswers,
        attemptedQuestions: data.result.attemptedQuestions,
        xpEarned: data.result.xpEarned,
        date: data.result.date,
        createdAt: data.result.createdAt || data.result.created_at || new Date().toISOString(),
      },
    };
  },

  resetProgress(): void {
    setToken(null);
    try {
      localStorage.removeItem('dc_user_stats');
    } catch {
      /* ignore */
    }
  },
};
