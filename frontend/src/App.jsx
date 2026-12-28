import AppRoutes from './routes/AppRoutes'
import { AuthProvider } from './context/AuthContext'
import ScrollManager from './routes/ScrollManager'
import PageMetadata from './routes/PageMetadata'

const App = () => {
  return (
    <AuthProvider>
      <PageMetadata />
      <ScrollManager />
      <AppRoutes />
    </AuthProvider>
  )
}

export default App
