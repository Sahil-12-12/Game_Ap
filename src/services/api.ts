import { supabase } from '@/lib/supabase';
import type { GameResult, LeaderboardEntry, Question, UserStats } from '@/types';
import { shuffle } from '@/utils/format';
import { computeStreak, getTodayDateString } from '@/utils/streak';
import { getLevelFromXp } from '@/utils/levels';

const PLAYER_ID_KEY = 'dc_player_id';
const STATS_CACHE_KEY = 'dc_user_stats';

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

function getPlayerId(): string | null {
  try {
    return localStorage.getItem(PLAYER_ID_KEY);
  } catch {
    return null;
  }
}

function setPlayerId(id: string): void {
  try {
    localStorage.setItem(PLAYER_ID_KEY, id);
  } catch {
    /* ignore quota errors */
  }
}

function writeStatsCache(stats: UserStats): void {
  try {
    localStorage.setItem(STATS_CACHE_KEY, JSON.stringify(stats));
  } catch {
    /* ignore quota errors */
  }
}

function readStatsCache(): UserStats {
  try {
    const raw = localStorage.getItem(STATS_CACHE_KEY);
    return raw ? JSON.parse(raw) : DEFAULT_USER;
  } catch {
    return DEFAULT_USER;
  }
}

function mapPlayerToStats(p: any): UserStats {
  return {
    username: p.username,
    xp: p.xp ?? 0,
    level: p.level ?? 1,
    streak: p.streak ?? 0,
    highestScore: p.highest_score ?? 0,
    lastPlayedDate: p.last_played_date ?? null,
    todayBestScore: p.today_best_score ?? 0,
    todayDate: p.today_date ?? null,
    totalGamesPlayed: p.total_games ?? 0,
  };
}

function randomGuestName(): string {
  const adjectives = ['Swift', 'Bright', 'Clever', 'Bold', 'Calm', 'Keen', 'Wise', 'Quick'];
  const nouns = ['Fox', 'Owl', 'Hawk', 'Bear', 'Wolf', 'Cat', 'Raven', 'Lion'];
  const a = adjectives[Math.floor(Math.random() * adjectives.length)];
  const n = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(Math.random() * 1000);
  return `${a}${n}${num}`;
}

async function ensurePlayer(): Promise<string> {
  const existing = getPlayerId();
  if (existing) return existing;

  const username = randomGuestName();
  const { data, error } = await supabase
    .from('players')
    .insert({ username })
    .select('id')
    .single();

  if (error || !data) {
    throw new Error('Could not create player profile');
  }

  setPlayerId(data.id);
  return data.id;
}

