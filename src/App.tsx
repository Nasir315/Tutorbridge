import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { MentorHome, NotFound, Privacy, StudentHome } from './pages/Accounts'
import { ClassesHome, DemoLive, DemoMentorClasses, DemoStudentClasses, LivePage } from './pages/Classes'
import { DemoHome, DemoMentor, DemoStudent } from './pages/Demo'
import { HowItWorks } from './pages/HowItWorks'
import { VerifyCertificate } from './pages/VerifyCertificate'
import { JoinWithCodePage } from './pages/JoinWithCode'
import { Landing } from './pages/Landing'
import { Login } from './pages/Login'
import { TryLive, TryLogin, TryMentor, TryMentorClasses, TryNew, TryStudent, TryStudentClasses } from './pages/TryDemo'

export function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<DemoHome />} />
      <Route path="/demo/student" element={<DemoStudent />} />
      <Route path="/demo/mentor" element={<DemoMentor />} />
      <Route path="/login" element={<Login />} />
      <Route path="/student" element={<StudentHome />} />
      <Route path="/mentor" element={<MentorHome />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/how-it-works" element={<HowItWorks />} />
      <Route path="/demo/mentor/classes" element={<DemoMentorClasses />} />
      <Route path="/demo/student/classes" element={<DemoStudentClasses />} />
      <Route path="/demo/live/:roomId" element={<DemoLive />} />
      <Route path="/try/student/new" element={<TryNew role="student" />} />
      <Route path="/try/mentor/new" element={<TryNew role="mentor" />} />
      <Route path="/try/login" element={<TryLogin />} />
      <Route path="/try/student" element={<TryStudent />} />
      <Route path="/try/student/classes" element={<TryStudentClasses />} />
      <Route path="/try/mentor" element={<TryMentor />} />
      <Route path="/try/mentor/classes" element={<TryMentorClasses />} />
      <Route path="/try/live/:roomId" element={<TryLive />} />
      <Route path="/classes" element={<ClassesHome />} />
      <Route path="/live/:roomId" element={<LivePage />} />
      <Route path="/join" element={<JoinWithCodePage />} />
      <Route path="/verify/*" element={<VerifyCertificate />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
