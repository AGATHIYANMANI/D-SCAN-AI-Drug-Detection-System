import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Activity, ArrowLeft, BrainCircuit, FlaskConical, RefreshCw, ShieldCheck } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, Select, Skeleton, Textarea } from "@/components/ui/Primitives";
import { DemoBadge, PreliminaryNoticeBanner, ScreeningBadge, StatusPill } from "@/components/StatusBadges";
import { formatDateTime } from "@/utils/format";

export const TestDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [wfStatus, setWfStatus] = useState("Under Review");
  const [failureReason, setFailureReason] = useState("");

  const load = () => {
    if (!id) return;
    setLoading(true);
    api
      .get(`/api/tests/${id}`)
      .then((res) => {
        setDetail(res.data);
        setWfStatus(res.data.workflow_status);
        setFailureReason(res.data.failure_reason || "");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [id]);

  const updateWorkflow = async () => {
    try {
      await api.patch(`/api/tests/${id}/status`, {
        workflow_status: wfStatus,
        failure_reason: failureReason || null,
      });
      toast("Workflow Updated", `Administrative workflow set to ${wfStatus}.`, "success");
      load();
    } catch (err: any) {
      toast("Update Failed", err?.response?.data?.detail || "Insufficient permissions.", "error");
    }
  };

  const simulateSampleScan = async () => {
    if (!detail?.sample_id) return;
    try {
      const voltages = Array.from({ length: 41 }, (_, i) => Number((-0.2 + i * 0.03).toFixed(3)));
      const currents = voltages.map((v) =>
        Number((0.7 + 17.5 * Math.exp(-Math.pow(v - 0.61, 2) / (2 * 0.075 * 0.075))).toFixed(3))
      );
      const wavelengths = Array.from({ length: 20 }, (_, i) => 400 + i * 15);
      const spectrum = wavelengths.map((w) =>
        Number((0.08 + 0.78 * Math.exp(-Math.pow(w - 525, 2) / (2 * 45 * 45))).toFixed(3))
      );
      await api.post("/api/readings", {
        sample_id: detail.sample_id,
        device_id: detail.device_uuid || undefined,
        dpv_raw_signal: currents,
        dpv_voltages: voltages,
        peak_current: 18.2,
        peak_position: 0.61,
        signal_area: 13.9,
        peak_shape: "Sharp Symmetric",
        signal_noise: 0.17,
        optical_reading: 0.79,
        optical_spectrum: spectrum,
        optical_wavelengths: wavelengths,
        data_quality_score: 0.92,
        measurement_timestamp: new Date().toISOString(),
        idempotency_key: `sim-${detail.sample_id}-${Date.now()}`,
        run_ai_pipeline: true,
        is_demo: true,
      });
      toast("Simulated Scan Uploaded", "Sensor data processed through AI inference & evidence hashing.", "success");
      load();
    } catch (err: any) {
      toast("Upload Failed", err?.response?.data?.detail || "Could not upload reading.", "error");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!detail) {
    return <div className="text-sm text-[#64748B]">Test record not found.</div>;
  }

  const sample = detail.sample_details;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/tests" className="p-2 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B] hover:text-[#0F172A]">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold font-mono text-[#0F172A]">{detail.sample_id}</h1>
              <ScreeningBadge result={detail.screening_result} />
              <DemoBadge isDemo={detail.is_demo} />
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Case {detail.case_number} · Test Date: {formatDateTime(detail.test_date, user?.timezone)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!detail.sensor_reading && (
            <Button size="sm" onClick={simulateSampleScan}>
              <RefreshCw className="w-3.5 h-3.5" /> Run Simulated SPE Scan (DEMO)
            </Button>
          )}
          <Link to={`/sensor-monitoring?sample=${detail.sample_id}`}>
            <Button size="sm" variant="outline">
              <Activity className="w-3.5 h-3.5" /> Sensor Data
            </Button>
          </Link>
          <Link to={`/ai-analysis?sample=${detail.sample_id}`}>
            <Button size="sm" variant="outline">
              <BrainCircuit className="w-3.5 h-3.5" /> AI Analysis
            </Button>
          </Link>
        </div>
      </div>

      <PreliminaryNoticeBanner />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sample Metadata */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <h2 className="text-sm font-semibold">Sample &amp; Chain-of-Custody Metadata</h2>
            <StatusPill status={detail.workflow_status} />
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-[#64748B]">Reference Number</span>
              <p className="font-mono font-semibold mt-0.5">{sample?.sample_reference_number}</p>
            </div>
            <div>
              <span className="text-[#64748B]">Registering Officer</span>
              <p className="font-medium mt-0.5">{sample?.officer_name} ({sample?.officer_badge})</p>
            </div>
            <div>
              <span className="text-[#64748B]">Collection Location</span>
              <p className="font-medium mt-0.5">{sample?.collection_location}</p>
            </div>
            <div>
              <span className="text-[#64748B]">GPS Coordinates</span>
              <p className="font-mono mt-0.5">
                {sample?.gps_latitude != null ? `${sample.gps_latitude}, ${sample.gps_longitude}` : "Not recorded"}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Assigned Device / SPE Strip</span>
              <p className="font-mono mt-0.5">
                {detail.device_id} · {sample?.sensor_strip_id || "No Strip ID"}
              </p>
            </div>
            <div>
              <span className="text-[#64748B]">Lab Confirmation Status</span>
              <p className="mt-1">
                <StatusPill status={detail.lab_confirmation_status} />
              </p>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[#64748B]">Description</span>
              <p className="mt-0.5 text-[#334155]">{sample?.sample_description}</p>
            </div>
          </CardContent>
        </Card>

        {/* Administrative Workflow Control */}
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Administrative Workflow Status</h2>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[#64748B]">
              Administrative status is kept separate from AI screening classification and supports Failed / Retest Required handling.
            </p>
            <Select value={wfStatus} onChange={(e) => setWfStatus(e.target.value)}>
              <option value="Registered">Registered</option>
              <option value="Testing">Testing</option>
              <option value="Screened">Screened</option>
              <option value="Under Review">Under Review</option>
              <option value="Lab Pending">Lab Pending</option>
              <option value="Lab Confirmed">Lab Confirmed</option>
              <option value="Closed">Closed</option>
              <option value="Failed">Failed</option>
              <option value="Retest Required">Retest Required</option>
            </Select>
            <Textarea
              rows={2}
              placeholder="Failure or retest reason (if applicable)"
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
            />
            <Button size="sm" className="w-full" onClick={updateWorkflow}>
              Update Workflow Status
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Sensor & AI Separation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Electrochemical &amp; Optical Summary</h2>
            <Activity className="w-4 h-4 text-[#3B82F6]" />
          </CardHeader>
          <CardContent className="text-xs">
            {detail.sensor_reading ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[#64748B]">Peak Current</span>
                  <p className="font-mono font-semibold text-sm mt-0.5">{detail.sensor_reading.peak_current} µA</p>
                </div>
                <div>
                  <span className="text-[#64748B]">Peak Position</span>
                  <p className="font-mono font-semibold text-sm mt-0.5">{detail.sensor_reading.peak_position} V</p>
                </div>
                <div>
                  <span className="text-[#64748B]">Optical Reading</span>
                  <p className="font-mono font-semibold text-sm mt-0.5">{detail.sensor_reading.optical_reading} AU</p>
                </div>
                <div>
                  <span className="text-[#64748B]">Signal Quality</span>
                  <p className="mt-0.5"><StatusPill status={detail.sensor_reading.data_quality_status} /></p>
                </div>
              </div>
            ) : (
              <p className="text-[#64748B]">No sensor reading uploaded yet for this test.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">AI Prediction vs Human Review</h2>
            <BrainCircuit className="w-4 h-4 text-[#F59E0B]" />
          </CardHeader>
          <CardContent className="text-xs space-y-2">
            {detail.ai_prediction ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B]">Model Prediction</span>
                  <ScreeningBadge result={detail.ai_prediction.screening_classification} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B]">Score (Uncalibrated)</span>
                  <span className="font-mono">
                    {detail.ai_prediction.confidence_score != null ? `${detail.ai_prediction.confidence_score}%` : "N/A"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B]">Human Review</span>
                  <StatusPill status={detail.ai_prediction.human_review_status} />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0]">
                  <Link to="/evidence" className="text-[#2563EB] hover:underline inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Inspect Evidence Hash
                  </Link>
                  <Link to="/lab-confirmation" className="text-[#2563EB] hover:underline inline-flex items-center gap-1">
                    <FlaskConical className="w-3.5 h-3.5" /> Lab Confirmation
                  </Link>
                </div>
              </>
            ) : (
              <p className="text-[#64748B]">No AI inference executed yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
