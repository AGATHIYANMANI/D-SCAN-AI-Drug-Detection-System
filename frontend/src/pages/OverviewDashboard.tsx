import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  HelpCircle,
  Layers,
  ShieldCheck,
  TestTube2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, CardHeader, Input, Select, Skeleton } from "@/components/ui/Primitives";
import { DemoBadge, PreliminaryNoticeBanner, ScreeningBadge, StatusPill } from "@/components/StatusBadges";
import { formatDateTime, truncateHash } from "@/utils/format";

const RESULT_COLORS: Record<string, string> = {
  Positive: "#EF4444",
  Negative: "#10B981",
  Uncertain: "#F59E0B",
  Unknown: "#64748B",
  Pending: "#3B82F6",
};

const LAB_COLORS = ["#3B82F6", "#F59E0B", "#10B981", "#2563EB", "#8B5CF6", "#EF4444", "#64748B"];

export const OverviewDashboard: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [trends, setTrends] = useState<any>({ daily_trends: [], monthly_activity: [] });
  const [dist, setDist] = useState<any>({ result_distribution: [], lab_status_distribution: [], device_activity: [] });

  const [officers, setOfficers] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [filters, setFilters] = useState({
    date_from: "",
    date_to: "",
    result: "All",
    officer_id: "All",
    device_id: "All",
  });

  useEffect(() => {
    Promise.all([api.get("/api/users"), api.get("/api/devices")])
      .then(([uRes, dRes]) => {
        setOfficers(uRes.data || []);
        setDevices(dRes.data || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params: Record<string, string> = {};
    if (filters.date_from) params.date_from = `${filters.date_from}T00:00:00Z`;
    if (filters.date_to) params.date_to = `${filters.date_to}T23:59:59Z`;
    if (filters.result !== "All") params.result = filters.result;
    if (filters.officer_id !== "All") params.officer_id = filters.officer_id;
    if (filters.device_id !== "All") params.device_id = filters.device_id;

    Promise.all([
      api.get("/api/analytics/overview", { params }),
      api.get("/api/analytics/trends", { params }),
      api.get("/api/analytics/distribution", { params }),
    ])
      .then(([ovRes, trRes, dsRes]) => {
        setOverview(ovRes.data);
        setTrends(trRes.data);
        setDist(dsRes.data);
      })
      .finally(() => setLoading(false));
  }, [filters]);

  const kpis = overview?.kpis;

  const kpiCards = [
    { label: "Total Tests", value: kpis?.total_tests ?? 0, icon: TestTube2, accent: "text-[#3B82F6]" },
    { label: "Positive Results", value: kpis?.positive_results ?? 0, icon: AlertTriangle, accent: "text-[#EF4444]" },
    { label: "Negative Results", value: kpis?.negative_results ?? 0, icon: CheckCircle2, accent: "text-[#10B981]" },
    { label: "Uncertain Results", value: kpis?.uncertain_results ?? 0, icon: HelpCircle, accent: "text-[#F59E0B]" },
    { label: "Unknown Results", value: kpis?.unknown_results ?? 0, icon: Activity, accent: "text-[#64748B]" },
    { label: "Pending Lab Confirmations", value: kpis?.pending_lab_confirmations ?? 0, icon: FlaskConical, accent: "text-[#2563EB]" },
    { label: "Registered Samples", value: kpis?.registered_samples ?? 0, icon: Layers, accent: "text-[#3B82F6]" },
    {
      label: "Connected Devices",
      value: kpis ? `${kpis.connected_devices} / ${kpis.total_devices}` : "0 / 0",
      icon: Cpu,
      accent: "text-[#10B981]",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Overview Dashboard</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Real-time database statistics across field screening, AI inference, evidence hashing, and CFSL lab confirmations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DemoBadge isDemo />
        </div>
      </div>

      <PreliminaryNoticeBanner />

      {/* Filters Bar */}
      <Card>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 py-3.5">
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">From Date</label>
            <Input
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">To Date</label>
            <Input
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Result Category</label>
            <Select
              value={filters.result}
              onChange={(e) => setFilters((f) => ({ ...f, result: e.target.value }))}
            >
              <option value="All">All Categories</option>
              <option value="Positive">Positive</option>
              <option value="Negative">Negative</option>
              <option value="Uncertain">Uncertain</option>
              <option value="Unknown">Unknown</option>
            </Select>
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Officer</label>
            <Select
              value={filters.officer_id}
              onChange={(e) => setFilters((f) => ({ ...f, officer_id: e.target.value }))}
            >
              <option value="All">All Officers</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name} ({o.badge_id})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-[11px] text-[#64748B] mb-1">Device</label>
            <Select
              value={filters.device_id}
              onChange={(e) => setFilters((f) => ({ ...f, device_id: e.target.value }))}
            >
              <option value="All">All Devices</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.device_code}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs text-[#64748B] font-medium">{kpi.label}</p>
                  {loading ? (
                    <Skeleton className="h-7 w-16 mt-2" />
                  ) : (
                    <p className="text-2xl font-bold text-[#0F172A] mt-1">{kpi.value}</p>
                  )}
                </div>
                <div className="h-10 w-10 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] flex items-center justify-center">
                  <Icon className={`w-5 h-5 ${kpi.accent}`} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 6 Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Test Results Distribution (Donut) */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">1. Test Results Distribution</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={dist.result_distribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                >
                  {(dist.result_distribution || []).map((entry: any) => (
                    <Cell key={entry.name} fill={RESULT_COLORS[entry.name] || "#3B82F6"} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 2. Monthly Testing Activity (Bar) */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">2. Monthly Testing Activity</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends.monthly_activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} />
                <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Bar dataKey="total" name="Total Tests" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 3. Daily Test Trends (Line) */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">3. Daily Test Trends</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends.daily_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Legend />
                <Line type="monotone" dataKey="total" name="Total" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="Positive" stroke="#EF4444" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="Negative" stroke="#10B981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 4. Screening Result Distribution (Stacked Bar) */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">4. Screening Result Distribution (Stacked)</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends.daily_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Legend />
                <Bar dataKey="Positive" stackId="a" fill="#EF4444" />
                <Bar dataKey="Negative" stackId="a" fill="#10B981" />
                <Bar dataKey="Uncertain" stackId="a" fill="#F59E0B" />
                <Bar dataKey="Unknown" stackId="a" fill="#64748B" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 5. Laboratory Confirmation Status (Donut) */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">5. Laboratory Confirmation Status</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={dist.lab_status_distribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={88}
                  paddingAngle={2}
                >
                  {(dist.lab_status_distribution || []).map((_: any, i: number) => (
                    <Cell key={i} fill={LAB_COLORS[i % LAB_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 6. Device Activity Visualization */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">6. Device Activity &amp; Screening Volume</h2>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist.device_activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="device_code" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#E2E8F0", color: "#0F172A" }} />
                <Legend />
                <Bar dataKey="tests_performed" name="Lifetime Tests" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="filtered_tests" name="Filtered Tests" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* 6 Operational Summary Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Test Records */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Recent Test Records</h2>
            <Link to="/tests" className="text-xs text-[#2563EB] hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.recent_tests || []).map((t: any) => (
              <Link
                key={t.id}
                to={`/tests/${t.id}`}
                className="flex items-center justify-between px-5 py-3 hover:bg-[#F1F5F9]/50 transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold text-[#0F172A]">{t.sample_id}</span>
                    <DemoBadge isDemo={t.is_demo} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {t.case_number} · {t.device_code}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <ScreeningBadge result={t.screening_result} />
                  <p className="text-[11px] text-[#64748B]">{formatDateTime(t.test_date, user?.timezone)}</p>
                </div>
              </Link>
            ))}
          </CardContent>
        </Card>

        {/* Latest AI Predictions */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Latest AI Predictions (Preliminary)</h2>
            <Link to="/ai-analysis" className="text-xs text-[#2563EB] hover:underline">
              AI Console
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.latest_predictions || []).map((p: any) => (
              <div key={p.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold">{p.sample_id}</span>
                    <DemoBadge isDemo={p.is_demo} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Model {p.model_version} · {p.human_review_status}
                  </p>
                </div>
                <div className="text-right">
                  <ScreeningBadge result={p.screening_classification} />
                  <p className="text-[11px] text-[#64748B] mt-1">
                    Score: {p.confidence_score != null ? `${p.confidence_score}% (Uncalibrated)` : "N/A"}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Pending Lab Confirmations */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Pending Laboratory Confirmations</h2>
            <Link to="/lab-confirmation" className="text-xs text-[#2563EB] hover:underline">
              Manage Queue
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.pending_lab_list || []).map((l: any) => (
              <div key={l.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono font-semibold">{l.sample_id}</span>
                    <DemoBadge isDemo={l.is_demo} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {l.laboratory_reference_id || "Awaiting Lab Ref"} · {l.laboratory_name}
                  </p>
                </div>
                <StatusPill status={l.confirmation_status} />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Recent Evidence Records */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Recent Digital Evidence Records</h2>
            <Link to="/evidence" className="text-xs text-[#2563EB] hover:underline">
              Evidence Vault
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.recent_evidence || []).map((e: any) => (
              <div key={e.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                    <span className="text-sm font-mono font-semibold">{e.evidence_code}</span>
                    <span className="text-xs text-[#64748B]">({e.sample_id})</span>
                  </div>
                  <p className="text-[11px] font-mono text-[#64748B] mt-0.5">
                    SHA-256: {truncateHash(e.sha256_hash, 12)}
                  </p>
                </div>
                <StatusPill status={e.verification_status} />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Device Connection Status */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Device Connection Status</h2>
            <Link to="/devices" className="text-xs text-[#2563EB] hover:underline">
              Manage Fleet
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.device_statuses || []).map((d: any) => (
              <div key={d.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {d.device_code} <span className="text-xs font-normal text-[#64748B]">· {d.assigned_location}</span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Tests: {d.total_tests_performed} · Battery: {d.battery_level ?? "—"}%
                  </p>
                </div>
                <StatusPill status={d.status} />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Recent System Activities */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Recent System Activities</h2>
            <Link to="/audit-logs" className="text-xs text-[#2563EB] hover:underline">
              Audit Trail
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2E8F0]/60 p-0">
            {(overview?.recent_activities || []).map((a: any) => (
              <div key={a.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="text-xs font-mono font-semibold text-[#2563EB]">{a.action}</div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {a.username} · {a.record_type} {a.record_id ? `(${a.record_id})` : ""}
                  </p>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {formatDateTime(a.created_at, user?.timezone)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
