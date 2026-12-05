import React, { useEffect, useState } from "react";
import { CheckCircle2, FileCheck2, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, Input, Textarea } from "@/components/ui/Primitives";
import { DemoBadge, StatusPill } from "@/components/StatusBadges";
import type { EvidenceRecordItem } from "@/types";
import { formatDateTime, truncateHash } from "@/utils/format";

export const EvidenceManagementPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [records, setRecords] = useState<EvidenceRecordItem[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<EvidenceRecordItem | null>(null);
  const [verifyResult, setVerifyResult] = useState<any>(null);
  const [correctionReason, setCorrectionReason] = useState("");

  const load = () => {
    api
      .get<EvidenceRecordItem[]>("/api/evidence", { params: search ? { search } : {} })
      .then((res) => setRecords(res.data || []));
  };

  useEffect(() => {
    load();
  }, [search]);

  const inspectRecord = async (id: string) => {
    setVerifyResult(null);
    const res = await api.get<EvidenceRecordItem>(`/api/evidence/${id}`);
    setSelected(res.data);
  };

  const handleVerify = async (evidenceId: string) => {
    try {
      const res = await api.post("/api/evidence/verify", { evidence_id: evidenceId });
      setVerifyResult(res.data);
      toast(
        res.data.matches ? "Hash Verified" : "Tamper Alert",
        res.data.matches
          ? "Recomputed SHA-256 matches canonical evidence digest."
          : "Integrity discrepancy detected!",
        res.data.matches ? "success" : "error"
      );
      load();
      inspectRecord(evidenceId);
    } catch (err: any) {
      toast("Verification Error", err?.response?.data?.detail || "Insufficient permissions.", "error");
    }
  };

  const handleAppendCorrection = async () => {
    if (!selected || !correctionReason.trim()) return;
    try {
      await api.post(`/api/evidence/${selected.id}/correction`, {
        reason: correctionReason.trim(),
      });
      toast("Correction Appended", "Recorded as a new immutable audit event.", "success");
      setCorrectionReason("");
      inspectRecord(selected.id);
    } catch (err: any) {
      toast("Action Denied", err?.response?.data?.detail || "Could not append correction.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#F8FAFC]">Digital Evidence Management &amp; SHA-256 Integrity</h1>
        <p className="text-xs text-[#94A3B8] mt-0.5">
          Immutable evidence snapshots with SHA-256 digest verification and append-only chain-of-custody events.
        </p>
      </div>

      <div className="rounded-lg border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-4 py-2.5 text-xs text-[#BFDBFE]">
        <strong>Integrity Architecture Note:</strong> SHA-256 hashing detects post-capture payload modifications. Hashing alone does not guarantee origin authenticity or prevent storage deletion — D-SCAN pairs canonical digests with RBAC access controls, append-only audit logs, and automated database backups.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Evidence Table */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <h2 className="text-sm font-semibold">Evidence Vault</h2>
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter Evidence or Sample ID..."
                className="pl-8 py-1.5 text-xs"
              />
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111C32] text-[#94A3B8] border-b border-[#233554]">
                <tr>
                  <th className="px-4 py-2.5">Evidence ID</th>
                  <th className="px-4 py-2.5">Sample ID</th>
                  <th className="px-4 py-2.5">SHA-256 Digest</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#233554]/60">
                {records.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => inspectRecord(e.id)}
                    className="hover:bg-[#1E2F4D]/50 cursor-pointer"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      <div className="flex items-center gap-1.5">
                        <span>{e.evidence_code}</span>
                        <DemoBadge isDemo={e.is_demo} />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#CBD5E1]">{e.sample_id}</td>
                    <td className="px-4 py-2.5 font-mono text-[#94A3B8]">{truncateHash(e.sha256_hash, 10)}</td>
                    <td className="px-4 py-2.5"><StatusPill status={e.verification_status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleVerify(e.id);
                        }}
                      >
                        <FileCheck2 className="w-3.5 h-3.5" /> Verify
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Evidence Detail & Audit Events */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Evidence Inspection</h2>
            <ShieldCheck className="w-4 h-4 text-[#10B981]" />
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {!selected ? (
              <p className="text-[#94A3B8]">Select an evidence record to inspect its SHA-256 digest and event trail.</p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm">{selected.evidence_code}</span>
                    <StatusPill status={selected.verification_status} />
                  </div>
                  <p className="text-[#94A3B8]">
                    Sample: <strong className="text-[#F8FAFC] font-mono">{selected.sample_id}</strong> · Case {selected.case_number}
                  </p>
                  <p className="text-[#94A3B8]">
                    Captured: {formatDateTime(selected.original_test_timestamp, user?.timezone)}
                  </p>
                </div>

                <div className="rounded-lg bg-[#0B1120] border border-[#233554] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">Stored SHA-256 Hash</div>
                  <div className="font-mono text-[11px] text-[#34D399] break-all mt-1">{selected.sha256_hash}</div>
                </div>

                {verifyResult && (
                  <div
                    className={`rounded-lg border p-2.5 flex items-start gap-2 ${
                      verifyResult.matches
                        ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#A7F3D0]"
                        : "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FECACA]"
                    }`}
                  >
                    {verifyResult.matches ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold">
                        {verifyResult.matches ? "Integrity Verified" : "Integrity Mismatch"}
                      </div>
                      <div className="font-mono text-[10px] break-all mt-1">
                        Recomputed: {verifyResult.recomputed_hash}
                      </div>
                    </div>
                  </div>
                )}

                <Button size="sm" className="w-full" onClick={() => handleVerify(selected.id)}>
                  Verify SHA-256 Integrity Now
                </Button>

                {/* Append-only event history */}
                <div className="pt-2 border-t border-[#233554]">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2">
                    Append-Only Evidence Events
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {(selected.events || []).map((ev) => (
                      <div key={ev.id} className="rounded-md bg-[#0B1120] border border-[#233554] p-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-[#60A5FA]">{ev.event_type}</span>
                          <span className="text-[10px] text-[#64748B]">
                            {formatDateTime(ev.created_at, user?.timezone)}
                          </span>
                        </div>
                        <p className="text-[#CBD5E1] mt-1">{ev.description}</p>
                        <p className="text-[10px] text-[#94A3B8] mt-0.5">Actor: {ev.actor_name}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Append Correction */}
                <div className="pt-2 border-t border-[#233554] space-y-2">
                  <div className="text-[11px] font-semibold text-[#94A3B8]">
                    Append Auditable Correction (Original Preserved)
                  </div>
                  <Textarea
                    rows={2}
                    placeholder="Reason for correction event..."
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                  />
                  <Button size="sm" variant="outline" className="w-full" onClick={handleAppendCorrection}>
                    Append Correction Event
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
