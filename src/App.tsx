import { useCallback, useState } from 'react';
import { HomePage } from '@/pages/HomePage';
import { GamePage, type GameOutcome } from '@/pages/GamePage';
import { ResultPage } from '@/pages/ResultPage';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { BottomNav, type Page } from '@/components/BottomNav';
import { useTheme } from '@/hooks/useTheme';
import { useUserStats } from '@/hooks/useUserStats';
import { api } from '@/services/api';

type Route = Page | 'result';

export default function App() {
  const { theme, toggle } = useTheme();
  const { stats, refresh } = useUserStats();
  const [route, setRoute] = useState<Route>('home');
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const navigate = useCallback((p: Page) => {
    setRoute(p);
    if (p !== 'game') setOutcome(null);
  }, []);

  const handleFinish = useCallback(
    async (o: GameOutcome) => {
      setSaving(true);
      setSaveError(false);
      try {
        await api.submitScore(o);
        setOutcome(o);
        await refresh();
        setRoute('result');
      } catch {
        setSaveError(true);
        setOutcome(o);
        setRoute('result');
      } finally {
        setSaving(false);
      }
    },
    [refresh]
  );

  const exitToHome = useCallback(() => {
    setOutcome(null);
    setSaveError(false);
    setRoute('home');
  }, []);

  return (
    <div className="min-h-screen bg-ink-100 dark:bg-ink-950">
      {route === 'home' && (
        <HomePage stats={stats} theme={theme} onToggleTheme={toggle} onNavigate={navigate} />
      )}
      {route === 'game' && (
        <GamePage onFinish={handleFinish} onExit={exitToHome} />
      )}
      {route === 'result' && outcome && (
        <ResultPage
          outcome={outcome}
          stats={stats}
          saving={saving}
          saveError={saveError}
          onPlayAgain={() => setRoute('game')}
          onHome={() => setRoute('home')}
          onLeaderboard={() => setRoute('leaderboard')}
          onExit={exitToHome}
        />
      )}
      {route === 'leaderboard' && (
        <LeaderboardPage onExit={exitToHome} />
      )}

      <BottomNav current={route === 'result' ? 'home' : (route as Page)} onNavigate={navigate} />
    </div>
  );
}
