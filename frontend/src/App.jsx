import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { LearnerProvider, useLearner } from './context/LearnerContext';
import { ThemeProvider } from './context/ThemeContext';

// Layout & Global Widgets
import { AppLayout } from './components/layout/AppLayout';
import { FloatingCoachWidget } from './components/assistant/FloatingCoachWidget';

// Pages
import { LandingPage } from './pages/LandingPage';
import { SignInPage, SignUpPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { LearningPathPage } from './pages/LearningPathPage';
import { ProgressPage } from './pages/ProgressPage';
import { ProfilePage } from './pages/ProfilePage';
import { Button, EmptyState } from './components/ui';

function SessionGate({ guestOnly = false, needsPlan = false }) {
  const { session, sessionError, restoreSession, path } = useLearner();
  const { pathname, search, state } = useLocation();

  if (session === 'loading' || session === 'unavailable') {
    return (
      <main className="min-h-screen grid place-items-center">
        {session === 'loading' ? <p role="status">Checking your session…</p> : (
          <EmptyState
            title="Couldn’t connect to HADES"
            description={sessionError}
            action={<Button onClick={() => restoreSession()}>Retry connection</Button>}
          />
        )}
      </main>
    );
  }

  if (guestOnly && session === 'authenticated') {
    const destination = state?.returnTo;
    const onboarding = destination?.startsWith('/onboarding?') || destination === '/onboarding';
    const dashboard = /^\/dashboard(?:\/|\?|$)/.test(destination ?? '');
    return <Navigate replace to={onboarding || (path && dashboard) ? destination : path ? '/dashboard' : '/onboarding'} />;
  }
  if (!guestOnly && session === 'anonymous') {
    return <Navigate replace to="/sign-in" state={{ returnTo: pathname + search }} />;
  }
  if (needsPlan && !path) return <Navigate replace to="/onboarding" />;
  return <Outlet />;
}

function PageMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === '/') return;
    const previousTitle = document.title;
    const label = pathname === '/sign-in' ? 'Sign in' : pathname === '/sign-up' ? 'Create an account' : pathname === '/onboarding' ? 'Set up your roadmap' : 'Learning workspace';
    document.title = label + ' | HADES';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
    const canonical = document.head.querySelector('link[rel="canonical"]');
    canonical?.remove();
    return () => {
      document.title = previousTitle;
      robots.remove();
      if (canonical) document.head.append(canonical);
    };
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <LearnerProvider>
        <BrowserRouter>
          <PageMetadata />
          <Routes>
            {/* Public Marketing Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route element={<SessionGate guestOnly />}>
              <Route path="/sign-in" element={<SignInPage />} />
              <Route path="/sign-up" element={<SignUpPage />} />
            </Route>
            <Route element={<SessionGate />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
            </Route>

            {/* Top-Level Aliases */}
            <Route path="/profile" element={<Navigate to="/dashboard/profile" replace />} />
            <Route path="/settings" element={<Navigate to="/dashboard/profile" replace />} />

            {/* Authenticated Application Workspace */}
            <Route element={<SessionGate needsPlan />}>
              <Route path="/dashboard" element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="learning-path" element={<LearningPathPage />} />
                <Route path="resources" element={<Navigate to="/dashboard/learning-path?view=resources" replace />} />
                <Route path="progress" element={<ProgressPage />} />
                <Route path="skills" element={<ProgressPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="settings" element={<ProfilePage />} />
              </Route>
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>

          {/* Global Persistent Bottom-Right AI Coach Widget */}
          <FloatingCoachWidget />
        </BrowserRouter>
      </LearnerProvider>
    </ThemeProvider>
  );
}
