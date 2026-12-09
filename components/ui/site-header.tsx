/**
 * STABILITY CONTRACT — read before editing this file
 *
 * [site-header.tsx]
 * - isHydrated guard prevents Sign In button flashing during SSR/hydration
 * - Home nav link MUST point to /dashboard — DO NOT change to "/"
 * - Admin Portal link is ONLY shown for role === 'Admin'
 * - isLoggedIn is derived AFTER hydration using localStorage (no next-auth)
 * - Returns null on /admin/* routes — admin pages must not show student header
 */
"use client";
import Link from 'next/link';
import { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
import { NotificationPanel } from '@/components/shared/NotificationPanel';
import { UserCircle } from 'lucide-react'
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { AppLogo } from '@/components/ui/app-logo';
import { SchoolBadge } from '@/components/school/SchoolBadge';
import { useSchoolBadge } from '@/components/school/SchoolBadgeContext';

const navItems: Array<{ label: string; href: Route }> = [];
// Nav links have moved to the sidebar — top bar shows logo + user menu only

export function SiteHeader() {
  const pathname = usePathname();
  const schoolBadge = useSchoolBadge();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [userGrade, setUserGrade] = useState('Grade 10');
  const [userRole, setUserRole] = useState('Student');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    // Fetch user data from localStorage (this is where you'd store it after login)
    const storedUserId = localStorage.getItem('userId');
    const storedUserName = localStorage.getItem('userName');
    const storedUserGrade = localStorage.getItem('userGrade');
    const storedUserRole = localStorage.getItem('userRole');

    // Only set as logged in if userId exists
    if (storedUserId && storedUserName) {
      setIsLoggedIn(true);
      setUserName(storedUserName);
      setUserGrade(storedUserGrade || 'Grade 10');
      setUserRole(storedUserRole || 'Student');
    } else {
      setIsLoggedIn(false);
      setUserName(null);
    }
    setIsHydrated(true);
  }, []);

  // Generate user initials from name
  const getUserInitials = (name: string | null) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const userInitials = getUserInitials(userName);
  const normalizedRole = userRole.toLowerCase();
  const isParentRole = normalizedRole === 'parent' || pathname.startsWith('/parent');
  const headerRole: 'student' | 'parent' = isParentRole ? 'parent' : 'student';
  const userSubtitle = isParentRole ? 'Parent Account' : `${userGrade} · ${userRole}`;

  /**
   * USER MENU CLOSE CONTRACT
   * Closes on: outside mousedown, Escape key,
   *   any menu item click, page scroll
   * menuRef must wrap BOTH button AND panel
   * useEffect deps: [menuOpen] - re-registers
   *   listener each time menu opens/closes
   * mousedown preferred over click -
   *   fires before other click handlers
   * Each menu item calls setMenuOpen(false)
   *   before its own action
   */
  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    const handleScroll = () => {
      setMenuOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    document.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('scroll', handleScroll);
    };
  }, [menuOpen]);

  const toggleMenu = useCallback(() => {
    setMenuOpen((prev) => !prev);
  }, []);

  // Admin, teacher, and parent pages have their own navigation.
  // Landing and subscribe pages are standalone public pages.
  if (
    pathname === '/' ||
    pathname.startsWith('/schools') ||
    pathname.startsWith('/subscribe') ||
    pathname.startsWith('/join') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/teacher') ||
    pathname.startsWith('/parent') ||
    pathname.startsWith('/school')
  ) return null;

  return (
    <nav className="sticky top-0 z-40 w-full h-16 bg-white border-b border-[#e5eeff] dark:bg-slate-900 dark:border-slate-700 flex items-center justify-between px-10"
      style={{ boxShadow: '0 2px 12px rgba(0,88,190,.06)' }}
    >
      <div className="flex items-center">
        <Link
          href="/dashboard"
          className="qs font-bold text-[22px] text-[#006e2f] no-underline flex items-center gap-2"
          aria-label="Student Assistant — go to home"
        >
          <AppLogo
            size={32}
            alt=""
            className="rounded-xl"
            priority
            ariaHidden
          />
          Student Assistant
        </Link>
        {schoolBadge ? (
          <>
            <span aria-hidden="true" className="mx-3 h-8 border-l border-slate-300 dark:border-slate-700" />
            <SchoolBadge name={schoolBadge.name} logoUrl={schoolBadge.logoUrl} size={36} />
          </>
        ) : null}
      </div>

      <div className="flex items-center gap-3">
        <NotificationPanel
          fetchUrl={headerRole === 'parent' ? '/api/parent/notifications' : '/api/student/notifications'}
          markReadUrl={headerRole === 'parent' ? '/api/parent/notifications/read' : '/api/student/notifications/read'}
          emptyMessage={
            headerRole === 'parent'
              ? 'No new updates for your children'
              : 'No pending assignments or updates'
          }
          role={headerRole}
        />

        {/* Show skeleton during hydration to prevent Sign In flash */}
        {!isHydrated ? (
          <div className="w-10 h-10 rounded-full bg-[#e5eeff] dark:bg-slate-700 animate-pulse" />
        ) : isLoggedIn ? (
          <div ref={menuRef} className="relative" data-user-menu>
            <button
              onClick={toggleMenu}
              aria-label="User menu"
              aria-expanded={menuOpen}
              aria-haspopup="true"
              className="w-10 h-10 rounded-full bg-[#d3e4fe] border-2 border-[#22c55e] dark:bg-slate-800 dark:border-cyan-500 flex items-center justify-center font-bold text-[#006e2f] dark:text-cyan-200 text-xs qs"
            >
              {userInitials}
            </button>

            <div
              id="umenu"
              role="menu"
              className={`${menuOpen ? '' : 'hidden'} absolute top-11 right-0 bg-white dark:bg-slate-900 rounded-2xl border border-[#e5eeff] dark:border-slate-700 py-2 min-w-[200px]`}
              style={{ boxShadow: '0 8px 32px rgba(0,88,190,.14)' }}
            >
              <div className="px-4 py-3 border-b border-[#f8f9ff] dark:border-slate-700">
                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{userName}</p>
                <p className="text-xs text-[#374151] dark:text-slate-400">{userSubtitle}</p>
              </div>
              <a href="/profile/edit" role="menuitem" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm text-[#0b1c30] dark:text-slate-200 hover:bg-[#eff4ff] dark:hover:bg-slate-800 transition-colors min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset">
                <UserCircle size={16} aria-hidden="true" className="text-gray-400" />
                Edit Profile
              </a>

              {/* Only show Admin Portal link for admin role */}
              {userRole === 'Admin' && (
                <Link
                  href={'/admin' as Route}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm text-[#0b1c30] dark:text-slate-200 hover:bg-[#eff4ff] dark:hover:bg-slate-800 transition-colors"
                >
                  <span className="mat text-[#0058be] text-lg">
                    admin_panel_settings
                  </span>
                  Admin Portal
                </Link>
              )}

              <div onClick={() => setMenuOpen(false)}>
                <ThemeToggle className="rounded-none px-4" />
              </div>

              <div className="border-t border-[#f8f9ff] dark:border-slate-700 mt-1 pt-1">
                <button
                  onClick={async () => {
                    setMenuOpen(false);
                    // 1. Clear ALL auth cookies server-side
                    try {
                      await fetch('/api/auth/logout', { method: 'POST' });
                    } catch {
                      // Non-critical — continue logout
                    }
                    if (typeof window !== 'undefined') {
                      // 2. Clear ALL client-side storage
                      localStorage.clear();
                      sessionStorage.clear();
                      // 3. Clear document cookies client-side too
                      document.cookie.split(';').forEach(c => {
                        document.cookie = c.trim().split('=')[0] +
                          '=;expires=Thu, 01 Jan 1970 00:00:00 UTC;path=/';
                      });
                    }
                    // 4. Hard redirect — not router.push — forces complete
                    //    page unload with no React state cache
                    window.location.replace('/login');
                  }}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-[#ba1a1a] dark:text-rose-400 hover:bg-[#fff4f4] dark:hover:bg-rose-950/40 transition-colors text-left"
                >
                  <span className="mat text-[#ba1a1a] text-lg">logout</span>
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        ) : (
            <Link
            href={'/login' as Route}
            className="min-h-[44px] px-4 py-2 bg-[#0058be] text-white rounded-lg text-sm font-medium hover:bg-[#003da8] transition-colors inline-flex items-center"
          >
            Sign In
          </Link>
        )}
      </div>
    </nav>
  );
}
