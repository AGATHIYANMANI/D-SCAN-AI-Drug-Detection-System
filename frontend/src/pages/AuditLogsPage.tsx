import React, { useEffect, useState } from "react";
import { ScrollText, ShieldAlert } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, EmptyState, Input, Select } from "@/components/ui/Primitives";
import { StatusPill } from "@/components/StatusBadges";
import type { AuditLogItem } from "@/types";
import { formatDateTime } from "@/utils/format";

export const AuditLogsPage: React.FC = () => {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [recordType, setRecordType] = useState("All");
  const [username, setUsername] = useState("");
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    const params: Record<string, string> = { limit: "100" };
    if (recordType !== "All") params.record_type = recordType;
    if (username.trim()) params.username = username.trim();

    api
      .get("/api/audit-logs", { params })
      .then((res) => {
        setForbidden(false);
        setLogs(res.data.items || []);
        setTotal(res.data.total || 0);
      })
      .catch((err) => {
        if (err?.response?.status === 403) setForbidden(true);
      });
  }, [recordType, username]);

  if (forbidden) {
    return (
      <Card>
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-[#EF4444]" />}
          title="Restricted Audit Access"
          subtitle="Audit Logs are restricted to Administrator and Auditor roles to protect oversight integrity."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">Immutable Security &amp; Forensic Audit Logs</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Append-only log of authentication, sample intake, sensor uploads, AI predictions, evidence verification, and administrative changes ({total} total).
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-3.5">
          <Input
            placeholder="Filter by username..."
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <Select value={recordType} onChange={(e) => setRecordType(e.target.value)}>
            <option value="All">All Record Types</option>
            <option value="Auth">Auth</option>
            <option value="Sample">Sample</option>
            <option value="TestRecord">TestRecord</option>
            <option value="SensorReading">SensorReading</option>
            <option value="AIPrediction">AIPrediction</option>
            <option value="EvidenceRecord">EvidenceRecord</option>
            <option value="LabConfirmation">LabConfirmation</option>
            <option value="Device">Device</option>
            <option value="User">User</option>
            <option value="Report">Report</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Details / Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/60">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={<ScrollText className="w-6 h-6" />} title="No audit logs found" />
                  </td>
                </tr>
              ) : (
                logs.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F1F5F9]/30">
                    <td className="px-4 py-2.5 text-[#64748B] whitespace-nowrap">
                      {formatDateTime(a.created_at, user?.timezone)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#0F172A]">{a.username || "system"}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#2563EB]">{a.action}</td>
                    <td className="px-4 py-2.5">
                      {a.record_type} {a.record_id ? <span className="font-mono text-[#64748B]">({a.record_id})</span> : ""}
                    </td>
                    <td className="px-4 py-2.5"><StatusPill status={a.action_status} /></td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B] max-w-md truncate">
                      {a.new_value ? JSON.stringify(a.new_value) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
