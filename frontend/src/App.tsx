import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthenticatedLayout } from './components/layout/AuthenticatedLayout';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { AssessmentIntroPage } from './pages/AssessmentIntroPage';
import { AssessmentRunnerPage } from './pages/AssessmentRunnerPage';
import { AssessmentResultsPage } from './pages/AssessmentResultsPage';
import { WorkPreferencesPage } from './pages/WorkPreferencesPage';
import { SchedulePage } from './pages/SchedulePage';
import { PlaceholderPage } from './pages/PlaceholderPage';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AuthenticatedLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/tasks" element={<HomePage />} />
            <Route path="/schedule" element={<SchedulePage />} />
            <Route path="/assessment" element={<AssessmentIntroPage />} />
            <Route
              path="/assessment/run/:attemptId"
              element={<AssessmentRunnerPage />}
            />
            <Route
              path="/assessment/results/:attemptId"
              element={<AssessmentResultsPage />}
            />
            <Route
              path="/work-preferences"
              element={<WorkPreferencesPage />}
            />
            <Route
              path="/preferences"
              element={<Navigate to="/work-preferences" replace />}
            />
            <Route
              path="/reports"
              element={
                <PlaceholderPage
                  title="Progress & Reports"
                  description="Workload summaries and completion insights will be available here once reporting is implemented."
                />
              }
            />
            <Route
              path="/settings"
              element={
                <PlaceholderPage
                  title="Settings"
                  description="Account and application settings will live here in a future phase. Use the top bar toggle to switch between light and dark themes."
                />
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
