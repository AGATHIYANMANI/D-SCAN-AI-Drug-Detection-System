import React, { useEffect, useRef, useState } from "react";
import { Bluetooth, Play, Send, Terminal, Unplug, Upload, Usb } from "lucide-react";
import api from "@/services/api";
import { useToast } from "@/context/ToastContext";
import {
  ActiveHardwareSession,
  NORDIC_UART_RX_CHAR_UUID,
  NORDIC_UART_SERVICE_UUID,
  NORDIC_UART_TX_CHAR_UUID,
  ParsedSensorPacket,
  connectBluetoothLe,
  connectUsbSerial,
  isWebBluetoothSupported,
  isWebSerialSupported,
  parseHardwareSensorFrame,
} from "@/services/hardwareTransport";
import { Button, Card, CardContent, CardHeader, Input, Select } from "@/components/ui/Primitives";
import { StatusPill } from "@/components/StatusBadges";
import type { DeviceItem, SampleItem } from "@/types";

interface HardwareBridgePanelProps {
  devices: DeviceItem[];
  defaultSampleId?: string;
  onDeviceUpdated?: () => void;
  onReadingUploaded?: (sampleId: string) => void;
}

export const HardwareBridgePanel: React.FC<HardwareBridgePanelProps> = ({
  devices,
  defaultSampleId,
  onDeviceUpdated,
  onReadingUploaded,
}) => {
  const { toast } = useToast();

  const [mode, setMode] = useState<"usb" | "bluetooth">("usb");
  const [selectedDeviceCode, setSelectedDeviceCode] = useState<string>("");
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [targetSampleId, setTargetSampleId] = useState<string>(defaultSampleId || "");
  const [autoUpload, setAutoUpload] = useState<boolean>(false);

  // USB Serial Settings
  const [baudRate, setBaudRate] = useState<number>(115200);

  // Bluetooth LE Settings
  const [bleServiceUuid, setBleServiceUuid] = useState<string>(NORDIC_UART_SERVICE_UUID);
  const [bleTxUuid, setBleTxUuid] = useState<string>(NORDIC_UART_TX_CHAR_UUID);
  const [bleRxUuid, setBleRxUuid] = useState<string>(NORDIC_UART_RX_CHAR_UUID);
  const [bleAcceptAll, setBleAcceptAll] = useState<boolean>(true);

  const [session, setSession] = useState<ActiveHardwareSession | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [commandInput, setCommandInput] = useState<string>("STATUS");
  const [lastPacket, setLastPacket] = useState<ParsedSensorPacket | null>(null);
  const [lastPacketIsSimulated, setLastPacketIsSimulated] = useState<boolean>(false);

  const sessionRef = useRef<ActiveHardwareSession | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    if (!selectedDeviceCode && devices.length > 0) {
      setSelectedDeviceCode(devices[0].device_code);
    }
  }, [devices, selectedDeviceCode]);

  useEffect(() => {
    if (defaultSampleId) setTargetSampleId(defaultSampleId);
  }, [defaultSampleId]);

  useEffect(() => {
    api
      .get("/api/samples", { params: { limit: 100 } })
      .then((res) => {
        const items: SampleItem[] = res.data.items || [];
        setSamples(items);
        if (!targetSampleId && !defaultSampleId && items.length > 0) {
          setTargetSampleId(items[0].sample_id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (sessionRef.current) {
        void sessionRef.current.disconnect();
      }
    };
  }, []);

  const appendLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-79), `[${stamp}] ${line}`]);
  };

  const syncDeviceTransport = async (
    transportType: "USB Serial" | "Bluetooth LE" | "Offline",
    address: string | null,
    statusVal: "Online" | "Offline",
    syncStatus: string,
    battery?: number
  ) => {
    if (!selectedDeviceCode) return;
    try {
      await api.post(`/api/devices/${selectedDeviceCode}/connection`, {
        connection_type: transportType,
        connection_address: address,
        status: statusVal,
        sync_status: syncStatus,
        battery_level: battery,
      });
      onDeviceUpdated?.();
    } catch {
      // ignore if user role is read-only
    }
  };

  const uploadParsedPacket = async (pkt: ParsedSensorPacket, isSim: boolean) => {
    const sampleCode = pkt.sample_id || targetSampleId;
    if (!sampleCode) {
      toast("Select Target Sample", "Choose a registered Sample ID before uploading telemetry.", "error");
      return;
    }
    try {
      const res = await api.post("/api/readings", {
        sample_id: sampleCode,
        device_id: selectedDeviceCode || undefined,
        dpv_raw_signal: pkt.dpv_raw_signal,
        dpv_voltages: pkt.dpv_voltages,
        peak_current: pkt.peak_current,
        peak_position: pkt.peak_position,
        signal_area: pkt.signal_area,
        peak_shape: pkt.peak_shape,
        signal_noise: pkt.signal_noise,
        optical_reading: pkt.optical_reading,
        optical_spectrum: pkt.optical_spectrum,
        optical_wavelengths: pkt.optical_wavelengths,
        data_quality_score: pkt.data_quality_score,
        measurement_timestamp: new Date().toISOString(),
        idempotency_key: `hw-${selectedDeviceCode || "unit"}-${sampleCode}-${Date.now()}`,
        run_ai_pipeline: true,
        is_demo: isSim,
      });
      toast(
        "Sensor Reading Uploaded",
        `Sample ${sampleCode} classified as ${res.data.screening_classification || "Screened"}.`,
        "success"
      );
      appendLog(`UPLOADED -> ${sampleCode} | Result: ${res.data.screening_classification}`);
      onReadingUploaded?.(sampleCode);
    } catch (err: any) {
      toast("Upload Failed", err?.response?.data?.detail || "Could not upload reading.", "error");
    }
  };

  const handleIncomingLine = (line: string, isSim = false) => {
    appendLog(`RX: ${line}`);
    const parsed = parseHardwareSensorFrame(line);
    if (parsed) {
      setLastPacket(parsed);
      setLastPacketIsSimulated(isSim);
      appendLog(
        `PARSED FRAME -> Peak=${parsed.peak_current}µA @ ${parsed.peak_position}V | Optical=${parsed.optical_reading}AU`
      );
      if (parsed.battery_level !== undefined && sessionRef.current) {
        void syncDeviceTransport(
          sessionRef.current.transport,
          sessionRef.current.label,
          "Online",
          "Live Telemetry",
          parsed.battery_level
        );
      }
      if (autoUpload) {
        void uploadParsedPacket(parsed, isSim);
      }
    }
  };

  const handleConnectUsb = async () => {
    try {
      const active = await connectUsbSerial({
        baudRate,
        onLine: (line) => handleIncomingLine(line, false),
        onDisconnect: () => {
          setSession(null);
          appendLog("USB Serial port disconnected.");
          void syncDeviceTransport("Offline", null, "Offline", "USB Disconnected");
        },
      });
      setSession(active);
      appendLog(`CONNECTED: ${active.label}`);
      toast("USB Serial Connected", active.label, "success");
      await syncDeviceTransport("USB Serial", active.label, "Online", "USB Connected");
    } catch (err: any) {
      toast("USB Connection Failed", err?.message || "Could not open USB serial port.", "error");
    }
  };

  const handleConnectBluetooth = async () => {
    try {
      const active = await connectBluetoothLe({
        serviceUuid: bleServiceUuid,
        txCharUuid: bleTxUuid,
        rxCharUuid: bleRxUuid,
        acceptAllDevices: bleAcceptAll,
        onLine: (line) => handleIncomingLine(line, false),
        onDisconnect: () => {
          setSession(null);
          appendLog("Bluetooth LE GATT disconnected.");
          void syncDeviceTransport("Offline", null, "Offline", "BLE Disconnected");
        },
      });
      setSession(active);
      appendLog(`CONNECTED: ${active.label}`);
      toast("Bluetooth Connected", active.label, "success");
      await syncDeviceTransport("Bluetooth LE", active.label, "Online", "BLE Connected");
    } catch (err: any) {
      toast("Bluetooth Connection Failed", err?.message || "Could not pair Bluetooth LE device.", "error");
    }
  };

  const handleDisconnect = async () => {
    if (!session) return;
    await session.disconnect();
    setSession(null);
    appendLog("Disconnected by operator.");
    await syncDeviceTransport("Offline", null, "Offline", "Disconnected");
    toast("Hardware Disconnected", "Port/GATT connection closed.", "info");
  };

  const handleSendCommand = async (cmdToSend?: string) => {
    const cmd = (cmdToSend ?? commandInput).trim();
    if (!cmd) return;
    if (!session) {
      toast("Not Connected", "Connect via USB Serial or Bluetooth LE first.", "error");
      return;
    }
    try {
      await session.sendCommand(cmd);
      appendLog(`TX: ${cmd}`);
    } catch (err: any) {
      toast("Send Failed", err?.message || "Could not transmit command.", "error");
    }
  };

  const simulateHardwarePacket = () => {
    const demoFrame = JSON.stringify({
      sample_id: targetSampleId || undefined,
      peak_current: 18.7,
      peak_position: 0.62,
      signal_area: 14.1,
      peak_shape: "Sharp Symmetric",
      signal_noise: 0.16,
      optical_reading: 0.82,
      data_quality_score: 0.94,
      battery_level: 88,
    });
    appendLog(`SIMULATED ${mode.toUpperCase()} STREAM (DEMO):`);
    handleIncomingLine(demoFrame, true);
  };

  const usbSupported = isWebSerialSupported();
  const bleSupported = isWebBluetoothSupported();

  return (
    <Card className="border-[#3B82F6]/30">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Direct Hardware Connection Bridge (USB Serial &amp; Bluetooth LE)
          </h2>
          {session ? (
            <StatusPill status={`Connected: ${session.transport}`} />
          ) : (
            <StatusPill status="Standby (Select USB or Bluetooth)" />
          )}
        </div>

        {/* Transport Selector Tabs */}
        <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-0.5">
          <button
            type="button"
            onClick={() => setMode("usb")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "usb"
                ? "bg-[#3B82F6] text-white"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <Usb className="w-3.5 h-3.5" /> USB Serial Port
          </button>
          <button
            type="button"
            onClick={() => setMode("bluetooth")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === "bluetooth"
                ? "bg-[#3B82F6] text-white"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            <Bluetooth className="w-3.5 h-3.5" /> Bluetooth (BLE)
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {/* Target Device & Sample Binding */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[#64748B] block mb-1">Bind to Registered Device</label>
            <Select value={selectedDeviceCode} onChange={(e) => setSelectedDeviceCode(e.target.value)}>
              {devices.map((d) => (
                <option key={d.id} value={d.device_code}>
                  {d.device_code} — {d.device_name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="text-[#64748B] block mb-1">Target Sample ID for Incoming Scans</label>
            <Select value={targetSampleId} onChange={(e) => setTargetSampleId(e.target.value)}>
              <option value="">Select Sample ID...</option>
              {samples.map((s) => (
                <option key={s.id} value={s.sample_id}>
                  {s.sample_id} — {s.collection_location}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#334155]">
              <input
                type="checkbox"
                checked={autoUpload}
                onChange={(e) => setAutoUpload(e.target.checked)}
                className="rounded border-[#E2E8F0] bg-[#FFFFFF] text-[#3B82F6]"
              />
              <span>Auto-upload parsed sensor frames to backend</span>
            </label>
          </div>
        </div>

        {/* Mode-specific Controls */}
        {mode === "usb" ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <Usb className="w-4 h-4 text-[#2563EB]" /> USB Serial Connection (Web Serial API)
                </div>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Connect portable SPE potentiostats via USB-C / USB-UART (CP210x, CH340, FTDI, ESP32, STM32).
                  {!usbSupported && " (Requires Chrome/Edge over HTTPS or localhost.)"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  className="w-36"
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  disabled={Boolean(session)}
                >
                  {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
                    <option key={b} value={b}>
                      {b} baud
                    </option>
                  ))}
                </Select>

                {!session ? (
                  <Button size="sm" onClick={handleConnectUsb} disabled={!usbSupported}>
                    <Usb className="w-3.5 h-3.5" /> Connect USB Port
                  </Button>
                ) : (
                  <Button size="sm" variant="danger" onClick={handleDisconnect}>
                    <Unplug className="w-3.5 h-3.5" /> Disconnect
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <Bluetooth className="w-4 h-4 text-[#2563EB]" /> Bluetooth Low Energy (Web Bluetooth GATT)
                </div>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Pair wirelessly with BLE-enabled portable D-SCAN hardware (defaults to Nordic UART Service UUIDs).
                  {!bleSupported && " (Requires Chrome/Edge with Bluetooth adapter enabled.)"}
                </p>
              </div>

              {!session ? (
                <Button size="sm" onClick={handleConnectBluetooth} disabled={!bleSupported}>
                  <Bluetooth className="w-3.5 h-3.5" /> Pair Bluetooth Device
                </Button>
              ) : (
                <Button size="sm" variant="danger" onClick={handleDisconnect}>
                  <Unplug className="w-3.5 h-3.5" /> Disconnect BLE
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
              <div>
                <label className="text-[11px] text-[#64748B] block mb-1">GATT Service UUID</label>
                <Input
                  value={bleServiceUuid}
                  onChange={(e) => setBleServiceUuid(e.target.value)}
                  className="font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#64748B] block mb-1">TX Notify Characteristic UUID</label>
                <Input
                  value={bleTxUuid}
                  onChange={(e) => setBleTxUuid(e.target.value)}
                  className="font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#64748B] block mb-1">RX Write Characteristic UUID</label>
                <Input
                  value={bleRxUuid}
                  onChange={(e) => setBleRxUuid(e.target.value)}
                  className="font-mono text-[11px]"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-[#64748B] cursor-pointer">
              <input
                type="checkbox"
                checked={bleAcceptAll}
                onChange={(e) => setBleAcceptAll(e.target.checked)}
              />
              <span>Show all nearby Bluetooth LE devices (unfiltered discovery)</span>
            </label>
          </div>
        )}

        {/* Bidirectional Command Bar & Telemetry Console */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B] font-medium flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#3B82F6]" /> Live Device Stream Console
              </span>
              <Button size="sm" variant="outline" onClick={simulateHardwarePacket}>
                <Play className="w-3 h-3" /> Test Stream Parser (DEMO)
              </Button>
            </div>

            <div className="h-36 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 font-mono text-[11px] text-[#059669] space-y-1">
              {logs.length === 0 ? (
                <div className="text-[#64748B]">
                  Waiting for USB Serial or Bluetooth LE connection. Expected newline-delimited JSON frames...
                </div>
              ) : (
                logs.map((l, idx) => <div key={idx}>{l}</div>)
              )}
            </div>

            <div className="flex items-center gap-2">
              <Input
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Command to device (e.g. STATUS, START_DPV, READ_OPTICAL)"
                className="font-mono text-xs"
              />
              <Button size="sm" variant="secondary" onClick={() => handleSendCommand()} disabled={!session}>
                <Send className="w-3.5 h-3.5" /> Send
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-3.5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0F172A]">Last Captured Sensor Frame</span>
                {lastPacket && (
                  <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-[#3B82F6]/15 text-[#2563EB]">
                    {lastPacketIsSimulated ? "DEMO STREAM" : session?.transport || "HARDWARE"}
                  </span>
                )}
              </div>

              {!lastPacket ? (
                <p className="text-[#64748B] mt-3">
                  No valid sensor JSON frame captured yet. Connect a device or click{" "}
                  <strong>Test Stream Parser (DEMO)</strong> to verify frame parsing.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2 mt-3 text-[11px]">
                  <div>
                    <span className="text-[#64748B]">Peak Current:</span>{" "}
                    <strong className="font-mono text-[#0F172A]">{lastPacket.peak_current} µA</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Peak Position:</span>{" "}
                    <strong className="font-mono text-[#0F172A]">{lastPacket.peak_position} V</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Optical Reading:</span>{" "}
                    <strong className="font-mono text-[#0F172A]">{lastPacket.optical_reading} AU</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Data Quality:</span>{" "}
                    <strong className="font-mono text-[#059669]">
                      {Math.round(lastPacket.data_quality_score * 100)}%
                    </strong>
                  </div>
                </div>
              )}
            </div>

            <Button
              size="sm"
              disabled={!lastPacket}
              onClick={() => lastPacket && uploadParsedPacket(lastPacket, lastPacketIsSimulated)}
            >
              <Upload className="w-3.5 h-3.5" /> Upload Captured Reading &amp; Run AI
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
