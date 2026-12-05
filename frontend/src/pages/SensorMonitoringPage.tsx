import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity, Bluetooth, Upload, Usb } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, EmptyState, Input, Select } from "@/components/ui/Primitives";
import { HardwareBridgePanel } from "@/components/HardwareBridgePanel";
import { DemoBadge, StatusPill } from "@/components/StatusBadges";
import type { DeviceItem, SampleItem, SensorReadingItem } from "@/types";
import { formatDateTime } from "@/utils/format";

export const SensorMonitoringPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [selectedSample, setSelectedSample] = useState(searchParams.get("sample") || "");
  const [readings, setReadings] = useState<SensorReadingItem[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [hwBridgeOpen, setHwBridgeOpen] = useState(false);

  const [uploadForm, setUploadForm] = useState({
    peak_current: "17.4",
    peak_position: "0.60",
    signal_area: "13.1",
    peak_shape: "Sharp Symmetric",
    signal_noise: "0.18",
    optical_reading: "0.76",
    data_quality_score: "0.91",
  });

  useEffect(() => {
    Promise.all([
      api.get("/api/samples", { params: { limit: 200 } }),
      api.get("/api/devices"),
    ]).then(([sRes, dRes]) => {
      const items: SampleItem[] = sRes.data.items || [];
      setSamples(items);
      setDevices(dRes.data || []);
      if (!selectedSample && items.length > 0) {
        setSelectedSample(items[0].sample_id);
      }
    });
  }, []);

  const fetchReadings = (sampleCode: string) => {
    if (!sampleCode) return;
    api
      .get<SensorReadingItem[]>(`/api/readings/${sampleCode}`)
      .then((res) => setReadings(res.data || []))
      .catch(() => setReadings([]));
  };

  useEffect(() => {
    if (selectedSample) {
      fetchReadings(selectedSample);
    }
  }, [selectedSample]);

  const activeReading = readings[0];

  const dpvChartData = activeReading
    ? activeReading.dpv_voltages.map((v, idx) => ({
        voltage: v,
        current: activeReading.dpv_raw_signal[idx] ?? 0,
      }))
    : [];

  const opticalChartData = activeReading
    ? activeReading.optical_wavelengths.map((wl, idx) => ({
        wavelength: `${wl}nm`,
        intensity: activeReading.optical_spectrum[idx] ?? 0,
      }))
    : [];

  const comparisonData = activeReading
    ? [
        { metric: "Peak Current (µA)", sample: activeReading.peak_current, reference_baseline: 2.5 },
        { metric: "Signal Area", sample: activeReading.signal_area, reference_baseline: 1.9 },
        { metric: "Optical (x10 AU)", sample: Number((activeReading.optical_reading * 10).toFixed(2)), reference_baseline: 1.8 },
      ]
    : [];

  const handleManualUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSample) return;
    try {
      const pc = parseFloat(uploadForm.peak_current);
      const pp = parseFloat(uploadForm.peak_position);
      const noise = parseFloat(uploadForm.signal_noise);
      const opt = parseFloat(uploadForm.optical_reading);
      const voltages = Array.from({ length: 33 }, (_, i) => Number((-0.2 + i * 0.0375).toFixed(3)));
      const currents = voltages.map((v) =>
        Number((0.65 + pc * Math.exp(-Math.pow(v - pp, 2) / (2 * 0.075 * 0.075))).toFixed(3))
      );
      const wavelengths = Array.from({ length: 16 }, (_, i) => 400 + i * 20);
      const spectrum = wavelengths.map((w) =>
        Number((0.06 + opt * Math.exp(-Math.pow(w - 525, 2) / (2 * 45 * 45))).toFixed(3))
      );

      await api.post("/api/readings", {
        sample_id: selectedSample,
        dpv_raw_signal: currents,
        dpv_voltages: voltages,
        peak_current: pc,
        peak_position: pp,
        signal_area: parseFloat(uploadForm.signal_area),
        peak_shape: uploadForm.peak_shape,
        signal_noise: noise,
        optical_reading: opt,
        optical_spectrum: spectrum,
        optical_wavelengths: wavelengths,
        data_quality_score: parseFloat(uploadForm.data_quality_score),
        measurement_timestamp: new Date().toISOString(),
        idempotency_key: `manual-${selectedSample}-${Date.now()}`,
        run_ai_pipeline: true,
        is_demo: false,
      });
      toast("Reading Uploaded", "Sensor reading stored and analyzed.", "success");
      setUploadOpen(false);
      fetchReadings(selectedSample);
    } catch (err: any) {
      toast("Upload Failed", err?.response?.data?.detail || "Could not upload sensor reading.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC]">Sensor Monitoring (DPV &amp; Optical)</h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Inspect raw electrochemical voltammograms and optical absorbance profiles for the selected sample.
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
                {s.sample_id} {s.is_demo ? "(DEMO)" : "(LIVE)"} — {s.collection_location}
              </option>
            ))}
          </Select>

          <Button size="sm" variant="outline" onClick={() => setHwBridgeOpen((o) => !o)}>
            <Usb className="w-3.5 h-3.5" />
            <Bluetooth className="w-3.5 h-3.5" />
            USB / Bluetooth Connect
          </Button>

          <Button size="sm" variant="outline" onClick={() => setUploadOpen((o) => !o)}>
            <Upload className="w-3.5 h-3.5" /> Upload Sensor Reading
          </Button>
        </div>
      </div>

      {hwBridgeOpen && (
        <HardwareBridgePanel
          devices={devices}
          defaultSampleId={selectedSample}
          onReadingUploaded={(sampleCode) => fetchReadings(sampleCode)}
        />
      )}

      {uploadOpen && (
        <Card className="border-[#3B82F6]/40">
          <CardHeader>
            <h2 className="text-sm font-semibold">Authenticated Sensor Payload Upload for {selectedSample}</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleManualUpload} className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-[#94A3B8] block mb-1">Peak Current (µA)</label>
                <Input type="number" step="any" value={uploadForm.peak_current} onChange={(e) => setUploadForm({ ...uploadForm, peak_current: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Peak Position (V)</label>
                <Input type="number" step="any" value={uploadForm.peak_position} onChange={(e) => setUploadForm({ ...uploadForm, peak_position: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Signal Area</label>
                <Input type="number" step="any" value={uploadForm.signal_area} onChange={(e) => setUploadForm({ ...uploadForm, signal_area: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Signal Noise</label>
                <Input type="number" step="any" value={uploadForm.signal_noise} onChange={(e) => setUploadForm({ ...uploadForm, signal_noise: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Optical Reading (AU)</label>
                <Input type="number" step="any" value={uploadForm.optical_reading} onChange={(e) => setUploadForm({ ...uploadForm, optical_reading: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Quality Score (0-1)</label>
                <Input type="number" step="0.01" min="0" max="1" value={uploadForm.data_quality_score} onChange={(e) => setUploadForm({ ...uploadForm, data_quality_score: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Peak Shape</label>
                <Input value={uploadForm.peak_shape} onChange={(e) => setUploadForm({ ...uploadForm, peak_shape: e.target.value })} />
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" size="sm" className="w-full">
                  Submit &amp; Run AI
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {!activeReading ? (
        <Card>
          <EmptyState
            icon={<Activity className="w-8 h-8" />}
            title="No sensor readings recorded for this sample"
            subtitle="Connect a portable SPE device or use the Upload Sensor Reading button above."
          />
        </Card>
      ) : (
        <>
          {/* Source & Quality Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#233554] bg-[#111C32] px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-mono font-semibold text-[#F8FAFC]">{activeReading.sample_id}</span>
              <DemoBadge isDemo={activeReading.is_demo} />
              {!activeReading.is_demo && (
                <span className="rounded border border-[#10B981]/40 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
                  LIVE DEVICE READING
                </span>
              )}
              <span className="text-[#94A3B8]">
                Device: <strong className="text-[#F8FAFC] font-mono">{activeReading.device_code || "Manual"}</strong>
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[#94A3B8]">
                Measured: {formatDateTime(activeReading.measurement_timestamp, user?.timezone)}
              </span>
              <StatusPill status={`Quality: ${activeReading.data_quality_status} (${Math.round(activeReading.data_quality_score * 100)}%)`} />
            </div>
          </div>

          {/* Electrochemical & Optical KPI Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Peak Current", val: `${activeReading.peak_current} µA` },
              { label: "Peak Position", val: `${activeReading.peak_position} V` },
              { label: "Signal Area", val: `${activeReading.signal_area}` },
              { label: "Peak Shape", val: activeReading.peak_shape },
              { label: "Signal Noise", val: `${activeReading.signal_noise}` },
              { label: "Optical Reading", val: `${activeReading.optical_reading} AU` },
            ].map((m) => (
              <Card key={m.label}>
                <CardContent className="p-3.5">
                  <p className="text-[11px] text-[#94A3B8]">{m.label}</p>
                  <p className="text-sm font-mono font-bold text-[#F8FAFC] mt-1">{m.val}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* 4 Visualizations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold">DPV Voltammogram (Current vs Potential)</h2>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dpvChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#233554" />
                    <XAxis dataKey="voltage" stroke="#94A3B8" fontSize={11} unit="V" />
                    <YAxis stroke="#94A3B8" fontSize={11} unit="µA" />
                    <Tooltip contentStyle={{ backgroundColor: "#111C32", borderColor: "#233554", color: "#F8FAFC" }} />
                    <Area type="monotone" dataKey="current" name="DPV Current (µA)" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.22} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold">Optical Sensor Spectrum (Absorbance)</h2>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={opticalChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#233554" />
                    <XAxis dataKey="wavelength" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: "#111C32", borderColor: "#233554", color: "#F8FAFC" }} />
                    <Line type="monotone" dataKey="intensity" name="Optical Signal (AU)" stroke="#10B981" strokeWidth={2} dot={{ r: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold">Signal Comparison vs Blank Baseline</h2>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#233554" />
                    <XAxis dataKey="metric" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: "#111C32", borderColor: "#233554", color: "#F8FAFC" }} />
                    <Bar dataKey="sample" name="Sample Signal" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="reference_baseline" name="Blank Baseline" fill="#64748B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold">Peak Current &amp; Noise Profile</h2>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: "Peak Current (µA)", value: activeReading.peak_current },
                      { name: "Signal Area", value: activeReading.signal_area },
                      { name: "Noise x10", value: Number((activeReading.signal_noise * 10).toFixed(2)) },
                    ]}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#233554" />
                    <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: "#111C32", borderColor: "#233554", color: "#F8FAFC" }} />
                    <Bar dataKey="value" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
