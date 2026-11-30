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
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center items-center px-4 py-12 selection:bg-neutral-100 selection:text-neutral-900">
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
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl p-7 sm:p-8 border border-neutral-200/80 shadow-xs">
          <div className="mb-6 pb-4 border-b border-neutral-100">
            <h2 className="text-xl font-semibold text-neutral-900">Sign In</h2>
            <p className="text-xs text-neutral-500 mt-1">
              Enter your credentials to access your dashboard.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-800 text-xs flex items-center space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-neutral-900 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Email / User ID */}
            <div>
              <label className="block font-medium text-neutral-700 mb-1.5">
                Email Address or Registration ID <span className="text-neutral-700">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={emailOrId}
                  onChange={(e) => setEmailOrId(e.target.value)}
                  placeholder="e.g. user@college.edu or 23CSEBS001"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482] focus:ring-1 focus:ring-[#3A4482] text-xs text-neutral-900 placeholder:text-neutral-400"
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-medium text-neutral-700">
                  Password <span className="text-neutral-700">*</span>
                </label>
                <button
                  type="button"
                  onClick={onOpenForgotPassword}
                  className="text-xs font-medium text-[#3A4482] hover:text-[#2D3566]"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-[#3A4482] focus:ring-1 focus:ring-[#3A4482] text-xs text-neutral-900 placeholder:text-neutral-400"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3 text-neutral-400 hover:text-neutral-600"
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
                className="w-full py-2.5 px-4 bg-[#3A4482] hover:bg-[#2D3566] text-white font-medium rounded-xl transition-all shadow-xs flex items-center justify-center space-x-2 text-sm disabled:opacity-60"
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

          {/* Sample Logins: 1 HOD, 1 Mentor, 1 Student */}
          <div className="mt-6 pt-5 border-t border-neutral-100">
            <p className="text-[11px] text-neutral-400 text-center mb-2.5 font-medium">
              Sample Logins (Password: password123):
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleFillDemo('hod.csebs@smvec.ac.in', 'password123')}
                className="w-full py-2 px-3 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 hover:border-neutral-300 text-neutral-700 text-xs font-medium transition-all text-center"
              >
                HOD Login (hod.csebs@smvec.ac.in)
              </button>
              <button
                type="button"
                onClick={() => handleFillDemo('mentor.csebs@smvec.ac.in', 'password123')}
                className="w-full py-2 px-3 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 hover:border-neutral-300 text-neutral-700 text-xs font-medium transition-all text-center"
              >
                Mentor Login (mentor.csebs@smvec.ac.in)
              </button>
              <button
                type="button"
                onClick={() => handleFillDemo('student.csebs@smvec.ac.in', 'password123')}
                className="w-full py-2 px-3 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 hover:border-neutral-300 text-neutral-700 text-xs font-medium transition-all text-center"
              >
                Student Login (student.csebs@smvec.ac.in)
              </button>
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
