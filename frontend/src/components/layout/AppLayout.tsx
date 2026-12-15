import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard, FolderKanban, CheckSquare, Users, BarChart3, Bell, LogOut, Menu, X,
  User as UserIcon, Activity, ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { SocketProvider, useSocketConnected } from '../../context/SocketContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { timeAgo } from '../../utils/format';
import Avatar from '../ui/Avatar';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/activity', label: 'Activity', icon: Activity },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  return (
    <>
      <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-800/60">
        <span className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center">
          <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round">
            <path d="M9 21.5c0-4.5 4-5.5 7-6.5s5-2 5-4.5" />
            <circle cx="9" cy="21.5" r="2.2" fill="white" stroke="none" />
            <circle cx="21" cy="10.5" r="2.2" fill="white" stroke="none" />
          </svg>
        </span>
        <span className="text-white font-semibold text-lg tracking-tight">FlowForge</span>
      </Link>
      <nav className="flex-1 px-3 py-4 space-y-0.5" aria-label="Main navigation">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-brand-600/20 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`
            }
          >
            <Icon className="w-[18px] h-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="px-5 py-4 border-t border-slate-800/60">
        <p className="text-xs text-slate-300 truncate" title={user?.workspaceName}>{user?.workspaceName ?? 'Company workspace'}</p>
        <p className="text-[11px] text-slate-500 mt-1">Private company workspace</p>
      </div>
    </>
  );
}

function NotificationBell() {
  const { notifications, unread, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-1.5rem)] card shadow-lg z-40 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold">Notifications</h3>
            {unread > 0 && (
              <button onClick={() => void markAllRead()} className="text-xs font-medium text-brand-600 hover:text-brand-700">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">You're all caught up 🎉</p>
            ) : (
              notifications.slice(0, 15).map((n) => {
                const projId = typeof n.project === 'object' && n.project ? n.project._id : n.project;
                return (
                  <button
                    key={n._id}
                    onClick={() => {
                      void markRead(n._id);
                      setOpen(false);
                      if (projId) navigate(`/projects/${projId}`);
                    }}
                    className={`w-full text-left px-4 py-3 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors ${!n.read ? 'bg-brand-50/60' : ''}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.read ? 'bg-transparent' : 'bg-brand-500'}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 leading-snug">{n.title}</p>
                        {n.message && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>}
                        <p className="text-[11px] text-slate-400 mt-1">{timeAgo(n.createdAt)}</p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-100" aria-label="Account menu">
        <Avatar name={user?.name} size="sm" />
        <span className="hidden md:block text-sm font-medium text-slate-700 max-w-[140px] truncate">{user?.name}</span>
        <ChevronDown className="w-4 h-4 text-slate-400 hidden md:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 card shadow-lg z-40 overflow-hidden py-1">
          <div className="px-4 py-2.5 border-b border-slate-100">
            <p className="text-sm font-medium text-slate-800 truncate">{user?.name}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button onClick={() => { setOpen(false); navigate('/profile'); }} className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <UserIcon className="w-4 h-4" /> Profile & settings
          </button>
          <button
            onClick={() => { setOpen(false); logout(); navigate('/login'); }}
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
          >
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const connected = useSocketConnected();

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-60 bg-slate-900 fixed inset-y-0 left-0 z-30">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex flex-col w-64 bg-slate-900 h-full">
            <button onClick={() => setMobileOpen(false)} className="absolute top-4 right-3 text-slate-400 hover:text-white p-1" aria-label="Close menu">
              <X className="w-5 h-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white/90 backdrop-blur border-b border-slate-200 flex items-center gap-3 px-4 sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Open menu">
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex-1" />
          <span className={`hidden sm:flex items-center gap-1.5 text-xs font-medium ${connected ? 'text-emerald-600' : 'text-slate-400'}`} title="Real-time connection status">
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            {connected ? 'Live' : 'Offline'}
          </span>
          <NotificationBell />
          <UserMenu />
        </header>
        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function AppLayout() {
  return (
    <SocketProvider>
      <NotificationProvider>
        <Shell />
      </NotificationProvider>
    </SocketProvider>
  );
}
