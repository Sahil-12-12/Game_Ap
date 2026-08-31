import { supabase } from '@/lib/supabase';
import type { GameResult, LeaderboardEntry, Question, UserStats } from '@/types';
import { shuffle } from '@/utils/format';
import { computeStreak, getTodayDateString } from '@/utils/streak';
import { getLevelFromXp } from '@/utils/levels';

const GUEST_ID_KEY = 'dc_guest_player_id';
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
  totalCorrectAnswers: 0,
};

function getGuestPlayerId(): string | null {
  try {
    return localStorage.getItem(GUEST_ID_KEY);
  } catch {
    return null;
  }
}

function setGuestPlayerId(id: string): void {
  try {
    localStorage.setItem(GUEST_ID_KEY, id);
  } catch {
    /* ignore */
  }
}

function clearGuestPlayerId(): void {
  try {
    localStorage.removeItem(GUEST_ID_KEY);
  } catch {
    /* ignore */
  }
}

function writeStatsCache(stats: UserStats): void {
  try {
    localStorage.setItem(STATS_CACHE_KEY, JSON.stringify(stats));
  } catch {
    /* ignore */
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
    totalCorrectAnswers: p.total_correct_answers ?? 0,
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

async function getAuthUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

/**
 * Creates or retrieves a player profile for a registered (authenticated) user.
 * Called during sign-up / sign-in to link the auth user to a players row.
 */
export async function ensurePlayerProfile(
  authUserId: string,
  email: string,
  username?: string
): Promise<string> {
  // Check if a player profile already exists for this auth user
  const { data: existing } = await supabase
    .from('players')
    .select('id')
    .eq('user_id', authUserId)
    .maybeSingle();

  if (existing) return existing.id;

  // No profile yet — create one. If username is provided (sign-up), use it.
  // Otherwise (sign-in without prior profile), derive from email.
  const name = username || email.split('@')[0].slice(0, 20) || 'Player';

  const { data, error } = await supabase
    .from('players')
    .insert({ username: name, user_id: authUserId, email })
    .select('id')
    .single();

  if (error || !data) {
    // Unique constraint on username — retry with a suffix
    const retryName = `${name}${Math.floor(Math.random() * 999)}`;
    const { data: retryData, error: retryErr } = await supabase
      .from('players')
      .insert({ username: retryName, user_id: authUserId, email })
      .select('id')
      .single();

    if (retryErr || !retryData) {
      throw new Error('Could not create player profile');
    }
    return retryData.id;
  }

  return data.id;
}

/**
 * Returns the player ID for the current session.
 * - If the user is authenticated, returns their linked player profile ID.
 * - If guest, creates/retrieves a temporary guest player profile.
 */
async function resolvePlayerId(): Promise<{ playerId: string; isGuest: boolean }> {
  const authUserId = await getAuthUserId();

  if (authUserId) {
    const { data } = await supabase
      .from('players')
      .select('id')
      .eq('user_id', authUserId)
      .maybeSingle();

    if (data) return { playerId: data.id, isGuest: false };

    // Auth user without a profile yet — shouldn't normally happen because
    // ensurePlayerProfile runs during sign-in, but handle gracefully.
    const { data: authUser } = await supabase.auth.getUser();
    const email = authUser.user?.email ?? '';
    const id = await ensurePlayerProfile(authUserId, email);
    return { playerId: id, isGuest: false };
  }

  // Guest mode
  const existing = getGuestPlayerId();
  if (existing) return { playerId: existing, isGuest: true };

  const username = randomGuestName();
  const { data, error } = await supabase
    .from('players')
    .insert({ username })
    .select('id')
    .single();

  if (error || !data) throw new Error('Could not create guest player');
  setGuestPlayerId(data.id);
  return { playerId: data.id, isGuest: true };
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
      const { playerId } = await resolvePlayerId();
      const { data, error } = await supabase
        .from('players')
        .select('*')
        .eq('id', playerId)
        .maybeSingle();

      if (error || !data) return readStatsCache();

      const stats = mapPlayerToStats(data);
      writeStatsCache(stats);
      return stats;
    } catch {
      return readStatsCache();
    }
  },

  async getResults(): Promise<GameResult[]> {
    try {
      const { playerId } = await resolvePlayerId();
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
    } catch {
      return [];
    }
  },

  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const { data, error } = await supabase
      .from('players')
      .select('id, username, highest_score, xp, streak')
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
      playerId: e.id,
    }));
  },

  async getDailyLeaderboard(): Promise<LeaderboardEntry[]> {
    const today = getTodayDateString();
    const { data, error } = await supabase
      .from('game_results')
      .select('score, xp_earned, date, players!player_id(id, username, streak)')
      .eq('date', today)
      .order('score', { ascending: false })
      .limit(50);

    if (error) throw new Error('Could not load daily leaderboard');

    const bestByPlayer = new Map<string, LeaderboardEntry>();
    for (const r of data ?? []) {
      const player = r.players as any;
      const playerDbId = player?.id ?? '';
      const playerName = player?.username ?? 'Player';
      const playerStreak = player?.streak ?? 0;
      const existing = bestByPlayer.get(playerDbId);
      if (!existing || r.score > existing.score) {
        bestByPlayer.set(playerDbId, {
          rank: 0,
          username: playerName,
          score: r.score,
          xp: r.xp_earned,
          streak: playerStreak,
          playerId: playerDbId,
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
  }): Promise<{ stats: UserStats; result: GameResult; isGuest: boolean }> {
    const { playerId, isGuest } = await resolvePlayerId();

    // Anti-cheat: server-side validation of score vs attempts
    const maxPossible = result.attemptedQuestions * 10;
    if (result.score > maxPossible) {
      throw new Error('Score exceeds maximum possible for attempts');
    }
    if (result.correctAnswers > result.attemptedQuestions) {
      throw new Error('Correct answers exceed attempts');
    }
    if (result.xpEarned > result.correctAnswers * 10 + Math.floor(result.score / 2) + 1) {
      throw new Error('XP exceeds maximum possible for this game');
    }

    const today = getTodayDateString();

    const { data: player, error: playerErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', playerId)
      .maybeSingle();

    if (playerErr || !player) {
      throw new Error('Player profile not found');
    }

    // Compute new stats with streak logic
    const newXp = (player.xp ?? 0) + result.xpEarned;
    const newLevel = getLevelFromXp(newXp);
    const newStreak = computeStreak(player.last_played_date, player.streak ?? 0, today);
    const newHighest = Math.max(player.highest_score ?? 0, result.score);
    const isNewToday = player.today_date !== today;
    const newTodayBest = isNewToday
      ? result.score
      : Math.max(player.today_best_score ?? 0, result.score);
    const newTotalGames = (player.total_games ?? 0) + 1;
    const newTotalCorrect = (player.total_correct_answers ?? 0) + result.correctAnswers;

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
        total_correct_answers: newTotalCorrect,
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
      isGuest,
    };
  },

  async claimGuestProgress(authUserId: string, email: string): Promise<void> {
    const guestId = getGuestPlayerId();
    if (!guestId) return;

    const { data: guestPlayer } = await supabase
      .from('players')
      .select('*')
      .eq('id', guestId)
      .maybeSingle();

    if (!guestPlayer) {
      clearGuestPlayerId();
      return;
    }

    const { data: authPlayer } = await supabase
      .from('players')
      .select('id')
      .eq('user_id', authUserId)
      .maybeSingle();

    if (authPlayer) {
      await supabase
        .from('players')
        .update({
          xp: (guestPlayer.xp ?? 0),
          level: guestPlayer.level ?? 1,
          streak: guestPlayer.streak ?? 0,
          highest_score: guestPlayer.highest_score ?? 0,
          last_played_date: guestPlayer.last_played_date,
          today_best_score: guestPlayer.today_best_score ?? 0,
          today_date: guestPlayer.today_date,
          total_games: guestPlayer.total_games ?? 0,
          total_correct_answers: guestPlayer.total_correct_answers ?? 0,
        })
        .eq('id', authPlayer.id);

      await supabase
        .from('game_results')
        .update({ player_id: authPlayer.id })
        .eq('player_id', guestId);
    }

    clearGuestPlayerId();
  },

  resetProgress(): void {
    clearGuestPlayerId();
    try {
      localStorage.removeItem(STATS_CACHE_KEY);
    } catch {
      /* ignore */
    }
  },
};
