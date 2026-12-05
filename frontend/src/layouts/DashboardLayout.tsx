import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  BrainCircuit,
  ClipboardList,
  Cpu,
  FileBarChart2,
  FilePlus2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import api from "@/services/api";
import type { NotificationItem } from "@/types";
import { cn, formatDateTime } from "@/utils/format";

const NAV_ITEMS = [
  { to: "/", label: "Overview Dashboard", icon: LayoutDashboard },
  { to: "/register-sample", label: "Register Sample", icon: FilePlus2 },
  { to: "/tests", label: "Test Records", icon: ClipboardList },
  { to: "/sensor-monitoring", label: "Sensor Monitoring", icon: Activity },
  { to: "/ai-analysis", label: "AI Analysis", icon: BrainCircuit },
  { to: "/evidence", label: "Evidence Management", icon: ShieldCheck },
  { to: "/lab-confirmation", label: "Lab Confirmation", icon: FlaskConical },
  { to: "/reports", label: "Reports & Analytics", icon: FileBarChart2 },
  { to: "/devices", label: "Device Management", icon: Cpu },
  { to: "/users", label: "User Management", icon: Users },
  { to: "/audit-logs", label: "Audit Logs", icon: ScrollText },
  { to: "/settings", label: "Settings", icon: Settings },
];

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    api
      .get<NotificationItem[]>("/api/notifications")
      .then((res) => setNotifications(res.data))
      .catch(() => {});
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (globalSearch.trim()) {
      navigate(`/tests?search=${encodeURIComponent(globalSearch.trim())}`);
    }
  };

  const markRead = async (id: string, link?: string | null) => {
    try {
      await api.post(`/api/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {
      // ignore
    }
    setNotifOpen(false);
    if (link) navigate(link);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] flex">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Persistent Sidebar */}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#111C32] border-r border-[#233554] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#233554]">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#3B82F6]/20 border border-[#3B82F6]/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-[#3B82F6]" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-[#F8FAFC]">D-SCAN</div>
              <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                Forensic Intelligence
              </div>
            </div>
          </div>
          <button
            className="lg:hidden text-[#94A3B8] hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-[#3B82F6]/15 text-[#60A5FA] border border-[#3B82F6]/30"
                      : "text-[#94A3B8] hover:bg-[#17243A] hover:text-[#F8FAFC] border border-transparent"
                  )
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#233554]">
          <div className="rounded-lg bg-[#17243A] border border-[#233554] p-3">
            <div className="text-[11px] uppercase tracking-wider text-[#FBBF24] font-semibold">
              Pilot Mode Active
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-1 leading-relaxed">
              Demo records are tagged <span className="text-[#F8FAFC] font-medium">DEMO DATA</span>.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-16 bg-[#111C32]/90 backdrop-blur border-b border-[#233554] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:bg-[#17243A] hover:text-white"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>

            <form onSubmit={handleGlobalSearch} className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search Sample ID (e.g. DS-2026-0001) or Reference #..."
                className="w-full rounded-lg border border-[#233554] bg-[#0B1120] pl-9 pr-3 py-1.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg border border-[#233554] bg-[#17243A] text-[#94A3B8] hover:text-white"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] rounded-full bg-[#EF4444] px-1 text-[10px] font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#233554] bg-[#17243A] shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#233554] text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    System Notifications
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#233554]/60">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-[#94A3B8] text-center">No notifications.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => markRead(n.id, n.link)}
                          className={cn(
                            "w-full text-left p-3 hover:bg-[#1E2F4D] transition-colors",
                            !n.is_read && "bg-[#3B82F6]/5"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#F8FAFC]">{n.title}</span>
                            {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />}
                          </div>
                          <p className="text-xs text-[#94A3B8] mt-1">{n.message}</p>
                          <p className="text-[10px] text-[#64748B] mt-1">
                            {formatDateTime(n.created_at, user?.timezone)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile + Role Indicator */}
            <div className="hidden sm:flex items-center gap-2.5 rounded-lg border border-[#233554] bg-[#17243A] px-3 py-1.5">
              <div className="text-right">
                <div className="text-xs font-semibold text-[#F8FAFC] leading-tight">
                  {user?.full_name}
                </div>
                <div className="text-[10px] text-[#60A5FA] font-medium">
                  {user?.role_name} · {user?.badge_id}
                </div>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#233554] bg-[#17243A] px-3 py-2 text-xs font-medium text-[#94A3B8] hover:text-white hover:border-[#EF4444]/50"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
