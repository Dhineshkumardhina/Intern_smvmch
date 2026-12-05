import React, { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, AlertTriangle, ArrowRight } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { COLLEGE_NAME } from '../core/auth/demoAccounts';

interface LoginPageProps {
  onLogin: (emailOrId: string, password: string) => Promise<{ success: boolean; message?: string }>;
  onNavigateToRegister?: () => void;
  onOpenForgotPassword: () => void;
  isLoading: boolean;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onOpenForgotPassword,
  isLoading,
}) => {
  const [emailOrId, setEmailOrId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!emailOrId.trim()) {
      setError('Please enter your Email Address or Registration ID.');
      return;
    }
    if (!password) {
      setError('Please enter your Password.');
      return;
    }
    const res = await onLogin(emailOrId, password);
    if (!res.success) {
      setError(res.message || 'Authentication failed. Check your credentials.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Clean Institutional Brand Header */}
        <div className="text-center">
          <div className="flex justify-center mb-2">
            <AppLogo
              size="xl"
              showText={true}
              showTagline={true}
              subText={COLLEGE_NAME}
              layout="vertical"
              className="mx-auto"
            />
          </div>
          <p className="text-[11px] font-medium text-neutral-500 mt-1">
            {COLLEGE_NAME} (SMVMCH)
          </p>
        </div>

        {/* Clean White Login Card */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-neutral-200/80 shadow-xs">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-neutral-900">Sign In</h2>
            <p className="text-xs text-neutral-500 mt-1">
              Enter your authorized SMVMCH email or Intern ID to continue
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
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
                  placeholder="e.g. name@smvmch.ac.in or Intern ID"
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

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 min-h-[44px] py-2.5 px-4 bg-[#3A4482] hover:bg-[#2D3566] disabled:bg-neutral-300 text-white rounded-xl font-semibold text-xs flex items-center justify-center space-x-2 transition-colors cursor-pointer"
            >
              <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
              {!isLoading && <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </form>

          {/* Institutional Provisioning Notice */}
          <div className="mt-6 pt-5 border-t border-neutral-100 text-center">
            <p className="text-[11px] text-neutral-500">
              Student and mentor accounts are registered directly by your Head of Department (HOD).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
