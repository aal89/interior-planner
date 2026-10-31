import { Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
    const { state } = useAuth();
    if (state === 'loggedout') return <Navigate to="/login" replace />;
    return <>{children}</>;
}
