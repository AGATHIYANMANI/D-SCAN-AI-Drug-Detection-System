import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BrainCircuit, Play, ShieldAlert } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, EmptyState, Select, Textarea } from "@/components/ui/Primitives";
import { DemoBadge, PreliminaryNoticeBanner, ScreeningBadge, StatusPill } from "@/components/StatusBadges";
import type { AIPredictionItem, SampleItem } from "@/types";
import { formatDateTime } from "@/utils/format";

export const AIAnalysisPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [selectedSample, setSelectedSample] = useState(searchParams.get("sample") || "");
  const [predictions, setPredictions] = useState<AIPredictionItem[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [reviewStatus, setReviewStatus] = useState("Reviewed");
  const [reviewNotes, setReviewNotes] = useState("");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    Promise.all([api.get("/api/samples", { params: { limit: 200 } }), api.get("/api/ai/models")]).then(
      ([sRes, mRes]) => {
        const items: SampleItem[] = sRes.data.items || [];
        setSamples(items);
        setModels(mRes.data || []);
        if (!selectedSample && items.length > 0) {
          setSelectedSample(items[0].sample_id);
        }
      }
    );
  }, []);

  const loadPredictions = (sampleId: string) => {
    if (!sampleId) return;
    api
      .get<AIPredictionItem[]>(`/api/ai/predictions/${sampleId}`)
      .then((res) => setPredictions(res.data || []))
      .catch(() => setPredictions([]));
  };

  useEffect(() => {
    if (selectedSample) {
      loadPredictions(selectedSample);
    }
  }, [selectedSample]);

  const activePred = predictions[0];

  const handleRunPrediction = async () => {
    if (!selectedSample) return;
    setRunning(true);
    try {
      await api.post("/api/ai/predict", { sample_id: selectedSample });
      toast("AI Inference Complete", "Preliminary demonstration classification recorded.", "success");
      loadPredictions(selectedSample);
    } catch (err: any) {
      toast("Inference Blocked", err?.response?.data?.detail || "Cannot run inference.", "error");
    } finally {
      setRunning(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!activePred) return;
    try {
      await api.post(`/api/ai/predictions/${activePred.id}/review`, {
        human_review_status: reviewStatus,
        human_review_notes: reviewNotes || undefined,
      });
      toast("Review Saved", "Human forensic review decision recorded.", "success");
      loadPredictions(selectedSample);
    } catch (err: any) {
      toast("Review Failed", err?.response?.data?.detail || "Only Forensic Officers or Admins can review.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC]">AI Screening Analysis</h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Demonstration dual-modal ML inference service. Separates AI screening output from human review and laboratory confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-64"
            value={selectedSample}
            onChange={(e) => {
              setSelectedSample(e.target.value);
              setSearchParams({ sample: e.target.value });
            }}
          >
            {samples.map((s) => (
              <option key={s.id} value={s.sample_id}>
                {s.sample_id} {s.is_demo ? "(DEMO)" : "(LIVE)"}
              </option>
            ))}
          </Select>

          <Button size="sm" onClick={handleRunPrediction} disabled={running}>
            <Play className="w-3.5 h-3.5" /> {running ? "Running..." : "Re-run AI Inference"}
          </Button>
        </div>
      </div>

      <PreliminaryNoticeBanner />

      {!activePred ? (
        <Card>
          <EmptyState
            icon={<BrainCircuit className="w-8 h-8" />}
            title="No AI predictions available for this sample"
            subtitle="Ensure validated sensor readings are uploaded before running inference."
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Model Prediction Output */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-4 h-4 text-[#3B82F6]" />
                  <h2 className="text-sm font-semibold">1. Model Prediction Output</h2>
                  <DemoBadge isDemo={activePred.is_demo} />
                </div>
                <ScreeningBadge result={activePred.screening_classification} />
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <span className="text-[#94A3B8]">Sample ID</span>
                    <p className="font-mono font-semibold text-sm mt-0.5">{activePred.sample_id}</p>
                  </div>
                  <div>
                    <span className="text-[#94A3B8]">Model Score (Uncalibrated)</span>
                    <p className="font-mono font-semibold text-sm mt-0.5">
                      {activePred.confidence_score != null ? `${activePred.confidence_score}%` : "N/A (Unknown)"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#94A3B8]">Input Data Quality</span>
                    <p className="mt-0.5">
                      <StatusPill status={activePred.input_data_quality} />
                    </p>
                  </div>
                  <div>
                    <span className="text-[#94A3B8]">AI Model Name</span>
                    <p className="font-medium mt-0.5">{activePred.model_name}</p>
                  </div>
                  <div>
                    <span className="text-[#94A3B8]">Model Version</span>
                    <p className="font-mono mt-0.5">{activePred.model_version}</p>
                  </div>
                  <div>
                    <span className="text-[#94A3B8]">Prediction Timestamp</span>
                    <p className="mt-0.5">{formatDateTime(activePred.prediction_timestamp, user?.timezone)}</p>
                  </div>
                </div>

                <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3 flex items-start gap-2.5 text-[#FDE68A]">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Score Interpretation Notice:</strong> {activePred.disclaimer}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="rounded-lg border border-[#233554] bg-[#0B1120] p-3">
                    <div className="font-semibold text-[#60A5FA] mb-2">Electrochemical Features</div>
                    <pre className="text-[11px] font-mono text-[#CBD5E1] overflow-x-auto">
                      {JSON.stringify(activePred.electrochemical_features, null, 2)}
                    </pre>
                  </div>
                  <div className="rounded-lg border border-[#233554] bg-[#0B1120] p-3">
                    <div className="font-semibold text-[#10B981] mb-2">Optical Features</div>
                    <pre className="text-[11px] font-mono text-[#CBD5E1] overflow-x-auto">
                      {JSON.stringify(activePred.optical_features, null, 2)}
                    </pre>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Human Review Column */}
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold">2. Human Forensic Review</h2>
                <StatusPill status={activePred.human_review_status} />
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-[#94A3B8]">
                  Forensic Officers validate sensor quality and triage preliminary AI output. Final identification requires <strong>3. Laboratory Confirmation</strong>.
                </p>
                {activePred.human_reviewed_by && (
                  <div className="rounded-lg bg-[#0B1120] border border-[#233554] p-2.5">
                    <div className="text-[#94A3B8]">Reviewed by {activePred.human_reviewed_by}</div>
                    <div className="text-[#CBD5E1] mt-1">{activePred.human_review_notes}</div>
                  </div>
                )}

                <Select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
                  <option value="Reviewed">Reviewed (Accept Screening)</option>
                  <option value="Escalated to Lab">Escalated to Lab</option>
                  <option value="Flagged for Retest">Flagged for Retest</option>
                </Select>

                <Textarea
                  rows={3}
                  placeholder="Enter forensic analyst review remarks..."
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                />

                <Button size="sm" className="w-full" onClick={handleSubmitReview}>
                  Record Human Review
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Model Registry */}
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Registered Model Versions &amp; Validation Status</h2>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#111C32] text-[#94A3B8] border-b border-[#233554]">
                  <tr>
                    <th className="px-4 py-2.5">Model Name</th>
                    <th className="px-4 py-2.5">Version</th>
                    <th className="px-4 py-2.5">Algorithm</th>
                    <th className="px-4 py-2.5">Validation Status</th>
                    <th className="px-4 py-2.5">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id} className="border-b border-[#233554]/60">
                      <td className="px-4 py-2.5 font-medium">{m.model_name}</td>
                      <td className="px-4 py-2.5 font-mono">{m.version}</td>
                      <td className="px-4 py-2.5 text-[#94A3B8]">{m.algorithm}</td>
                      <td className="px-4 py-2.5"><StatusPill status={m.validation_status} /></td>
                      <td className="px-4 py-2.5">{m.is_active ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};
