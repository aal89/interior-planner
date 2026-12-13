import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
    const { state } = useAuth();
    const { pathname, search } = useLocation();
    // Back here after logging in.
    if (state === 'loggedout') return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
    return <>{children}</>;
}
