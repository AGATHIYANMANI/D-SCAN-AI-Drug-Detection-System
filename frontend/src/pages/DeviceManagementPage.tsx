import React, { useEffect, useState } from "react";
import { Battery, Bluetooth, Cpu, Plus, PowerOff, Radio, Usb } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { HardwareBridgePanel } from "@/components/HardwareBridgePanel";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, Input, Select } from "@/components/ui/Primitives";
import { DemoBadge, StatusPill } from "@/components/StatusBadges";
import type { DeviceItem } from "@/types";
import { formatDateTime } from "@/utils/format";

export const DeviceManagementPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<DeviceItem | null>(null);

  const [form, setForm] = useState({
    device_code: "",
    device_name: "",
    hardware_version: "SPE-HW-1.2",
    firmware_version: "FW-1.4.2",
    assigned_location: "",
    device_secret: "",
    status: "Online",
    connection_type: "USB Serial",
  });

  const load = () => {
    api.get<DeviceItem[]>("/api/devices").then((res) => setDevices(res.data || []));
  };

  useEffect(() => {
    load();
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/devices`);
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    return () => ws.close();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/devices", form);
      toast("Device Registered", `${form.device_code} provisioned with authenticated credentials.`, "success");
      setShowCreate(false);
      setForm({
        device_code: "",
        device_name: "",
        hardware_version: "SPE-HW-1.2",
        firmware_version: "FW-1.4.2",
        assigned_location: "",
        device_secret: "",
        status: "Online",
        connection_type: "USB Serial",
      });
      load();
    } catch (err: any) {
      toast("Registration Failed", err?.response?.data?.detail || "Administrator role required.", "error");
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      await api.patch(`/api/devices/${deactivateTarget.id}`, {
        is_active: !deactivateTarget.is_active,
        status: deactivateTarget.is_active ? "Offline" : "Online",
      });
      toast("Device Updated", `${deactivateTarget.device_code} status changed.`, "success");
      setDeactivateTarget(null);
      load();
    } catch (err: any) {
      toast("Action Failed", err?.response?.data?.detail || "Administrator role required.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F8FAFC]">Portable Device Management &amp; Telemetry</h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Monitor SPE hardware units, firmware versions, synchronization status, and authenticated device credentials.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#233554] bg-[#17243A] px-3 py-1 text-xs">
            <Radio className={`w-3.5 h-3.5 ${wsConnected ? "text-[#10B981]" : "text-[#94A3B8]"}`} />
            {wsConnected ? "Live WS Connected" : "REST Sync Mode"}
          </span>
          {user?.role_name === "Administrator" && (
            <Button size="sm" onClick={() => setShowCreate((s) => !s)}>
              <Plus className="w-3.5 h-3.5" /> Register Device
            </Button>
          )}
        </div>
      </div>

      {showCreate && (
        <Card className="border-[#3B82F6]/40">
          <CardHeader>
            <h2 className="text-sm font-semibold">Provision New Portable D-SCAN Unit</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="text-[#94A3B8] block mb-1">Device ID *</label>
                <Input required placeholder="DSCAN-UNIT-06" value={form.device_code} onChange={(e) => setForm({ ...form, device_code: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Device Name *</label>
                <Input required placeholder="D-SCAN Portable Unit Foxtrot" value={form.device_name} onChange={(e) => setForm({ ...form, device_name: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Assigned Location *</label>
                <Input required placeholder="Sector 22 Checkpost" value={form.assigned_location} onChange={(e) => setForm({ ...form, assigned_location: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Hardware Version</label>
                <Input value={form.hardware_version} onChange={(e) => setForm({ ...form, hardware_version: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Firmware Version</label>
                <Input value={form.firmware_version} onChange={(e) => setForm({ ...form, firmware_version: e.target.value })} />
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Primary Transport</label>
                <Select value={form.connection_type} onChange={(e) => setForm({ ...form, connection_type: e.target.value })}>
                  <option value="USB Serial">USB Serial</option>
                  <option value="Bluetooth LE">Bluetooth LE</option>
                  <option value="Wi-Fi / REST">Wi-Fi / REST</option>
                </Select>
              </div>
              <div>
                <label className="text-[#94A3B8] block mb-1">Device API Secret * (min 8 chars)</label>
                <Input required type="password" value={form.device_secret} onChange={(e) => setForm({ ...form, device_secret: e.target.value })} />
              </div>
              <div className="sm:col-span-2 flex items-end justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Provision Device
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Direct USB Serial & Bluetooth LE Hardware Bridge */}
      <HardwareBridgePanel devices={devices} onDeviceUpdated={load} />

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111C32] text-[#94A3B8] border-b border-[#233554]">
              <tr>
                <th className="px-4 py-3">Device ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Transport</th>
                <th className="px-4 py-3">HW / FW</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Location &amp; Officer</th>
                <th className="px-4 py-3">Sync &amp; Battery</th>
                <th className="px-4 py-3">Tests</th>
                <th className="px-4 py-3">Last Comm</th>
                {user?.role_name === "Administrator" && <th className="px-4 py-3 text-right">Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233554]/60">
              {devices.map((d) => (
                <tr key={d.id} className="hover:bg-[#1E2F4D]/40">
                  <td className="px-4 py-3 font-mono font-semibold">
                    <div className="flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>{d.device_code}</span>
                      <DemoBadge isDemo={d.is_demo} />
                    </div>
                  </td>
                  <td className="px-4 py-3">{d.device_name}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 text-[#CBD5E1]">
                      {d.connection_type === "USB Serial" && <Usb className="w-3.5 h-3.5 text-[#60A5FA]" />}
                      {d.connection_type === "Bluetooth LE" && <Bluetooth className="w-3.5 h-3.5 text-[#60A5FA]" />}
                      <span>{d.connection_type || "Wi-Fi / REST"}</span>
                    </div>
                    {d.connection_address && (
                      <div className="text-[10px] font-mono text-[#64748B] truncate max-w-[160px]">
                        {d.connection_address}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#94A3B8]">
                    {d.hardware_version} / {d.firmware_version}
                  </td>
                  <td className="px-4 py-3"><StatusPill status={d.status} /></td>
                  <td className="px-4 py-3">
                    <div>{d.assigned_location}</div>
                    <div className="text-[11px] text-[#94A3B8]">{d.assigned_officer_name || "Unassigned"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-[#CBD5E1]">{d.sync_status}</div>
                    <div className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                      <Battery className="w-3 h-3" /> {d.battery_level ?? "—"}%
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">{d.total_tests_performed}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{formatDateTime(d.last_communication_at, user?.timezone)}</td>
                  {user?.role_name === "Administrator" && (
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={d.is_active ? "danger" : "outline"}
                        onClick={() => setDeactivateTarget(d)}
                      >
                        <PowerOff className="w-3 h-3" /> {d.is_active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Hardware API Contract Summary */}
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Hardware Integration API Contract (Protocol-Agnostic REST)</h2>
        </CardHeader>
        <CardContent className="text-xs space-y-2 text-[#CBD5E1]">
          <p>
            Portable SPE hardware units authenticate via <code className="text-[#60A5FA]">X-Device-ID</code> and{" "}
            <code className="text-[#60A5FA]">X-Device-Secret</code> headers over HTTPS to{" "}
            <code className="text-[#34D399]">POST /api/readings</code>, including an{" "}
            <code className="text-[#60A5FA]">idempotency_key</code> for offline queue sync and duplicate protection.
          </p>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title={`${deactivateTarget?.is_active ? "Deactivate" : "Reactivate"} ${deactivateTarget?.device_code}?`}
        description="Deactivated devices cannot authenticate or upload sensor telemetry until reactivated by an Administrator."
        confirmLabel={deactivateTarget?.is_active ? "Deactivate Device" : "Reactivate Device"}
        danger={deactivateTarget?.is_active}
        onConfirm={handleDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
};
