export type Difficulty = 'easy' | 'medium' | 'hard';

export type QuestionCategory =
  | 'Math'
  | 'Logic'
  | 'Words'
  | 'Science'
  | 'Trivia'
  | 'Patterns';

export interface Question {
  id: string;
  question: string;
  options: string[];
  correctAnswer: number;
  category: QuestionCategory;
  difficulty: Difficulty;
}

export interface GameResult {
  score: number;
  correctAnswers: number;
  attemptedQuestions: number;
  xpEarned: number;
  date: string;
  createdAt: string;
}

export interface UserStats {
  username: string;
  xp: number;
  level: number;
  streak: number;
  highestScore: number;
  lastPlayedDate: string | null;
  todayBestScore: number;
  todayDate: string | null;
  totalGamesPlayed: number;
  totalCorrectAnswers: number;
  totalCorrectAnswers: number;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  xp: number;
  playerId: string | null;
  userId: string | null;
  userId: string | null;
  streak: number;
  playerId: string | null;
export interface AuthUser {
  id: string;
  email: string;
}

}

export interface AuthUser {
  id: string;
  email: string;
}

export type Theme = 'light' | 'dark';
