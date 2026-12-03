import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { MentorHome, NotFound, Privacy, StudentHome } from './pages/Accounts'
import { DemoHome, DemoMentor, DemoStudent } from './pages/Demo'
import { Landing } from './pages/Landing'
import { Login } from './pages/Login'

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
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
