import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import TopNav from './components/TopNav'
import VocabularyWarning from './components/VocabularyWarning'
import { analyzeProtocol } from './lib/analyze'
import AdminPage from './pages/AdminPage'
import AnalyzePage from './pages/AnalyzePage'
import ExplorePage from './pages/ExplorePage'
import GlossaryPage from './pages/GlossaryPage'
import AboutPage from './pages/AboutPage'
import ParametersPage from './pages/ParametersPage'
import LiteratureSearchPage from './pages/LiteratureSearchPage'
import LoginPage from './pages/LoginPage'
import PubMedResultsPage from './pages/PubMedResultsPage'
import ResultsPage from './pages/ResultsPage'
import ReviewerDemoPage from './pages/ReviewerDemoPage'
import { loadVocabularies } from './lib/vocabularies'

export default function App() {
  const { pathname } = useLocation()
  if (pathname === '/reviewer-demo') return <ReviewerDemoPage />
  return <MainApp />
}

function MainApp() {
  // Setting the result also re-renders once the vocabularies from the database arrive.
  const [vocabularies, setVocabularies] = useState({ failed: [], loading: true })
  const fetchVocabularies = useCallback(() => {
    loadVocabularies().then((failed) => setVocabularies({ failed, loading: false }))
  }, [])
  useEffect(fetchVocabularies, [fetchVocabularies])

  const retryVocabularies = () => {
    setVocabularies((current) => ({ ...current, loading: true }))
    fetchVocabularies()
  }

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav />
      {vocabularies.failed.length > 0 && (
        <VocabularyWarning loading={vocabularies.loading} onRetry={retryVocabularies} />
      )}
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:section" element={<AdminPage />} />
        <Route path="/" element={<AnalyzePage onSubmit={analyzeProtocol} />} />
        <Route path="/parameters" element={<ParametersPage />} />
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/explore/:section" element={<ExplorePage />} />
        <Route path="/explore/:section/:slug" element={<ExplorePage />} />
        <Route path="/resultados" element={<Navigate to="/results" replace />} />
        <Route path="/buscar" element={<Navigate to="/explore" replace />} />
        <Route path="/literature" element={<PubMedResultsPage />} />
        <Route path="/literature-search" element={<LiteratureSearchPage />} />
        <Route path="/auth" element={<LoginPage />} />
        <Route path="/glossary" element={<GlossaryPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/info" element={<Navigate to="/about" replace />} />
      </Routes>
    </div>
  )
}
