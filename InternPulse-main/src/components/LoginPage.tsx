import React, { useState } from 'react';
import { 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  ArrowRight, 
  AlertTriangle 
} from 'lucide-react';
import { AppLogo } from './AppLogo';
import { LogoUploadModal } from './LogoUploadModal';

interface LoginPageProps {
  onLogin: (emailOrId: string, password: string) => Promise<void>;
  onNavigateToRegister: () => void;
  onOpenForgotPassword: () => void;
  isLoading: boolean;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onNavigateToRegister,
  onOpenForgotPassword,
  isLoading,
}) => {
  const [emailOrId, setEmailOrId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLogoModalOpen, setIsLogoModalOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!emailOrId.trim()) {
      setError('Please enter your Email or User ID.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    try {
      await onLogin(emailOrId, password);
    } catch (err: any) {
      setError(err.message || 'Invalid credentials. Please check and try again.');
    }
  };

  const handleFillDemo = (email: string, pass: string) => {
    setEmailOrId(email);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12 selection:bg-blue-100 selection:text-blue-900">
      <div className="max-w-md w-full">
        
        {/* Institutional Branding */}
        <div className="text-center mb-6">
          <div className="flex flex-col items-center justify-center mb-1">
            <AppLogo 
              size="xl" 
              showText={true} 
              showTagline={false}
              layout="vertical"
              clickable={true}
              onClick={() => setIsLogoModalOpen(true)}
              className="mx-auto"
            />
            <p className="text-xs text-slate-500 font-medium mt-2">
              Sri Manakula Vinayagar Engineering College
            </p>
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl p-7 sm:p-8 border border-slate-200/80 shadow-xs">
          <div className="mb-6 pb-4 border-b border-slate-100">
            <h2 className="text-xl font-semibold text-slate-900">Sign In</h2>
            <p className="text-xs text-slate-500 mt-1">
              Enter your credentials to access your dashboard.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Email / User ID */}
            <div>
              <label className="block font-medium text-slate-700 mb-1.5">
                Email Address or Registration ID <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={emailOrId}
                  onChange={(e) => setEmailOrId(e.target.value)}
                  placeholder="e.g. user@college.edu or 23CSEBS001"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-xs text-slate-900 placeholder:text-slate-400"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-medium text-slate-700">
                  Password <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={onOpenForgotPassword}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-xs text-slate-900 placeholder:text-slate-400"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Login Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-all shadow-xs flex items-center justify-center space-x-2 text-sm disabled:opacity-60"
              >
                {isLoading ? (
                  <span>Signing in...</span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Clean Footer Actions */}
          <div className="mt-6 pt-5 border-t border-slate-100 space-y-4">
            <div className="text-center">
              <p className="text-xs text-slate-500">
                New Student?{' '}
                <button
                  type="button"
                  onClick={onNavigateToRegister}
                  className="font-medium text-blue-600 hover:text-blue-700 hover:underline"
                >
                  Register Account
                </button>
              </p>
            </div>

            {/* Subtle Demo Quick Fill */}
            <div className="pt-3 border-t border-slate-100">
              <p className="text-[11px] text-slate-400 text-center mb-2 font-medium">
                Quick Demo Accounts:
              </p>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => handleFillDemo('hod.csebs@smvec.ac.in', 'password123')}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700 text-xs font-medium transition-all text-center"
                >
                  HOD
                </button>
                <button
                  type="button"
                  onClick={() => handleFillDemo('anitha.mentor@college.edu', 'password123')}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 text-xs font-medium transition-all text-center"
                >
                  Mentor
                </button>
                <button
                  type="button"
                  onClick={() => handleFillDemo('23CSEBS001', 'password123')}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 text-xs font-medium transition-all text-center"
                >
                  Student
                </button>
                <button
                  type="button"
                  onClick={() => handleFillDemo('admin@smvec.ac.in', 'password123')}
                  className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-purple-50 hover:border-purple-300 text-slate-700 text-xs font-medium transition-all text-center"
                >
                  Admin
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Modal to customize app logo */}
        <LogoUploadModal
          isOpen={isLogoModalOpen}
          onClose={() => setIsLogoModalOpen(false)}
        />

      </div>
    </div>
  );
};
