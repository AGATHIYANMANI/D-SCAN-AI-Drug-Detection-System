import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, FilePlus2, MapPin } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, Input, Select, Textarea } from "@/components/ui/Primitives";
import type { CaseItem, DeviceItem, SampleItem } from "@/types";

const sampleSchema = z.object({
  case_number: z.string().min(3, "Case ID / Number is required"),
  case_title: z.string().optional(),
  officer_id: z.string().optional(),
  sample_reference_number: z.string().min(3, "Sample Reference Number is required"),
  collection_datetime: z.string().min(5, "Collection date & time is required"),
  collection_location: z.string().min(2, "Collection location is required"),
  gps_latitude: z.string().optional(),
  gps_longitude: z.string().optional(),
  sample_description: z.string().min(3, "Sample description is required"),
  device_id: z.string().optional(),
  sensor_strip_id: z.string().optional(),
  notes: z.string().optional(),
});

type SampleFormValues = z.infer<typeof sampleSchema>;

export const RegisterSamplePage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [cases, setCases] = useState<CaseItem[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [officers, setOfficers] = useState<any[]>([]);
  const [registered, setRegistered] = useState<SampleItem | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SampleFormValues>({
    resolver: zodResolver(sampleSchema),
    defaultValues: {
      collection_datetime: new Date().toISOString().slice(0, 16),
      officer_id: user?.id || "",
    },
  });

  useEffect(() => {
    Promise.all([api.get("/api/cases"), api.get("/api/devices"), api.get("/api/users")])
      .then(([cRes, dRes, uRes]) => {
        setCases(cRes.data || []);
        setDevices(dRes.data || []);
        setOfficers(uRes.data || []);
      })
      .catch(() => {});
  }, []);

  const fillGpsLocation = () => {
    if (!navigator.geolocation) {
      toast("Geolocation unavailable", "Browser geolocation is not supported.", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue("gps_latitude", pos.coords.latitude.toFixed(6));
        setValue("gps_longitude", pos.coords.longitude.toFixed(6));
        toast("GPS Captured", "Coordinates populated from device location.", "success");
      },
      () => {
        toast("GPS Denied", "Enter coordinates manually if needed.", "info");
      }
    );
  };

  const onSubmit = async (values: SampleFormValues) => {
    try {
      const payload = {
        case_number: values.case_number,
        case_title: values.case_title || undefined,
        officer_id: values.officer_id || user?.id,
        sample_reference_number: values.sample_reference_number,
        collection_datetime: new Date(values.collection_datetime).toISOString(),
        collection_location: values.collection_location,
        gps_latitude: values.gps_latitude ? parseFloat(values.gps_latitude) : null,
        gps_longitude: values.gps_longitude ? parseFloat(values.gps_longitude) : null,
        sample_description: values.sample_description,
        device_id: values.device_id || null,
        sensor_strip_id: values.sensor_strip_id || null,
        notes: values.notes || null,
        is_demo: false,
      };
      const res = await api.post<SampleItem>("/api/samples", payload);
      setRegistered(res.data);
      toast("Sample Registered", `Generated Sample ID ${res.data.sample_id}.`, "success");
    } catch (err: any) {
      toast("Registration Failed", err?.response?.data?.detail || "Could not register sample.", "error");
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">Register Suspected Sample</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Register field samples before portable SPE electrochemical &amp; optical screening. Unique Sample IDs (e.g. DS-2026-0027) are assigned automatically.
        </p>
      </div>

      {registered && (
        <Card className="border-[#10B981]/40 bg-[#10B981]/10">
          <CardContent className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Sample Registered: <span className="font-mono text-[#059669]">{registered.sample_id}</span>
                </h3>
                <p className="text-xs text-[#334155] mt-1">
                  Reference #{registered.sample_reference_number} saved in database under Case {registered.case_number}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {registered.initial_test_id && (
                <Button size="sm" onClick={() => navigate(`/tests/${registered.initial_test_id}`)}>
                  Open Sample &amp; Test Details
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRegistered(null);
                  reset();
                }}
              >
                Register Another
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-[#3B82F6]" />
            <h2 className="text-sm font-semibold">Chain-of-Custody Sample Intake Form</h2>
          </div>
          <span className="text-xs font-mono text-[#2563EB]">Auto-ID: DS-2026-XXXX</span>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Case ID / Number *
                </label>
                <Input
                  list="existing-cases"
                  placeholder="e.g. CASE-CHD-2026-0107"
                  {...register("case_number")}
                />
                <datalist id="existing-cases">
                  {cases.map((c) => (
                    <option key={c.id} value={c.case_number}>
                      {c.title}
                    </option>
                  ))}
                </datalist>
                {errors.case_number && (
                  <p className="text-xs text-[#EF4444] mt-1">{errors.case_number.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  New Case Title (if new Case ID)
                </label>
                <Input placeholder="Optional title for new case" {...register("case_title")} />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Sample Reference Number * (Duplicate Protected)
                </label>
                <Input placeholder="e.g. REF-CHD-26-5001" {...register("sample_reference_number")} />
                {errors.sample_reference_number && (
                  <p className="text-xs text-[#EF4444] mt-1">{errors.sample_reference_number.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Registering Officer
                </label>
                <Select {...register("officer_id")}>
                  {officers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.full_name} ({o.badge_id})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Collection Date &amp; Time *
                </label>
                <Input type="datetime-local" {...register("collection_datetime")} />
                {errors.collection_datetime && (
                  <p className="text-xs text-[#EF4444] mt-1">{errors.collection_datetime.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Collection Location *
                </label>
                <Input placeholder="e.g. Sector 17 Checkpost, Chandigarh" {...register("collection_location")} />
                {errors.collection_location && (
                  <p className="text-xs text-[#EF4444] mt-1">{errors.collection_location.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">GPS Latitude</label>
                <Input type="number" step="any" placeholder="30.7333" {...register("gps_latitude")} />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#64748B]">GPS Longitude</label>
                  <button
                    type="button"
                    onClick={fillGpsLocation}
                    className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline"
                  >
                    <MapPin className="w-3 h-3" /> Use Current GPS
                  </button>
                </div>
                <Input type="number" step="any" placeholder="76.7794" {...register("gps_longitude")} />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Assigned Portable Device
                </label>
                <Select {...register("device_id")}>
                  <option value="">Select D-SCAN Device (Optional)</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.device_code} — {d.device_name} ({d.status})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  SPE Sensor Strip ID (if available)
                </label>
                <Input placeholder="e.g. SPE-APT-26-881" {...register("sensor_strip_id")} />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">
                Physical Sample Description * (Do not include PII)
              </label>
              <Textarea
                rows={3}
                placeholder="Describe physical appearance, packaging, color, form (e.g. white crystalline powder in sealed foil pouch)."
                {...register("sample_description")}
              />
              {errors.sample_description && (
                <p className="text-xs text-[#EF4444] mt-1">{errors.sample_description.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#64748B] mb-1">Field Notes</label>
              <Textarea rows={2} placeholder="Chain-of-custody remarks or environmental conditions" {...register("notes")} />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => reset()}>
                Clear Form
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Registering..." : "Register Sample & Generate ID"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};
