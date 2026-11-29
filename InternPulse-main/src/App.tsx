import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { 
  Zap, 
  LogOut, 
  RefreshCw,
  Database,
  ShieldCheck,
  UserCheck,
  ImageIcon,
  ShieldAlert,
  SlidersHorizontal,
  LayoutDashboard
} from 'lucide-react';
import { StudentRecord } from './data/initialData';
import { LoginPage } from './components/LoginPage';
import { RegisterPage } from './components/RegisterPage';
import { InternshipSetupPage } from './components/InternshipSetupPage';
import { AccessDeniedPage } from './components/AccessDeniedPage';
import { ForgotPasswordModal } from './components/ForgotPasswordModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLogo } from './components/AppLogo';
import { UpdateBanner } from './components/UpdateBanner';

const StudentDashboard = lazy(() => import('./components/StudentDashboard').then(m => ({ default: m.StudentDashboard })));
const MentorDashboard = lazy(() => import('./components/MentorDashboard').then(m => ({ default: m.MentorDashboard })));
const HodDashboard = lazy(() => import('./components/HodDashboard').then(m => ({ default: m.HodDashboard })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const LogoUploadModal = lazy(() => import('./components/LogoUploadModal').then(m => ({ default: m.LogoUploadModal })));
import { authService } from './core/auth/authService';
import { AuthUser, RegisterStudentParams, InternshipSetupParams, UserRole } from './core/auth/authUser';
import { internshipRepository } from './core/repository/internshipRepository';
import { AuthorizationPolicy } from './core/auth/rbac/authorizationPolicy';

export type AppRoute = 
  | '/login' 
  | '/register' 
  | '/access-denied'
  | '/setup-internship' 
  | '/student/dashboard' 
  | '/mentor/dashboard' 
  | '/hod/dashboard' 
  | '/admin/dashboard';

export default function App() {
  // 1. Session State
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => authService.getCurrentUser());
  const [authInitializing, setAuthInitializing] = useState<boolean>(() => !authService.getCurrentUser());
  const [authLoading, setAuthLoading] = useState(false);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [isLogoModalOpen, setIsLogoModalOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [isSubmittingLog, setIsSubmittingLog] = useState(false);

  // RBAC Routing & Navigation States
  const [redirectAfterLogin, setRedirectAfterLogin] = useState<AppRoute | null>(null);
  const [attemptedUnauthorizedRoute, setAttemptedUnauthorizedRoute] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);

  // Helper: Default dashboard for role
  const getDefaultDashboardForRole = (role: UserRole, setupComplete = true): AppRoute => {
    switch (role) {
      case 'student':
        return setupComplete === false ? '/setup-internship' : '/student/dashboard';
      case 'mentor':
        return '/mentor/dashboard';
      case 'hod':
        return '/hod/dashboard';
      case 'admin':
      case 'super_admin':
      case 'platform_super_admin':
        return '/admin/dashboard';
      default:
        return '/login';
    }
  };

  // Helper: Parse valid route from browser URL
  const getRouteFromUrl = (): AppRoute => {
    if (typeof window === 'undefined') return '/login';
    const p = window.location.pathname as AppRoute;
    const valid: AppRoute[] = [
      '/login',
      '/register',
      '/access-denied',
      '/setup-internship',
      '/student/dashboard',
      '/mentor/dashboard',
      '/hod/dashboard',
      '/admin/dashboard',
    ];
    return valid.includes(p) ? p : '/login';
  };

  // 2. Navigation Routing with Initial URL Check
  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() => {
    const urlRoute = getRouteFromUrl();
    const user = authService.getCurrentUser();
    if (!user) {
      if (urlRoute !== '/login' && urlRoute !== '/register') {
        return urlRoute;
      }
      return '/login';
    }
    if (urlRoute !== '/login' && urlRoute !== '/register') {
      const check = AuthorizationPolicy.canAccessRoute(user, urlRoute);
      return check.allowed ? urlRoute : '/access-denied';
    }
    return getDefaultDashboardForRole(user.role, user.setupComplete);
  });

  // Sync route changes to browser URL & handle browser Back/Forward
  useEffect(() => {
    if (typeof window === 'undefined' || authInitializing) return;
    if (window.location.pathname !== currentRoute) {
      window.history.pushState({}, '', currentRoute);
    }
  }, [currentRoute, authInitializing]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const target = getRouteFromUrl();
      if (!currentUserRef.current && target !== '/login' && target !== '/register') {
        setRedirectAfterLogin(target);
        setCurrentRoute('/login');
        return;
      }
      if (currentUserRef.current && target !== '/login' && target !== '/register') {
        const check = AuthorizationPolicy.canAccessRoute(currentUserRef.current, target);
        if (!check.allowed) {
          setAttemptedUnauthorizedRoute(target);
          setCurrentRoute('/access-denied');
          return;
        }
      }
      setCurrentRoute(target);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Subscribe to Supabase Auth State changes & Session Expiration
  const currentUserRef = useRef<AuthUser | null>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    const unsubscribeAuth = authService.initAuthListener((user) => {
      // If user was previously authenticated and suddenly becomes null without explicit logout
      if (currentUserRef.current && !user) {
        setSessionExpiredNotice('Your authentication session has expired. Please log in again.');
        setCurrentRoute('/login');
      }
      setCurrentUser(user);
    });
    return () => unsubscribeAuth();
  }, []);

  // Initial Session Restoration on App Mount
  useEffect(() => {
    let mounted = true;
    authService.restoreSession().then((restored) => {
      if (!mounted) return;
      if (restored) {
        setCurrentUser(restored);
        const urlRoute = getRouteFromUrl();
        if (urlRoute !== '/login' && urlRoute !== '/register' && urlRoute !== '/access-denied') {
          const check = AuthorizationPolicy.canAccessRoute(restored, urlRoute);
          if (check.allowed) {
            setCurrentRoute(urlRoute);
          } else {
            setAttemptedUnauthorizedRoute(urlRoute);
            setCurrentRoute('/access-denied');
          }
        } else {
          setCurrentRoute(getDefaultDashboardForRole(restored.role, restored.setupComplete));
        }
      } else {
        const urlRoute = getRouteFromUrl();
        if (urlRoute !== '/login' && urlRoute !== '/register') {
          setRedirectAfterLogin(urlRoute);
          setCurrentRoute('/login');
        }
      }
    }).finally(() => {
      if (mounted) setAuthInitializing(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Protected Route & Navigation Guard
  const navigateTo = (targetRoute: AppRoute) => {
    if (targetRoute === '/login' || targetRoute === '/register') {
      setCurrentRoute(targetRoute);
      return;
    }

    if (!currentUser) {
      setRedirectAfterLogin(targetRoute);
      setCurrentRoute('/login');
      return;
    }

    // Evaluate RBAC Authorization Policy
    const authCheck = AuthorizationPolicy.canAccessRoute(currentUser, targetRoute);
    if (!authCheck.allowed) {
      setAttemptedUnauthorizedRoute(targetRoute);
      setCurrentRoute('/access-denied');
      return;
    }

    setCurrentRoute(targetRoute);
  };

  // Subscribe to repository real-time updates (Supabase + Local)
  useEffect(() => {
    const unsubscribe = internshipRepository.subscribe(() => {
      setDataVersion(v => v + 1);
    });
    return () => unsubscribe();
  }, []);

  // Re-sync repository with Supabase whenever an authenticated user logs in or restores session
  useEffect(() => {
    if (currentUser?.id) {
      internshipRepository.syncWithSupabase();
    }
  }, [currentUser?.id]);

  // Read institutional students list (only for HOD/Admin governance roles)
  const totalStudents = useMemo(() => {
    if (
      !currentUser ||
      (currentUser.role !== 'hod' &&
        currentUser.role !== 'admin' &&
        currentUser.role !== 'super_admin' &&
        currentUser.role !== 'platform_super_admin')
    ) {
      return [];
    }
    return internshipRepository.getAllStudentsForAdmin(currentUser);
  }, [dataVersion, currentUser]);

  // Scoped Data for active Student
  const activeStudentData = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') {
      return {
        id: 'EMPTY',
        studentId: 'ST_EMPTY',
        studentName: 'Student',
        academicYear: '3rd Year',
        year: '3rd Year',
        departmentCode: 'CSEBS',
        dept: 'CSEBS',
        company: 'Not Assigned',
        mentor: 'Not Assigned',
        mentorId: '',
        role: 'Intern',
        status: 'onTrack',
        progress: 0,
        hours: 0,
        work: 'No logs submitted.',
        time: 'Today',
      } as StudentRecord;
    }
    const studentId = currentUser.studentId || currentUser.id;
    const found = internshipRepository.getStudentById(studentId, currentUser);
    if (found) return found;

    // Fallback for registered student
    const dept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'CSEBS';
    return {
      id: currentUser.id,
      studentId: studentId,
      studentName: currentUser.name,
      email: currentUser.email,
      year: currentUser.year || '3rd Year',
      academicYear: currentUser.year || '3rd Year',
      dept: dept,
      departmentCode: dept,
      company: currentUser.company || 'Host Organization',
      mentor: 'Unassigned',
      mentorId: '',
      mentorEmail: '',
      role: currentUser.internshipRole || 'Intern',
      status: 'onTrack',
      progress: 0,
      hours: 0,
      work: currentUser.internshipDescription || 'Internship setup complete. Submit daily logs to start tracking.',
      time: 'Today',
    } as StudentRecord;
  }, [currentUser, dataVersion]);

  // Scoped Data for active Mentor: Assigned mentees
  const mentorAssignedStudents = useMemo(() => {
    if (!currentUser || (currentUser.role !== 'mentor' && currentUser.role !== 'hod' && currentUser.role !== 'admin')) return [];
    return internshipRepository.getStudentsForMentor(currentUser.mentorId || currentUser.id, currentUser);
  }, [currentUser, dataVersion]);

  // Scoped Data for active Mentor: Department cohort scope
  const mentorScopeStudents = useMemo(() => {
    if (!currentUser || (currentUser.role !== 'mentor' && currentUser.role !== 'hod' && currentUser.role !== 'admin')) return [];
    const dept = currentUser.departmentCode || currentUser.dept?.split(' ')[0] || 'CSEBS';
    return internshipRepository.getStudentsForMentorScope(currentUser.id, dept, currentUser);
  }, [currentUser, dataVersion]);

  // Scoped Data for active HOD
  const hodDepartmentCode = currentUser?.departmentCode || currentUser?.dept?.split(' ')[0] || 'CSEBS';
  const hodDepartmentStudents = useMemo(() => {
    if (!currentUser || (currentUser.role !== 'hod' && currentUser.role !== 'admin')) return [];
    return internshipRepository.getStudentsForHod(hodDepartmentCode, currentUser);
  }, [currentUser, hodDepartmentCode, dataVersion]);

  const hodDepartmentMentors = useMemo(() => {
    if (!currentUser || (currentUser.role !== 'hod' && currentUser.role !== 'admin')) return [];
    return internshipRepository.getMentorsForHod(hodDepartmentCode);
  }, [currentUser, hodDepartmentCode, dataVersion]);

  // Handle Login Authentication with Redirect-After-Login
  const handleLogin = async (emailOrId: string, pass: string) => {
    setAuthLoading(true);
    setSessionExpiredNotice(null);
    try {
      const resp = await authService.login(emailOrId, pass);
      setAuthLoading(false);
      if (resp.success && resp.user) {
        currentUserRef.current = resp.user;
        setCurrentUser(resp.user);

        // Check if a valid redirect route was saved and caller is authorized for it
        if (redirectAfterLogin) {
          const check = AuthorizationPolicy.canAccessRoute(resp.user, redirectAfterLogin);
          if (check.allowed) {
            setCurrentRoute(redirectAfterLogin);
            setRedirectAfterLogin(null);
            return;
          }
        }

        // Navigate to default authorized dashboard
        const defaultRoute = getDefaultDashboardForRole(resp.user.role, resp.user.setupComplete);
        setCurrentRoute(defaultRoute);
        setRedirectAfterLogin(null);
      } else {
        throw new Error(resp.message || 'Invalid credentials.');
      }
    } catch (e) {
      setAuthLoading(false);
      throw e;
    }
  };

  // Handle Student Registration
  const handleRegisterStudent = async (params: RegisterStudentParams) => {
    setAuthLoading(true);
    try {
      const resp = await authService.registerStudent(params);
      setAuthLoading(false);
      if (resp.success && resp.user) {
        currentUserRef.current = resp.user;
        setCurrentUser(resp.user);
        setCurrentRoute('/setup-internship');
      } else {
        throw new Error(resp.message || 'Registration failed.');
      }
    } catch (e) {
      setAuthLoading(false);
      throw e;
    }
  };

  // Handle Internship Setup Completion
  const handleCompleteInternshipSetup = async (details: InternshipSetupParams) => {
    if (!currentUser) return;
    setAuthLoading(true);
    try {
      const resp = await authService.completeInternshipSetup(currentUser.id, details);
      setAuthLoading(false);
      if (resp.success && resp.user) {
        currentUserRef.current = resp.user;
        setCurrentUser(resp.user);

        const studentDept = resp.user.departmentCode || resp.user.dept || 'CSEBS';

        // Add or update the student record in our repository
        const newRecord: StudentRecord = {
          id: resp.user.id,
          studentId: resp.user.studentId || resp.user.id,
          studentName: resp.user.name,
          email: resp.user.email,
          year: resp.user.year || '3rd Year',
          academicYear: resp.user.year || '3rd Year',
          dept: studentDept,
          departmentCode: studentDept,
          company: details.companyName,
          mentor: 'Unassigned',
          mentorId: '',
          mentorEmail: '',
          role: details.internshipRole,
          status: 'onTrack',
          progress: 10,
          hours: 8,
          work: details.description || 'Internship onboarding & setup complete.',
          time: 'Just now',
        };

        const all = internshipRepository.getAllStudentsForAdmin();
        const existingIdx = all.findIndex(s => s.studentId === resp.user!.id || s.id === resp.user!.id);
        if (existingIdx !== -1) {
          all[existingIdx] = newRecord;
          internshipRepository.replaceDataset(all);
        } else {
          internshipRepository.replaceDataset([newRecord, ...all]);
        }
        setDataVersion(v => v + 1);
        setCurrentRoute('/student/dashboard');
      } else {
        throw new Error(resp.message || 'Setup failed.');
      }
    } catch (e) {
      setAuthLoading(false);
      throw e;
    }
  };

  // Handle Secure Logout
  const handleLogout = async () => {
    currentUserRef.current = null;
    setSessionExpiredNotice(null);
    setCurrentUser(null);
    setRedirectAfterLogin(null);
    setAttemptedUnauthorizedRoute(null);
    setCurrentRoute('/login');
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/login');
    }
    await authService.logout();
  };

  // Submit Daily Log with server-side / repository authorization check
  const handleSubmitDailyWork = async (
    work: string, 
    hours: number, 
    status: StudentRecord['status'], 
    blocker?: string
  ) => {
    if (!currentUser) return;
    setIsSubmittingLog(true);
    try {
      const studentId = currentUser.studentId || currentUser.id;
      await internshipRepository.submitStudentDailyLog(
        studentId, 
        {
          work,
          hours,
          status,
          blocker,
        },
        currentUser // Pass caller identity for backend authorization validation
      );
      setDataVersion(v => v + 1);
    } catch (e) {
      console.error('Failed to submit daily log:', e);
    } finally {
      setIsSubmittingLog(false);
    }
  };

  // Handle Admin dataset updates
  const handleAdminUpdateStudents = (updatedStudents: StudentRecord[]) => {
    internshipRepository.replaceDataset(updatedStudents);
    setDataVersion(v => v + 1);
  };

  // ==========================================
  // ROUTE -1: ASYNC SESSION INITIALIZATION
  // ==========================================
  if (authInitializing) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-6">
        <div className="text-xs font-medium text-neutral-600">
          Restoring authenticated session...
        </div>
      </div>
    );
  }

  // ==========================================
  // ROUTE 0: ACCESS DENIED (403 FORBIDDEN)
  // ==========================================
  if (currentRoute === '/access-denied') {
    return (
      <AccessDeniedPage
        currentUser={currentUser}
        attemptedRoute={attemptedUnauthorizedRoute || undefined}
        onReturnToDashboard={() => {
          if (!currentUser) {
            setCurrentRoute('/login');
          } else {
            setCurrentRoute(getDefaultDashboardForRole(currentUser.role, currentUser.setupComplete));
          }
        }}
        onLogout={handleLogout}
      />
    );
  }

  // ==========================================
  // UN-AUTHENTICATED ROUTE 1: LOGIN PAGE
  // ==========================================
  if (currentRoute === '/login' || (!currentUser && currentRoute !== '/register')) {
    return (
      <>
        <UpdateBanner />
        {sessionExpiredNotice && (
          <div className="bg-neutral-700 text-white text-xs font-semibold px-4 py-2.5 text-center flex items-center justify-center space-x-2 shadow-sm">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{sessionExpiredNotice}</span>
          </div>
        )}
        <LoginPage
          onLogin={handleLogin}
          onNavigateToRegister={() => setCurrentRoute('/register')}
          onOpenForgotPassword={() => setIsForgotModalOpen(true)}
          isLoading={authLoading}
        />
        <ForgotPasswordModal
          isOpen={isForgotModalOpen}
          onClose={() => setIsForgotModalOpen(false)}
        />
      </>
    );
  }

  // ==========================================
  // UN-AUTHENTICATED ROUTE 2: REGISTER PAGE
  // ==========================================
  if (currentRoute === '/register') {
    return (
      <RegisterPage
        onRegister={handleRegisterStudent}
        onNavigateToLogin={() => setCurrentRoute('/login')}
        isLoading={authLoading}
      />
    );
  }

  // ==========================================
  // ROUTE 3: INTERNSHIP SETUP (STUDENT ONLY)
  // ==========================================
  if (currentRoute === '/setup-internship') {
    if (!currentUser || currentUser.role !== 'student') {
      return (
        <AccessDeniedPage
          currentUser={currentUser}
          attemptedRoute="/setup-internship"
          onReturnToDashboard={() => {
            if (!currentUser) setCurrentRoute('/login');
            else setCurrentRoute(getDefaultDashboardForRole(currentUser.role));
          }}
          onLogout={handleLogout}
        />
      );
    }
    return (
      <InternshipSetupPage
        currentUser={currentUser}
        onSubmit={handleCompleteInternshipSetup}
        isLoading={authLoading}
      />
    );
  }

  // ====================================================
  // AUTHENTICATED WORKSPACE (ROLE-PROTECTED LAYOUT)
  // ====================================================
  return (
    <div className="min-h-screen bg-neutral-50/70 text-neutral-900 font-sans flex flex-col selection:bg-neutral-100">
      <UpdateBanner />
      {/* Top Institutional Header with Clean Controls */}
      <header className="bg-white border-b border-neutral-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            
            {/* Institution Brand */}
            <div className="flex items-center space-x-3">
              <AppLogo 
                size="md" 
                showText={true} 
                subText=""
                clickable={true}
                onClick={() => setIsLogoModalOpen(true)}
              />

              {/* Only Central Campus Admins can toggle between Department & Administration Views */}
              {currentUser && (currentUser.role === 'admin' || currentUser.role === 'super_admin' || currentUser.role === 'platform_super_admin') && (
                <nav className="hidden md:flex items-center bg-neutral-100 p-1 rounded-xl space-x-1 ml-6 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => navigateTo('/hod/dashboard')}
                    className={`px-3 py-1.5 rounded-lg flex items-center space-x-1.5 transition-all ${
                      currentRoute === '/hod/dashboard'
                        ? 'bg-white text-neutral-900 shadow-xs font-semibold'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <LayoutDashboard className="w-3.5 h-3.5 text-neutral-900" />
                    <span>Department Portal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo('/admin/dashboard')}
                    className={`px-3 py-1.5 rounded-lg flex items-center space-x-1.5 transition-all ${
                      currentRoute === '/admin/dashboard'
                        ? 'bg-white text-neutral-900 shadow-xs font-semibold'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-neutral-900" />
                    <span>Campus Administration</span>
                  </button>
                </nav>
              )}
            </div>

            {/* Right Header: Profile + Sign Out */}
            <div className="flex items-center space-x-3">
              {/* User Identity Chip */}
              <div className="flex items-center space-x-2.5 bg-neutral-50 px-3 py-1.5 rounded-xl border border-neutral-200 text-xs">
                <div className="w-8 h-8 rounded-lg bg-[#3A4482] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                  {currentUser?.name?.slice(0, 1) || 'U'}
                </div>
                <div className="text-left hidden sm:block">
                  <div className="font-semibold text-neutral-900 leading-tight text-xs flex items-center space-x-1.5">
                    <span className="truncate max-w-[140px]">{currentUser?.name}</span>
                    <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 bg-neutral-50 text-neutral-800 border border-neutral-200 rounded">
                      {currentUser?.role === 'hod' ? 'HOD' : currentUser?.role === 'mentor' ? 'Mentor' : currentUser?.role === 'student' ? 'Student' : 'Admin'}
                    </span>
                  </div>
                  <div className="text-[10px] text-neutral-500 font-medium truncate mt-0.5">
                    {currentUser?.departmentCode || currentUser?.dept || 'SMVEC'}
                  </div>
                </div>
              </div>

              {/* Sign Out Button */}
              <button
                onClick={handleLogout}
                title="Sign out of your account"
                className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 hover:text-neutral-900 hover:border-neutral-200 text-neutral-600 transition-all flex items-center space-x-1.5 text-xs font-semibold shadow-2xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
          {/* Mobile & Tablet Portal Switcher for Admins */}
          {currentUser && (currentUser.role === 'admin' || currentUser.role === 'super_admin' || currentUser.role === 'platform_super_admin') && (
            <nav className="md:hidden flex items-center bg-neutral-100 p-1 rounded-xl space-x-1 mb-2.5 text-xs font-medium overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => navigateTo('/hod/dashboard')}
                className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg flex items-center justify-center space-x-1.5 whitespace-nowrap transition-all ${
                  currentRoute === '/hod/dashboard'
                    ? 'bg-white text-neutral-900 shadow-xs font-semibold'
                    : 'text-neutral-600'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Department Portal</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/admin/dashboard')}
                className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg flex items-center justify-center space-x-1.5 whitespace-nowrap transition-all ${
                  currentRoute === '/admin/dashboard'
                    ? 'bg-white text-neutral-900 shadow-xs font-semibold'
                    : 'text-neutral-600'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Campus Admin</span>
              </button>
            </nav>
          )}
        </div>
      </header>

      {/* Main Workspace Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        <ErrorBoundary>
        <Suspense fallback={<div className="py-12 text-center text-xs text-neutral-500">Loading workspace...</div>}>
        {/* ==================================================== */}
        {/* ROLE 1: STUDENT DASHBOARD (STRICT STUDENT ROLE ONLY) */}
        {/* ==================================================== */}
        {currentRoute === '/student/dashboard' && (
          currentUser?.role === 'student' ? (
            <StudentDashboard
              currentUser={currentUser}
              studentData={activeStudentData}
              onSubmitDailyLog={handleSubmitDailyWork}
              isSubmitting={isSubmittingLog}
            />
          ) : (
            <AccessDeniedPage
              currentUser={currentUser}
              attemptedRoute="/student/dashboard"
              onReturnToDashboard={() => setCurrentRoute(getDefaultDashboardForRole(currentUser?.role || 'student'))}
              onLogout={handleLogout}
            />
          )
        )}

        {/* ==================================================== */}
        {/* ROLE 2: MENTOR DASHBOARD (STRICT MENTOR ROLE ONLY)   */}
        {/* ==================================================== */}
        {currentRoute === '/mentor/dashboard' && (
          (currentUser?.role === 'mentor' || currentUser?.role === 'hod' || currentUser?.role === 'admin') ? (
            <MentorDashboard
              currentUser={currentUser}
              assignedStudents={mentorAssignedStudents}
              scopedStudents={mentorScopeStudents}
              onReviewStudent={(studentId, remarks) => {
                console.log(`Mentor remarks for ${studentId}:`, remarks);
              }}
              onRefreshData={() => setDataVersion(v => v + 1)}
            />
          ) : (
            <AccessDeniedPage
              currentUser={currentUser}
              attemptedRoute="/mentor/dashboard"
              onReturnToDashboard={() => setCurrentRoute(getDefaultDashboardForRole(currentUser?.role || 'student'))}
              onLogout={handleLogout}
            />
          )
        )}

        {/* ==================================================== */}
        {/* ROLE 3: HOD DASHBOARD (STRICT HOD ROLE ONLY)         */}
        {/* ==================================================== */}
        {currentRoute === '/hod/dashboard' && (
          (currentUser?.role === 'hod' || currentUser?.role === 'admin') ? (
            <HodDashboard
              currentUser={currentUser}
              departmentStudents={hodDepartmentStudents}
              departmentMentors={hodDepartmentMentors}
            />
          ) : (
            <AccessDeniedPage
              currentUser={currentUser}
              attemptedRoute="/hod/dashboard"
              onReturnToDashboard={() => setCurrentRoute(getDefaultDashboardForRole(currentUser?.role || 'student'))}
              onLogout={handleLogout}
            />
          )
        )}

        {/* ==================================================== */}
        {/* ROLE 4: ADMIN DASHBOARD (STRICT HOD/ADMIN ONLY)      */}
        {/* ==================================================== */}
        {currentRoute === '/admin/dashboard' && (
          (currentUser?.role === 'hod' || currentUser?.role === 'admin' || currentUser?.role === 'super_admin' || currentUser?.role === 'platform_super_admin') ? (
            <AdminDashboard
              currentUser={currentUser}
              students={totalStudents}
              onUpdateStudents={handleAdminUpdateStudents}
            />
          ) : (
            <AccessDeniedPage
              currentUser={currentUser}
              attemptedRoute="/admin/dashboard"
              onReturnToDashboard={() => setCurrentRoute(getDefaultDashboardForRole(currentUser?.role || 'student'))}
              onLogout={handleLogout}
            />
          )
        )}

        </Suspense>
        </ErrorBoundary>
      </main>

      {/* App Logo Customization Modal */}
      <Suspense fallback={null}>
        <LogoUploadModal
          isOpen={isLogoModalOpen}
          onClose={() => setIsLogoModalOpen(false)}
        />
      </Suspense>
    </div>
  );
}
