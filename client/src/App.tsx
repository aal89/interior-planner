import { GUIDE_PAGES, PRIVACY_PATHS } from '@shared/routes';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CookieConsent } from '@/components/CookieConsent';
import { DatabaseSection } from '@/components/AdminDatabase';
import { FeedbackSection } from '@/components/AdminFeedback';
import { FirewallSection } from '@/components/AdminFirewall';
import { SiteSettingsSection } from '@/components/AdminSiteSettings';
import { SupportSection } from '@/components/AdminSupport';
import { UsersSection } from '@/components/AdminUsers';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { DashboardPage } from '@/components/DashboardPage';
import { PageHead } from '@/components/PageHead';
import { PageTelemetry } from '@/components/PageTelemetry';
import { HOME_PATHS, storedLocale } from '@/lib/languages';
import { ForgotPassword } from '@/pages/ForgotPassword';
import { GetStarted } from '@/pages/GetStarted';
import { Guide } from '@/pages/Guide';
import { Landing } from '@/pages/Landing';
import { Login } from '@/pages/Login';
import { ResetPassword } from '@/pages/ResetPassword';
import { Signup } from '@/pages/Signup';
import { Editor } from '@/pages/Editor';
import { PlanEditor } from '@/pages/PlanEditor';
import { Privacy } from '@/pages/Privacy';
import { Project } from '@/pages/Project';
import { OAuthConsent } from '@/pages/OAuthConsent';
import { Projects } from '@/pages/Projects';
import { Studio } from '@/pages/Studio';
import { Support } from '@/pages/Support';
import { SupportTicket } from '@/pages/SupportTicket';
import { Admin } from '@/pages/Admin';
import { AdminSupportTicket } from '@/pages/AdminSupportTicket';
import { EmailVerifiedFail } from '@/pages/EmailVerifiedFail';
import { EmailVerifiedSuccess } from '@/pages/EmailVerifiedSuccess';
import { Settings } from '@/pages/Settings';
import { SharedPlan } from '@/pages/SharedPlan';

/** `/` is the Dutch landing page, except for whoever chose English before: they go on to that one. */
const Home = () => {
    const { hash } = useLocation();
    return storedLocale() === 'en-US' ? <Navigate to={`${HOME_PATHS['en-US']}${hash}`} replace /> : <Landing />;
};

// Every route pattern here must also be listed in PAGE_ROUTES in shared/routes.ts, or the server
// answers it with a 404 and its page views are not reported.
function App() {
    return (
        <BrowserRouter>
            <ThemeProvider>
                <LanguageProvider>
                    <TooltipProvider>
                        <Toaster position="bottom-right" />
                        <AuthProvider>
                            {/* Inside AuthProvider so a page view knows whether it was logged in. */}
                            <PageTelemetry />
                            <PageHead />
                            <CookieConsent />
                            <Routes>
                                <Route path="/" element={<Home />} />
                                <Route path="/nl" element={<Landing />} />
                                <Route path="/en" element={<Landing />} />
                                {GUIDE_PAGES.map((page) => (
                                    <Route key={page.path} path={page.path} element={<Guide id={page.id} />} />
                                ))}
                                {Object.values(PRIVACY_PATHS).map((path) => (
                                    <Route key={path} path={path} element={<Privacy />} />
                                ))}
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
                                    <Route path="get-started" element={<GetStarted />} />
                                    <Route path="support" element={<Support />} />
                                    <Route path="support/:id" element={<SupportTicket />} />
                                    <Route path="settings" element={<Settings />} />
                                    <Route path="admin" element={<Admin />}>
                                        <Route index element={<Navigate to="support" replace />} />
                                        <Route path="support" element={<SupportSection />} />
                                        <Route path="support/:id" element={<AdminSupportTicket />} />
                                        <Route path="users" element={<UsersSection />} />
                                        <Route path="settings" element={<SiteSettingsSection />} />
                                        <Route path="firewall" element={<FirewallSection />} />
                                        <Route path="feedback" element={<FeedbackSection />} />
                                        <Route path="database" element={<DatabaseSection />} />
                                    </Route>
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
                    </TooltipProvider>
                </LanguageProvider>
            </ThemeProvider>
        </BrowserRouter>
    );
}

export default App;
