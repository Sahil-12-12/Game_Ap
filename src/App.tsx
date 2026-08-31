import { useCallback, useState } from 'react';
import { HomePage } from '@/pages/HomePage';
import { GamePage, type GameOutcome } from '@/pages/GamePage';
import { ResultPage } from '@/pages/ResultPage';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { BottomNav, type Page } from '@/components/BottomNav';
import { AuthContext, type AuthContextValue } from '@/context/AuthContext';
import { useAuthProvider } from '@/hooks/useAuthProvider';
import { useTheme } from '@/hooks/useTheme';
import { useUserStats } from '@/hooks/useUserStats';
import { api } from '@/services/api';

type Route = Page | 'result' | 'login' | 'register';

export default function App() {
  const { theme, toggle } = useTheme();
  const auth = useAuthProvider();
  const { stats, refresh } = useUserStats();
  const [route, setRoute] = useState<Route>('home');
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [wasGuest, setWasGuest] = useState(false);

  const navigate = useCallback((p: Page) => {
    setRoute(p);
    if (p !== 'game') setOutcome(null);
  }, []);

  const handleFinish = useCallback(
    async (o: GameOutcome) => {
      setSaving(true);
      setSaveError(false);
      const wasLoggedIn = !!auth.user;
      try {
        const result = await api.submitScore(o);
        setWasGuest(result.isGuest && !wasLoggedIn);
        setOutcome(o);
        await refresh();
        setRoute('result');
      } catch {
        setSaveError(true);
        setWasGuest(!wasLoggedIn);
        setOutcome(o);
        setRoute('result');
      } finally {
        setSaving(false);
      }
    },
    [refresh, auth.user]
  );

  const exitToHome = useCallback(() => {
    setOutcome(null);
    setSaveError(false);
    setWasGuest(false);
    setRoute('home');
  }, []);

  const handleAuthSuccess = useCallback(() => {
    setRoute('home');
  }, []);

  const handleNavigate = useCallback(
    (p: Page) => {
      // Redirect profile to login if not authenticated
      if (p === 'profile' && !auth.user) {
        setRoute('login');
        return;
      }
      navigate(p);
    },
    [auth.user, navigate]
  );

  return (
    <AuthContext.Provider value={auth}>
      <div className="min-h-screen bg-ink-100 dark:bg-ink-950">
        {route === 'home' && (
          <HomePage
            stats={stats}
            theme={theme}
            onToggleTheme={toggle}
            onNavigate={handleNavigate}
            isLoggedIn={!!auth.user}
            onLogin={() => setRoute('login')}
            onRegister={() => setRoute('register')}
            onProfile={() => setRoute('profile')}
          />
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
            wasGuest={wasGuest && !auth.user}
            onPlayAgain={() => setRoute('game')}
            onHome={() => setRoute('home')}
            onLeaderboard={() => setRoute('leaderboard')}
            onCreateAccount={() => setRoute('register')}
            onExit={exitToHome}
          />
        )}
        {route === 'leaderboard' && (
          <LeaderboardPage onExit={exitToHome} currentUserId={auth.user?.id ?? null} />
        )}
        {route === 'login' && (
          <LoginPage onBack={exitToHome} onSwitchToRegister={() => setRoute('register')} />
        )}
        {route === 'register' && (
          <RegisterPage onBack={exitToHome} onSwitchToLogin={() => setRoute('login')} />
        )}
        {route === 'profile' && auth.user && (
          <ProfilePage theme={theme} onToggleTheme={toggle} onExit={exitToHome} />
        )}
        {route === 'profile' && !auth.user && (
          <LoginPage onBack={exitToHome} onSwitchToRegister={() => setRoute('register')} />
        )}

        <BottomNav
          current={route === 'result' || route === 'login' || route === 'register' ? 'home' : (route as Page)}
          onNavigate={handleNavigate}
          isLoggedIn={!!auth.user}
        />
      </div>
    </AuthContext.Provider>
  );
}
