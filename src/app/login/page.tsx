"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Mail, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import AuthLayout from "@/components/auth/AuthLayout";
import FormAlert from "@/components/auth/FormAlert";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next");
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  // Restore remembered email on initial load if previously saved
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEmail = localStorage.getItem("ile_remember_email");
      if (savedEmail) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    }
  }, []);

  const validateForm = () => {
    const errors: { email?: string; password?: string } = {};

    if (!email.trim()) {
      errors.email = "Please enter your email address.";
    } else if (!email.includes("@") || !email.includes(".")) {
      errors.email = "Please enter a valid email address.";
    }

    if (!password) {
      errors.password = "Please enter your password.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const isHostContext = Boolean(
    nextUrl && (nextUrl.startsWith("/host") || nextUrl.startsWith("/admin") || nextUrl.startsWith("/become-a-host"))
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoNotice(null);

    if (!validateForm()) return;

    setIsLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const user = await login({ email: cleanEmail, password });

      // Handle "Remember Me" preference
      if (typeof window !== "undefined") {
        if (rememberMe) {
          localStorage.setItem("ile_remember_email", cleanEmail);
        } else {
          localStorage.removeItem("ile_remember_email");
        }
      }

      // Honor safe relative nextUrl across guest, host, and admin routes (including notifications)
      const safeNext =
        nextUrl &&
        nextUrl.startsWith("/") &&
        !nextUrl.startsWith("//") &&
        !nextUrl.startsWith("/login")
          ? nextUrl
          : null;

      if (user.role === "admin") {
        router.push(safeNext || "/admin");
      } else if (safeNext && !safeNext.startsWith("/admin")) {
        router.push(safeNext);
      } else if (user.role === "host") {
        router.push("/host/dashboard");
      } else {
        router.push("/");
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "We couldn't sign you in with those details. Please check your credentials.";
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      heading={isHostContext ? "Host partner sign in" : "Welcome back to Ilé"}
      supportingText={
        isHostContext
          ? "Manage your apartments, review booking requests, and track verified payouts."
          : "Sign in to manage your stays, view arrival details, or switch to your hosting dashboard."
      }
      imageSrc="/images/auth-partner-showcase.png"
      imageAlt="Curated Abuja and Lagos apartment living space"
    >
      <div className="space-y-5">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EDF5F2] border border-[#0B5D45]/15 text-[#0B5D45] text-[12px] font-semibold tracking-wide">
          <ShieldCheck size={14} />
          <span>{isHostContext ? "Verified Partner & Admin Access" : "Guest & Host Account Access"}</span>
        </div>

        {/* Dynamic Alerts */}
        {errorMessage && <FormAlert type="error" message={errorMessage} />}
        {infoNotice && <FormAlert type="info" message={infoNotice} />}

        <form onSubmit={handleLogin} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[13px] font-semibold text-[#111827] tracking-tight"
            >
              Email address
            </label>
            <div className="relative">
              <input
                id="login-email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: "" });
                }}
                placeholder="you@example.com"
                autoComplete="email"
                disabled={isLoading}
                required
                className={`w-full h-[52px] px-4 pr-11 bg-white border rounded-[12px] text-[15px] text-[#111827] placeholder:text-[#9CA3AF] transition-colors duration-150 outline-none ${
                  fieldErrors.email
                    ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15 text-rose-900"
                    : "border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15"
                }`}
              />
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center pointer-events-none text-[#6B7280]">
                <Mail size={18} />
              </div>
            </div>
            {fieldErrors.email && (
              <p className="text-[12.5px] text-rose-600 font-medium leading-tight pt-0.5">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-[13px] font-semibold text-[#111827] tracking-tight"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: "" });
                }}
                placeholder="Enter your password"
                autoComplete="current-password"
                disabled={isLoading}
                required
                className={`w-full h-[52px] px-4 pr-11 bg-white border rounded-[12px] text-[15px] text-[#111827] placeholder:text-[#9CA3AF] transition-colors duration-150 outline-none ${
                  fieldErrors.password
                    ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15 text-rose-900"
                    : "border-[#D1D5DB] hover:border-[#9CA3AF] focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15"
                }`}
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] focus:outline-none transition-colors cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            {fieldErrors.password && (
              <p className="text-[12.5px] text-rose-600 font-medium leading-tight pt-0.5">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between text-[13px] pt-1">
            <label className="flex items-center gap-2.5 cursor-pointer select-none group">
              <input
                type="checkbox"
                name="rememberMe"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-[#D1D5DB] text-[#065F46] focus:ring-[#065F46]/20 cursor-pointer accent-[#065F46]"
              />
              <span className="text-[#4B5563] group-hover:text-[#111827] transition-colors font-medium">
                Remember email
              </span>
            </label>

            <Link
              href="/forgot-password"
              className="text-[13px] font-medium text-[#065F46] hover:text-[#044E39] hover:underline transition-colors"
            >
              Forgot password?
            </Link>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading}
              className="group relative w-full h-[52px] bg-[#0B5D45] hover:bg-[#084936] active:scale-[0.99] text-white rounded-[12px] font-medium text-[15px] flex items-center justify-center gap-2 transition-all duration-150 shadow-sm hover:shadow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0B5D45]/20"
            >
              {isLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin text-white/90" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight
                    size={17}
                    className="text-white/80 group-hover:translate-x-1 group-hover:text-white transition-transform duration-150"
                  />
                </>
              )}
            </button>
          </div>
        </form>

        <div className="pt-5 border-t border-[#E5E7EB] space-y-2.5 text-[13.5px] text-[#4B5563]">
          <p className="text-center">
            New to Ilé?{" "}
            <Link
              href={`/signup${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ""}`}
              className="font-semibold text-[#0B5D45] hover:text-[#084936] hover:underline transition-colors"
            >
              Create an account
            </Link>
          </p>
          {!isHostContext && (
            <p className="text-center text-[12.5px] text-[#6B7280]">
              Want to list your apartment?{" "}
              <Link href="/signup?role=host" className="font-medium text-[#111827] hover:text-[#0B5D45] underline underline-offset-2">
                Sign up as a host
              </Link>
            </p>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginForm />
    </Suspense>
  );
}
