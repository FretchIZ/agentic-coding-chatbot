'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/auth';

export default function SignInPage() {
  const { user, loading, refresh } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState(false);
  const [forgotNotice, setForgotNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace('/chat');
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid email or password.');
        return;
      }
      await refresh();
      router.replace('/chat');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return null;

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center px-5 py-12"
      style={{ backgroundColor: '#EEF2F4', color: '#14202B' }}
    >
      <div className="flex w-full max-w-[440px] flex-col gap-6">
        <Link href="/" className="flex items-center gap-2.5 text-[#14202B] no-underline">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#0F6E6E"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
          <span className="text-[20px] font-semibold tracking-[-0.01em]">Nesteir</span>
        </Link>

        <div
          className="flex flex-col gap-6 rounded-[12px] p-8"
          style={{ backgroundColor: '#FFFFFF', border: '1px solid #D5DDE2' }}
        >
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#14202B]">
              Sign in
            </h1>
            <p className="m-0 text-[15px] leading-[1.5] text-[#4A5866]">
              Use your email and password, or sign in with a passkey.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="email" className="text-[14px] font-medium text-[#14202B]">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-[46px] w-full rounded-[8px] border border-[#6F7F8B] bg-white px-3.5 text-[16px] text-[#14202B] outline-none focus:border-[#0F6E6E] focus:ring-2 focus:ring-[#0F6E6E]/25"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="password" className="text-[14px] font-medium text-[#14202B]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setForgotNotice(true)}
                    className="text-[14px] font-medium text-[#0F6E6E] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 12 characters"
                    className="h-[46px] min-w-0 flex-1 rounded-[8px] border border-[#6F7F8B] bg-white px-3.5 text-[16px] text-[#14202B] outline-none focus:border-[#0F6E6E] focus:ring-2 focus:ring-[#0F6E6E]/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="h-[46px] min-w-[64px] shrink-0 rounded-[8px] border border-[#6F7F8B] bg-white px-3 text-[14px] font-medium text-[#14202B] hover:bg-[#F7F9FA]"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </div>

            {forgotNotice && (
              <div
                role="status"
                className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900"
              >
                If an account with that email exists, password reset instructions are handled via the secure Python auth service (<code>/forgot-password</code>).
              </div>
            )}

            <div className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="h-[48px] w-full rounded-[8px] bg-[#0F6E6E] text-[16px] font-semibold text-white transition-colors hover:bg-[#0C5A5A] disabled:opacity-50"
              >
                {submitting ? 'Signing in...' : 'Sign in'}
              </button>

              <div className="flex items-center gap-3 text-[13px] text-[#4A5866]">
                <div className="h-px flex-1 bg-[#D5DDE2]" />
                <span>or</span>
                <div className="h-px flex-1 bg-[#D5DDE2]" />
              </div>

              <button
                type="button"
                onClick={() => setPasskeyNotice(true)}
                className="flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[8px] border border-[#6F7F8B] bg-white text-[16px] font-medium text-[#14202B] hover:bg-[#F7F9FA]"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="12" r="4" />
                  <path d="M12 12h9" />
                  <path d="M18 12v3" />
                  <path d="M21 12v2" />
                </svg>
                Sign in with a passkey
              </button>

              {passkeyNotice && (
                <p className="m-0 text-center text-xs text-[#4A5866]">
                  Passkey sign-in is coming soon.
                </p>
              )}
            </div>

            <p className="m-0 text-center text-[14px] text-[#4A5866]">
              New here?{' '}
              <Link href="/sign-up" className="font-medium text-[#0F6E6E] hover:underline">
                Create an account
              </Link>
            </p>
          </form>
        </div>

        <p className="m-0 text-center text-[13px] leading-[1.5] text-[#4A5866]">
          Email verified at signup. Two-step sign-in. Sessions end after inactivity.
        </p>
      </div>
    </div>
  );
}
