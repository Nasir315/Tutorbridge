import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell.tsx'
import { AdminPeople } from './pages/Admin.tsx'
import { VerifyPage } from './pages/Verify.tsx'
const EvidencePage = lazy(() => import('./pages/Evidence.tsx').then((mod) => ({ default: mod.EvidencePage })))
const KitPage = lazy(() => import('./pages/Kit.tsx').then((mod) => ({ default: mod.KitPage })))
import { GuardianHome } from './pages/Guardian.tsx'
import { MentorHome, MentorStudent, WeeklyReport } from './pages/Mentor.tsx'
import { LandingPage, LoginPage, NotFoundPage, PrivacyPage, RequireRole } from './pages/Public.tsx'
import { CuriosityPage, HowPage, LearnPage, PastePage, QuizPage, ResultsPage, RevisePage, ScanPage, StudentHome } from './pages/Student.tsx'
import { useApp } from './state/Store.tsx'

export function App() {
  const app = useApp()
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={app.role ? <Navigate to={dest(app.role)} replace /> : <LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="student" element={<RequireRole role="student"><StudentHome /></RequireRole>} />
        <Route path="student/learn" element={<RequireRole role="student"><LearnPage /></RequireRole>} />
        <Route path="student/scan" element={<RequireRole role="student"><ScanPage /></RequireRole>} />
        <Route path="student/paste" element={<RequireRole role="student"><PastePage /></RequireRole>} />
        <Route path="student/quiz/:quizId" element={<RequireRole role="student"><QuizPage /></RequireRole>} />
        <Route path="student/results/:attemptId" element={<RequireRole role="student"><ResultsPage /></RequireRole>} />
        <Route path="student/revise/:questionId" element={<RequireRole role="student"><RevisePage /></RequireRole>} />
        <Route path="student/curiosity" element={<RequireRole role="student"><CuriosityPage /></RequireRole>} />
        <Route path="student/how" element={<RequireRole role="student"><HowPage /></RequireRole>} />
        <Route path="student/kit" element={<RequireRole role="student"><Suspense fallback={<p>Loading the kit…</p>}><KitPage /></Suspense></RequireRole>} />
        <Route path="verify/:code" element={<VerifyPage />} />
        <Route path="mentor" element={<RequireRole role="mentor"><MentorHome /></RequireRole>} />
        <Route path="mentor/students/:studentId" element={<RequireRole role="mentor"><MentorStudent /></RequireRole>} />
        <Route path="mentor/students/:studentId/report" element={<RequireRole role="mentor"><WeeklyReport /></RequireRole>} />
        <Route path="guardian" element={<RequireRole role="guardian"><GuardianHome /></RequireRole>} />
        <Route path="admin" element={<RequireRole role="admin"><AdminPeople /></RequireRole>} />
        <Route path="admin/evidence" element={<RequireRole role="admin"><Suspense fallback={<p>Loading the chart…</p>}><EvidencePage /></Suspense></RequireRole>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

function dest(role: string): string {
  if (role === 'student') return '/student'
  if (role === 'mentor') return '/mentor'
  if (role === 'guardian') return '/guardian'
  return '/admin'
}