export const api = {
  async getQuestions(): Promise<Question[]> {
    const { data, error } = await supabase
      .from('questions')
      .select('id, question, options, correct_answer, category, difficulty');

    if (error) throw new Error('Could not load questions');
    if (!data || data.length === 0) throw new Error('No questions available');

    const mapped: Question[] = data.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      correctAnswer: q.correct_answer,
      category: q.category as Question['category'],
      difficulty: q.difficulty as Question['difficulty'],
    }));
    return shuffle(mapped);
  },

  async getUserStats(): Promise<UserStats> {
    try {
      const playerId = await ensurePlayer();
      const { data, error } = await supabase
        .from('players')
        .select('*')
        .eq('id', playerId)
        .maybeSingle();

      if (error || !data) {
        return readStatsCache();
      }

      const stats = mapPlayerToStats(data);
      writeStatsCache(stats);
      return stats;
    } catch {
      return readStatsCache();
    }
  },

  async getResults(): Promise<GameResult[]> {
    const playerId = await ensurePlayer();
    const { data, error } = await supabase
      .from('game_results')
      .select('score, correct_answers, attempted, xp_earned, date, created_at')
      .eq('player_id', playerId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return [];

    return (data ?? []).map((r) => ({
      score: r.score,
      correctAnswers: r.correct_answers,
      attemptedQuestions: r.attempted,
      xpEarned: r.xp_earned,
      date: r.date,
      createdAt: r.created_at,
    }));
  },

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const { data, error } = await supabase
      .from('players')
      .select('username, highest_score, xp, streak')
      .order('highest_score', { ascending: false })
      .order('xp', { ascending: false })
      .limit(50);

    if (error) throw new Error('Could not load leaderboard');

    return (data ?? []).map((e, i) => ({
      rank: i + 1,
      username: e.username,
      score: e.highest_score ?? 0,
      xp: e.xp ?? 0,
      streak: e.streak ?? 0,
    }));
  },

  async getDailyLeaderboard(): Promise<LeaderboardEntry[]> {
    const today = getTodayDateString();
    const { data, error } = await supabase
      .from('game_results')
      .select('score, xp_earned, date, players!player_id(username, streak)')
      .eq('date', today)
      .order('score', { ascending: false })
      .limit(50);

    if (error) throw new Error('Could not load daily leaderboard');

    const bestByPlayer = new Map<string, LeaderboardEntry>();
    for (const r of data ?? []) {
      const playerName = (r.players as any)?.username ?? 'Player';
      const playerStreak = (r.players as any)?.streak ?? 0;
      const existing = bestByPlayer.get(playerName);
      if (!existing || r.score > existing.score) {
        bestByPlayer.set(playerName, {
          rank: 0,
          username: playerName,
          score: r.score,
          xp: r.xp_earned,
          streak: playerStreak,
        });
      }
    }

    const entries = Array.from(bestByPlayer.values()).sort((a, b) => b.score - a.score);
    return entries.map((e, i) => ({ ...e, rank: i + 1 }));
  },

  async submitScore(result: {
    score: number;
    correctAnswers: number;
    attemptedQuestions: number;
    xpEarned: number;
  }): Promise<{ stats: UserStats; result: GameResult }> {
    const playerId = await ensurePlayer();

    // Anti-cheat: score can't exceed attempted * 10, correct can't exceed attempted
    const maxPossible = result.attemptedQuestions * 10;
    if (result.score > maxPossible) {
      throw new Error('Score exceeds maximum possible for attempts');
    }
    if (result.correctAnswers > result.attemptedQuestions) {
      throw new Error('Correct answers exceed attempts');
    }

    const today = getTodayDateString();

    // Fetch current player row
    const { data: player, error: playerErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', playerId)
      .maybeSingle();

    if (playerErr || !player) {
      throw new Error('Player profile not found');
    }

    // Compute new stats
    const newXp = (player.xp ?? 0) + result.xpEarned;
    const newLevel = getLevelFromXp(newXp);
    const newStreak = computeStreak(player.last_played_date, player.streak ?? 0, today);
    const newHighest = Math.max(player.highest_score ?? 0, result.score);
    const isNewToday = player.today_date !== today;
    const newTodayBest = isNewToday
      ? result.score
      : Math.max(player.today_best_score ?? 0, result.score);
    const newTotalGames = (player.total_games ?? 0) + 1;

    // Insert game result
    const { error: insertErr } = await supabase.from('game_results').insert({
      player_id: playerId,
      score: result.score,
      correct_answers: result.correctAnswers,
      attempted: result.attemptedQuestions,
      xp_earned: result.xpEarned,
      date: today,
    });

    if (insertErr) throw new Error('Could not save game result');

    // Update player stats
    const { data: updated, error: updateErr } = await supabase
      .from('players')
      .update({
        xp: newXp,
        level: newLevel,
        streak: newStreak,
        highest_score: newHighest,
        last_played_date: today,
        today_best_score: newTodayBest,
        today_date: today,
        total_games: newTotalGames,
      })
      .eq('id', playerId)
      .select('*')
      .maybeSingle();

    if (updateErr || !updated) {
      throw new Error('Could not update player stats');
    }

    const stats = mapPlayerToStats(updated);
    writeStatsCache(stats);

    return {
      stats,
      result: {
        score: result.score,
        correctAnswers: result.correctAnswers,
        attemptedQuestions: result.attemptedQuestions,
        xpEarned: result.xpEarned,
        date: today,
        createdAt: new Date().toISOString(),
      },
    };
  },

  resetProgress(): void {
    try {
      localStorage.removeItem(PLAYER_ID_KEY);
      localStorage.removeItem(STATS_CACHE_KEY);
    } catch {
      /* ignore */
    }
  },
};
