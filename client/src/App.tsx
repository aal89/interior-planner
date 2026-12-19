import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { DashboardPage } from '@/components/DashboardPage';
import { PageTelemetry } from '@/components/PageTelemetry';
import { ForgotPassword } from '@/pages/ForgotPassword';
import { Landing } from '@/pages/Landing';
import { Login } from '@/pages/Login';
import { ResetPassword } from '@/pages/ResetPassword';
import { Signup } from '@/pages/Signup';
import { Editor } from '@/pages/Editor';
import { PlanEditor } from '@/pages/PlanEditor';
import { Project } from '@/pages/Project';
import { OAuthConsent } from '@/pages/OAuthConsent';
import { Projects } from '@/pages/Projects';
import { Studio } from '@/pages/Studio';
import { Admin } from '@/pages/Admin';
import { EmailVerifiedFail } from '@/pages/EmailVerifiedFail';
import { EmailVerifiedSuccess } from '@/pages/EmailVerifiedSuccess';
import { Settings } from '@/pages/Settings';
import { SharedPlan } from '@/pages/SharedPlan';

// Every route pattern here must also be listed in ROUTE_PATTERNS in lib/telemetry.ts and
// ALLOWED_ROUTES in server/src/routers/telemetry.ts, or its page views are not reported.
function App() {
    return (
        <ThemeProvider>
            <LanguageProvider>
                <TooltipProvider>
                    <Toaster position="bottom-right" />
                    <BrowserRouter>
                        <AuthProvider>
                            {/* Inside AuthProvider so a page view knows whether it was logged in. */}
                            <PageTelemetry />
                            <Routes>
                                <Route path="/" element={<Landing />} />
                                <Route path="/editor" element={<Editor />} />
                                <Route path="/login" element={<Login />} />
                                <Route path="/signup" element={<Signup />} />
                                <Route path="/forgot-password" element={<ForgotPassword />} />
                                <Route path="/reset-password" element={<ResetPassword />} />
                                <Route path="/verified/success" element={<EmailVerifiedSuccess />} />
                                <Route path="/verified/fail" element={<EmailVerifiedFail />} />
                                <Route
                                    path="/dashboard"
                                    element={
                                        <ProtectedRoute>
                                            <DashboardPage />
                                        </ProtectedRoute>
                                    }
                                >
                                    <Route index element={<Projects />} />
                                    <Route path="projects/:id" element={<Project />} />
                                    <Route path="studio" element={<Studio />} />
                                    <Route path="settings" element={<Settings />} />
                                    <Route path="admin" element={<Admin />} />
                                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                                </Route>
                                <Route
                                    path="/oauth/consent"
                                    element={
                                        <ProtectedRoute>
                                            <OAuthConsent />
                                        </ProtectedRoute>
                                    }
                                />
                                <Route
                                    path="/plans/:id"
                                    element={
                                        <ProtectedRoute>
                                            <PlanEditor />
                                        </ProtectedRoute>
                                    }
                                />
                                {/* No login: the token in the link is the permission. */}
                                <Route path="/view/:token" element={<SharedPlan />} />
                                <Route path="*" element={<Navigate to="/" replace />} />
                            </Routes>
                        </AuthProvider>
                    </BrowserRouter>
                </TooltipProvider>
            </LanguageProvider>
        </ThemeProvider>
    );
}

export default App;
