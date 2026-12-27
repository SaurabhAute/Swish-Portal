import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import ProtectedRoute from './routes/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Feed from './pages/Feed';
import PostUpload from './pages/PostUpload';
import Profile from './pages/Profile';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import ApproveLogin from './pages/ApproveLogin';
import './index.css';
import Explore from './pages/Explore';
import AdminRoute from './routes/AdminRoute';
import AdminDashboard from './pages/AdminDashboard';

import Home from './pages/Home';

function HomeRoute() {
  const { isAuthenticated, loading } = useAuth();

  // AuthProvider verifies token-only sessions once we leave the public route.
  return loading || isAuthenticated ? <Navigate to="/dashboard" replace /> : <Home />;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/approve-login" element={<ApproveLogin />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Protected Routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/explore" element={<Explore />} />
            <Route path="/dashboard" element={<Feed />} />
            <Route path="/create" element={<PostUpload />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/profile/:id" element={<Profile />} />
          </Route>

          {/* Admin Only Routes */}
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboard />} />
          </Route>

          <Route
            path="*"
            element={
              <main className="glass-card">
                <h1>Page not found</h1>
                <Link to="/">Back to Swish</Link>
              </main>
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
