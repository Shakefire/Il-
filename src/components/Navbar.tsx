"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import {
  Menu,
  X,
  Bell,
  Heart,
  User as UserIcon,
  LogOut,
  ShieldCheck,
  Building2,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { motion, AnimatePresence } from "framer-motion";
import BrandLogo from "@/components/BrandLogo";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, logout } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  // Prevent hydration mismatch: auth state is only known after mount
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mounted || !isAuthenticated) {
      setUnreadCount(0);
      return;
    }
    let cancelled = false;
    const loadUnread = async () => {
      try {
        const token =
          typeof window !== "undefined" ? localStorage.getItem("ile_token") : null;
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/notifications?limit=1", {
          credentials: "include",
          headers,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setUnreadCount(Number(data.unreadCount) || 0);
      } catch {
        // Badge is best-effort.
      }
    };
    void loadUnread();
    // Short poll while authenticated + tab visible; pause when hidden.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadUnread();
    }, 12000);
    const onVis = () => {
      if (document.visibilityState === "visible") void loadUnread();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [mounted, isAuthenticated]);

  // Close profile dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isHomeActive = pathname === "/";
  const isSearchActive = pathname === "/search";

  const isAuthPage =
    [
      "/login",
      "/register",
      "/signup",
      "/forgot-password",
      "/reset-password",
    ].includes(pathname) ||
    pathname?.startsWith("/host/onboarding") ||
    pathname?.startsWith("/admin");

  if (isAuthPage) return null;

  const isAdmin = mounted && user?.role === "admin";
  const isHost = mounted && user?.role === "host";

  const handleLogout = async () => {
    setProfileDropdownOpen(false);
    setMobileMenuOpen(false);
    await logout();
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-50 bg-[#1A1A1A] border-b border-[#2A2A2A] text-white">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 h-20 flex items-center justify-between">
        {/* Brand Logo - Routes to /host/dashboard for host, /admin for admin, / for marketplace */}
        <Link
          href={isAdmin ? "/admin" : isHost ? "/host/dashboard" : "/"}
          className="flex items-center gap-2.5 group"
          aria-label="Ilé home"
        >
          <BrandLogo size={40} tone="light" />
        </Link>

        {/* Main Nav (Center) */}
        <nav className="hidden md:flex items-center space-x-10 text-[15px] font-medium text-[#DCDCDA]">
          {isAdmin ? (
            /* Admin Workspace Navigation */
            <Link
              href="/admin"
              className={`transition-colors py-2 relative hover:text-white flex items-center gap-1.5 text-amber-400 ${
                pathname?.startsWith("/admin") ? "font-semibold" : ""
              }`}
            >
              <ShieldCheck size={16} />
              <span>Admin Dashboard</span>
              {pathname?.startsWith("/admin") && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400 rounded-full" />
              )}
            </Link>
          ) : isHost ? (
            /* Host Workspace Navigation */
            <>
              <Link
                href="/host/dashboard"
                className={`transition-colors py-2 relative hover:text-white ${
                  pathname === "/host/dashboard" ? "text-white font-semibold" : ""
                }`}
              >
                <span>Host Dashboard</span>
                {pathname === "/host/dashboard" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5D45] rounded-full" />
                )}
              </Link>
              <Link
                href="/become-a-host"
                className={`transition-colors py-2 relative hover:text-white ${
                  pathname === "/become-a-host" ? "text-white font-semibold" : ""
                }`}
              >
                <span>List Property</span>
                {pathname === "/become-a-host" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5D45] rounded-full" />
                )}
              </Link>
            </>
          ) : (
            /* Public nav: Stays, Destinations, For Hosts, About Us, Help */
            <>
              <Link
                href="/search"
                className={`transition-colors py-2 relative hover:text-white ${
                  isSearchActive || isHomeActive ? "text-white font-semibold" : ""
                }`}
              >
                <span>Stays</span>
                {(isSearchActive || isHomeActive) && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-white rounded-sm" />
                )}
              </Link>

              <Link
                href="/#destinations"
                className="transition-colors py-2 relative hover:text-white"
              >
                <span>Destinations</span>
              </Link>

              <Link
                href="/host"
                className={`transition-colors py-2 relative hover:text-white ${
                  pathname === "/host" || pathname === "/become-a-host"
                    ? "text-white font-semibold"
                    : ""
                }`}
              >
                <span>For Hosts</span>
                {(pathname === "/host" || pathname === "/become-a-host") && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5D45] rounded-sm" />
                )}
              </Link>

              <Link
                href="/about"
                className={`transition-colors py-2 relative hover:text-white ${
                  pathname === "/about" ? "text-white font-semibold" : ""
                }`}
              >
                <span>About Us</span>
                {pathname === "/about" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-white rounded-sm" />
                )}
              </Link>

              <Link
                href="/support"
                className={`transition-colors py-2 relative hover:text-white ${
                  pathname === "/support" ? "text-white font-semibold" : ""
                }`}
              >
                <span>Help</span>
                {pathname === "/support" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-white rounded-sm" />
                )}
              </Link>
            </>
          )}
        </nav>

        {/* Top Right Utilities & Auth Actions */}
        <div className="hidden lg:flex items-center space-x-5 text-[14px]">
          {/* Marketplace Utility Icons (Notifications & Saved Favorites) */}
          <div className="flex items-center space-x-2 text-white/85 border-r border-[#333333] pr-4">
            <Link
              href="/notifications"
              className="p-2 rounded-lg hover:text-white hover:bg-white/10 transition-colors relative inline-flex"
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
            >
              <Bell size={18} className="text-white/90 hover:text-white" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#0B5D45] text-[10px] font-semibold text-white flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>

            <Link
              href="/saved"
              className="p-2 rounded-lg hover:text-white hover:bg-white/10 transition-colors relative inline-flex"
              aria-label="Saved stays"
            >
              <Heart
                size={18}
                className="text-white/90 hover:text-white"
              />
            </Link>
          </div>

          {/* Dynamic Auth Actions / User Menu */}
          {mounted && isAuthenticated && user ? (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/10 transition-colors text-white cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-[#0B5D45] text-white flex items-center justify-center font-semibold text-sm">
                  {user.firstName?.[0]?.toUpperCase() || user.email[0].toUpperCase()}
                </div>
                <span className="font-medium text-[14px]">
                  {user.firstName ? `${user.firstName}` : user.email.split("@")[0]}
                </span>
                <ChevronDown size={14} className="text-white/70" />
              </button>

              {/* Profile Dropdown */}
              <AnimatePresence>
                {profileDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                    style={{ transformOrigin: "top right" }}
                    className="absolute right-0 mt-2 w-60 bg-[#222222] border border-[#333333] rounded-2xl shadow-2xl py-2 z-50 text-sm overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[#333333]">
                      <p className="font-semibold text-white">
                        {user.firstName} {user.lastName}
                      </p>
                      <p className="text-xs text-[#8B8B86] truncate max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis block mt-0.5">
                        {user.email}
                      </p>
                      <span className="inline-block mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded bg-[#0B5D45]/30 text-[#8CE3C3] uppercase tracking-wider">
                        {user.role}
                      </span>
                    </div>

                    {isAdmin ? (
                      <Link
                        href="/admin"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-amber-400 hover:text-amber-300 hover:bg-white/5 transition-colors font-medium min-h-[44px]"
                      >
                        <ShieldCheck size={16} aria-hidden="true" />
                        <span>Admin dashboard</span>
                      </Link>
                    ) : (
                      <>
                        <Link
                          href="/trips"
                          onClick={() => setProfileDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2.5 text-white/90 hover:text-white hover:bg-white/5 transition-colors font-medium min-h-[44px]"
                        >
                          <UserIcon size={16} aria-hidden="true" />
                          <span>My trips</span>
                        </Link>
                        <Link
                          href="/profile"
                          onClick={() => setProfileDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2.5 text-white/90 hover:text-white hover:bg-white/5 transition-colors font-medium min-h-[44px]"
                        >
                          <UserIcon size={16} aria-hidden="true" />
                          <span>Account</span>
                        </Link>
                        {isHost ? (
                          <Link
                            href="/host/dashboard"
                            onClick={() => setProfileDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2.5 text-white/90 hover:text-white hover:bg-white/5 transition-colors font-medium min-h-[44px]"
                          >
                            <Building2 size={16} className="text-[#0B5D45]" aria-hidden="true" />
                            <span>Host dashboard</span>
                          </Link>
                        ) : (
                          <Link
                            href="/become-a-host"
                            onClick={() => setProfileDropdownOpen(false)}
                            className="flex items-center gap-2.5 px-4 py-2.5 text-white/90 hover:text-white hover:bg-white/5 transition-colors font-medium min-h-[44px]"
                          >
                            <Building2 size={16} aria-hidden="true" />
                            <span>Become a host</span>
                          </Link>
                        )}
                      </>
                    )}

                    <div className="border-t border-[#333333] pt-1 mt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors text-left cursor-pointer"
                      >
                        <LogOut size={16} />
                        <span>Log Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="flex items-center space-x-3">
              <Link
                href="/login"
                className="px-5 py-2.5 rounded-lg bg-[#0B5D45] hover:bg-[#084936] text-white font-semibold transition-colors text-[14px] flex items-center gap-2 min-h-[44px]"
              >
                <span>Sign In</span>
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-2 text-white/80 hover:text-white focus:outline-none"
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#1A1A1A] border-b border-[#2E2E2E] px-6 py-6 space-y-4">
          {isAdmin ? (
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-amber-400 font-semibold text-lg"
            >
              Admin Dashboard
            </Link>
          ) : isHost ? (
            <>
              <Link
                href="/host/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-white font-medium text-lg hover:text-[#0B5D45]"
              >
                Host Dashboard
              </Link>
              <Link
                href="/become-a-host"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-white font-medium text-lg hover:text-[#0B5D45]"
              >
                List Property
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/search"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 text-white font-medium min-h-[44px]"
              >
                Stays
              </Link>
              <Link
                href="/#destinations"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 text-white font-medium min-h-[44px]"
              >
                Destinations
              </Link>
              <Link
                href="/host"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 text-white font-medium min-h-[44px]"
              >
                For Hosts
              </Link>
              <Link
                href="/about"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 text-white font-medium min-h-[44px]"
              >
                About Us
              </Link>
              <Link
                href="/support"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 text-white font-medium min-h-[44px]"
              >
                Help
              </Link>
            </>
          )}

          <div className="pt-4 border-t border-[#2E2E2E] flex flex-col gap-3">
            {mounted && isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 text-center text-red-400 border border-red-500/20 rounded-lg bg-red-500/10 font-medium cursor-pointer min-h-[44px]"
              >
                Log out
              </button>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 text-center text-white border border-[#333333] rounded-lg bg-[#242424] font-medium min-h-[44px] inline-flex items-center justify-center"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 text-center text-white bg-[#0B5D45] hover:bg-[#084936] rounded-lg flex items-center justify-center gap-2 font-semibold min-h-[44px]"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
