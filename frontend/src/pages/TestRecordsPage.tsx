import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowUpDown, Download, Eye, FileText, Search } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, EmptyState, Input, Select, Skeleton } from "@/components/ui/Primitives";
import { DemoBadge, ScreeningBadge, StatusPill } from "@/components/StatusBadges";
import type { TestRecordItem } from "@/types";
import { formatDateTime } from "@/utils/format";

export const TestRecordsPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [records, setRecords] = useState<TestRecordItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [resultFilter, setResultFilter] = useState("All");
  const [officerFilter, setOfficerFilter] = useState("All");
  const [deviceFilter, setDeviceFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [sortBy, setSortBy] = useState("test_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const pageSize = 12;

  const [officers, setOfficers] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([api.get("/api/users"), api.get("/api/devices")])
      .then(([u, d]) => {
        setOfficers(u.data || []);
        setDevices(d.data || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params: Record<string, any> = {
      sort_by: sortBy,
      sort_dir: sortDir,
      limit: pageSize,
      offset: page * pageSize,
    };
    if (search.trim()) params.search = search.trim();
    if (resultFilter !== "All") params.result = resultFilter;
    if (officerFilter !== "All") params.officer_id = officerFilter;
    if (deviceFilter !== "All") params.device_id = deviceFilter;
    if (dateFrom) params.date_from = `${dateFrom}T00:00:00Z`;

    api
      .get("/api/tests", { params })
      .then((res) => {
        setRecords(res.data.items || []);
        setTotal(res.data.total || 0);
      })
      .finally(() => setLoading(false));
  }, [search, resultFilter, officerFilter, deviceFilter, dateFrom, sortBy, sortDir, page]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  const handleExport = async (fmt: "csv" | "pdf") => {
    try {
      const res = await api.get("/api/reports/export", {
        params: { report_type: "result_distribution", export_format: fmt, search: search || undefined },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `dscan_test_records.${fmt}`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast("Export Ready", `Downloaded ${fmt.toUpperCase()} report.`, "success");
    } catch (err: any) {
      toast("Export Failed", err?.response?.data?.detail || "Unauthorized or failed export.", "error");
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Test Record Management</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Search, filter, audit, and export screening records. Click any row to inspect full forensic workflow.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => handleExport("csv")}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => handleExport("pdf")}>
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 py-3.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
              placeholder="Search Sample ID..."
              className="pl-9"
            />
          </div>
          <Select
            value={resultFilter}
            onChange={(e) => {
              setPage(0);
              setResultFilter(e.target.value);
            }}
          >
            <option value="All">All Screening Results</option>
            <option value="Positive">Positive</option>
            <option value="Negative">Negative</option>
            <option value="Uncertain">Uncertain</option>
            <option value="Unknown">Unknown</option>
            <option value="Pending">Pending</option>
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(0);
              setDateFrom(e.target.value);
            }}
          />
          <Select
            value={officerFilter}
            onChange={(e) => {
              setPage(0);
              setOfficerFilter(e.target.value);
            }}
          >
            <option value="All">All Officers</option>
            {officers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.full_name}
              </option>
            ))}
          </Select>
          <Select
            value={deviceFilter}
            onChange={(e) => {
              setPage(0);
              setDeviceFilter(e.target.value);
            }}
          >
            <option value="All">All Devices</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.device_code}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Sample ID</th>
                <th className="px-4 py-3">Case ID</th>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort("test_date")}>
                  <span className="inline-flex items-center gap-1">
                    Test Date <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="px-4 py-3">Officer</th>
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort("screening_result")}>
                  <span className="inline-flex items-center gap-1">
                    Screening <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort("confidence_score")}>
                  <span className="inline-flex items-center gap-1">
                    Score <ArrowUpDown className="w-3 h-3" />
                  </span>
                </th>
                <th className="px-4 py-3">Workflow</th>
                <th className="px-4 py-3">Evidence</th>
                <th className="px-4 py-3">Lab Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/60">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={11} className="px-4 py-3">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={11}>
                    <EmptyState title="No test records match your filters" subtitle="Adjust search criteria or register a new sample." />
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => navigate(`/tests/${r.id}`)}
                    className="hover:bg-[#F1F5F9]/50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">
                      <div className="flex items-center gap-1.5">
                        <span>{r.sample_id}</span>
                        <DemoBadge isDemo={r.is_demo} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#64748B] font-mono">{r.case_number || "—"}</td>
                    <td className="px-4 py-3 text-[#334155]">{formatDateTime(r.test_date, user?.timezone)}</td>
                    <td className="px-4 py-3 text-[#334155]">{r.officer_id || r.officer_name}</td>
                    <td className="px-4 py-3 font-mono text-[#64748B]">{r.device_id}</td>
                    <td className="px-4 py-3">
                      <ScreeningBadge result={r.screening_result} />
                    </td>
                    <td className="px-4 py-3 font-mono text-[#334155]">
                      {r.confidence_score != null ? `${r.confidence_score}%` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={r.workflow_status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={r.evidence_status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill status={r.lab_confirmation_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/tests/${r.id}`);
                        }}
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Showing {records.length} of {total} record(s)
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span>
              Page {page + 1} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
};
