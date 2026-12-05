import React, { useEffect, useState } from "react";
import { Download, FlaskConical, Upload } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, Input, Select, Textarea } from "@/components/ui/Primitives";
import { DemoBadge, StatusPill } from "@/components/StatusBadges";
import type { LabConfirmationItem } from "@/types";
import { formatDateTime } from "@/utils/format";

const LAB_STATUSES = [
  "Awaiting Dispatch",
  "Sent to Laboratory",
  "Received by Laboratory",
  "Testing in Progress",
  "Report Received",
  "Confirmed",
  "Inconclusive",
];

export const LabConfirmationPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [records, setRecords] = useState<LabConfirmationItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("All");
  const [selected, setSelected] = useState<LabConfirmationItem | null>(null);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);

  const [form, setForm] = useState({
    laboratory_reference_id: "",
    laboratory_name: "",
    confirmation_method: "",
    laboratory_result: "",
    confirmation_status: "Awaiting Dispatch",
    notes: "",
  });

  const load = () => {
    api
      .get<LabConfirmationItem[]>("/api/lab-results", {
        params: statusFilter !== "All" ? { status_filter: statusFilter } : {},
      })
      .then((res) => setRecords(res.data || []));
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const selectRecord = (item: LabConfirmationItem) => {
    setSelected(item);
    setForm({
      laboratory_reference_id: item.laboratory_reference_id || "",
      laboratory_name: item.laboratory_name || "Central Forensic Science Laboratory (CFSL)",
      confirmation_method: item.confirmation_method || "GC-MS",
      laboratory_result: item.laboratory_result || "",
      confirmation_status: item.confirmation_status,
      notes: item.notes || "",
    });
  };

  const submitUpdate = async (finalize: boolean) => {
    if (!selected) return;
    try {
      await api.post("/api/lab-results", {
        sample_id: selected.sample_id,
        test_record_id: selected.test_record_id,
        ...form,
        finalize,
      });
      toast(
        finalize ? "Laboratory Record Finalized" : "Laboratory Record Updated",
        `Status set to ${form.confirmation_status}.`,
        "success"
      );
      setConfirmFinalizeOpen(false);
      load();
    } catch (err: any) {
      toast("Update Denied", err?.response?.data?.detail || "Insufficient permissions.", "error");
    }
  };

  const handleUploadReport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      await api.post(`/api/lab-results/${selected.id}/upload-report`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast("Report Uploaded", `${file.name} attached to ${selected.sample_id}.`, "success");
      load();
    } catch (err: any) {
      toast("Upload Failed", err?.response?.data?.detail || "Could not upload report.", "error");
    }
  };

  const handleDownloadReport = async (item: LabConfirmationItem) => {
    try {
      const res = await api.get(`/api/lab-results/${item.id}/download-report`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = item.report_filename || `lab_report_${item.sample_id}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast("Download Failed", "Report file unavailable.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC]">Laboratory Confirmation Management</h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Track confirmatory testing independently of preliminary AI screening. Only authorized Laboratory Officers or Admins may finalize results.
          </p>
        </div>

        <Select className="w-56" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="All">All Lab Statuses</option>
          {LAB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#111C32] text-[#94A3B8] border-b border-[#233554]">
                <tr>
                  <th className="px-4 py-2.5">Sample ID</th>
                  <th className="px-4 py-2.5">Lab Ref</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Report</th>
                  <th className="px-4 py-2.5">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#233554]/60">
                {records.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => selectRecord(l)}
                    className={`hover:bg-[#1E2F4D]/50 cursor-pointer ${
                      selected?.id === l.id ? "bg-[#3B82F6]/10" : ""
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      <div className="flex items-center gap-1.5">
                        <span>{l.sample_id}</span>
                        <DemoBadge isDemo={l.is_demo} />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#CBD5E1]">{l.laboratory_reference_id || "—"}</td>
                    <td className="px-4 py-2.5 text-[#94A3B8]">{l.confirmation_method || "Pending"}</td>
                    <td className="px-4 py-2.5"><StatusPill status={l.confirmation_status} /></td>
                    <td className="px-4 py-2.5">
                      {l.report_filename ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadReport(l);
                          }}
                          className="inline-flex items-center gap-1 text-[#60A5FA] hover:underline"
                        >
                          <Download className="w-3 h-3" /> {l.report_filename}
                        </button>
                      ) : (
                        <span className="text-[#64748B]">None</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#94A3B8]">{formatDateTime(l.updated_at, user?.timezone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Laboratory Workflow Panel</h2>
            <FlaskConical className="w-4 h-4 text-[#60A5FA]" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {!selected ? (
              <p className="text-[#94A3B8]">Select a sample row to update dispatch status, confirmation method, or upload a lab report.</p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-sm">{selected.sample_id}</span>
                  <StatusPill status={selected.confirmation_status} />
                </div>

                <div>
                  <label className="text-[#94A3B8] block mb-1">Laboratory Reference ID</label>
                  <Input
                    value={form.laboratory_reference_id}
                    onChange={(e) => setForm({ ...form, laboratory_reference_id: e.target.value })}
                    placeholder="e.g. CFSL-2026-4102"
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] block mb-1">Laboratory Name</label>
                  <Input
                    value={form.laboratory_name}
                    onChange={(e) => setForm({ ...form, laboratory_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] block mb-1">Confirmation Method</label>
                  <Select
                    value={form.confirmation_method}
                    onChange={(e) => setForm({ ...form, confirmation_method: e.target.value })}
                  >
                    <option value="GC-MS">GC-MS</option>
                    <option value="LC-MS/MS">LC-MS/MS</option>
                    <option value="FTIR Spectroscopy">FTIR Spectroscopy</option>
                    <option value="HPLC-DAD">HPLC-DAD</option>
                  </Select>
                </div>
                <div>
                  <label className="text-[#94A3B8] block mb-1">Confirmation Status</label>
                  <Select
                    value={form.confirmation_status}
                    onChange={(e) => setForm({ ...form, confirmation_status: e.target.value })}
                  >
                    {LAB_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-[#94A3B8] block mb-1">Laboratory Confirmatory Result</label>
                  <Textarea
                    rows={3}
                    value={form.laboratory_result}
                    onChange={(e) => setForm({ ...form, laboratory_result: e.target.value })}
                    placeholder="Enter accredited laboratory finding..."
                  />
                </div>

                <div className="pt-1">
                  <label className="text-[#94A3B8] block mb-1">Attach Report (PDF / PNG / JPG)</label>
                  <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-dashed border-[#3B82F6]/50 bg-[#0B1120] px-3 py-2 text-[#60A5FA] hover:bg-[#111C32] w-full justify-center">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Lab Report Attachment</span>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={handleUploadReport} />
                  </label>
                </div>

                <div className="flex gap-2 pt-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => submitUpdate(false)}>
                    Save Progress
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => setConfirmFinalizeOpen(true)}
                  >
                    Finalize Record
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmFinalizeOpen}
        title="Finalize Laboratory Confirmation?"
        description="Finalizing locks this confirmatory laboratory record and records your identity and timestamp in the audit log."
        confirmLabel="Finalize Laboratory Result"
        onConfirm={() => submitUpdate(true)}
        onCancel={() => setConfirmFinalizeOpen(false)}
      />
    </div>
  );
};
