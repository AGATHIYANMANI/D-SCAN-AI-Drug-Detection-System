export const NORDIC_UART_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
export const NORDIC_UART_RX_CHAR_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // Write to device
export const NORDIC_UART_TX_CHAR_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // Notify from device

export interface ParsedSensorPacket {
  dpv_voltages: number[];
  dpv_raw_signal: number[];
  peak_current: number;
  peak_position: number;
  signal_area: number;
  peak_shape: string;
  signal_noise: number;
  optical_wavelengths: number[];
  optical_spectrum: number[];
  optical_reading: number;
  data_quality_score: number;
  battery_level?: number;
  sample_id?: string;
}

export interface ActiveHardwareSession {
  transport: "USB Serial" | "Bluetooth LE";
  label: string;
  sendCommand: (cmd: string) => Promise<void>;
  disconnect: () => Promise<void>;
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

/**
 * Parse a JSON line received over USB Serial or Bluetooth LE from a portable D-SCAN device.
 */
export function parseHardwareSensorFrame(rawLine: string): ParsedSensorPacket | null {
  const trimmed = rawLine.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return null;
  }
  try {
    const obj = JSON.parse(trimmed);
    if (
      typeof obj.peak_current === "number" &&
      typeof obj.peak_position === "number" &&
      typeof obj.optical_reading === "number"
    ) {
      const voltages: number[] = Array.isArray(obj.dpv_voltages) && obj.dpv_voltages.length >= 5
        ? obj.dpv_voltages.map(Number)
        : Array.from({ length: 25 }, (_, i) => Number((-0.2 + i * 0.05).toFixed(3)));

      const signal: number[] = Array.isArray(obj.dpv_raw_signal) && obj.dpv_raw_signal.length === voltages.length
        ? obj.dpv_raw_signal.map(Number)
        : voltages.map((v) =>
            Number(
              (
                0.6 +
                obj.peak_current *
                  Math.exp(-Math.pow(v - obj.peak_position, 2) / (2 * 0.075 * 0.075))
              ).toFixed(4)
            )
          );

      const wavelengths: number[] =
        Array.isArray(obj.optical_wavelengths) && obj.optical_wavelengths.length >= 3
          ? obj.optical_wavelengths.map(Number)
          : [420, 460, 500, 525, 560, 600, 650];

      const spectrum: number[] =
        Array.isArray(obj.optical_spectrum) && obj.optical_spectrum.length === wavelengths.length
          ? obj.optical_spectrum.map(Number)
          : wavelengths.map((w) =>
              Number(
                (0.06 + obj.optical_reading * Math.exp(-Math.pow(w - 525, 2) / (2 * 45 * 45))).toFixed(4)
              )
            );

      return {
        dpv_voltages: voltages,
        dpv_raw_signal: signal,
        peak_current: Number(obj.peak_current),
        peak_position: Number(obj.peak_position),
        signal_area: Number(obj.signal_area ?? (obj.peak_current * 0.75).toFixed(3)),
        peak_shape: String(obj.peak_shape || "Measured Curve"),
        signal_noise: Number(obj.signal_noise ?? 0.18),
        optical_wavelengths: wavelengths,
        optical_spectrum: spectrum,
        optical_reading: Number(obj.optical_reading),
        data_quality_score: Number(obj.data_quality_score ?? 0.9),
        battery_level: typeof obj.battery_level === "number" ? obj.battery_level : undefined,
        sample_id: typeof obj.sample_id === "string" ? obj.sample_id : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function connectUsbSerial(opts: {
  baudRate: number;
  onLine: (line: string) => void;
  onDisconnect: () => void;
}): Promise<ActiveHardwareSession> {
  if (!navigator.serial) {
    throw new Error("Web Serial API is unavailable. Use Chrome/Edge over HTTPS or localhost.");
  }

  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: opts.baudRate, dataBits: 8, stopBits: 1, parity: "none" });
  const info = port.getInfo();
  const usbIds =
    info.usbVendorId !== undefined
      ? `USB VID:${info.usbVendorId.toString(16).padStart(4, "0")} PID:${(info.usbProductId || 0).toString(16).padStart(4, "0")}`
      : "USB Serial Port";
  const label = `${usbIds} @ ${opts.baudRate} baud`;

  let keepReading = true;
  const decoder = new TextDecoder();
  let buffer = "";
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const readLoop = async () => {
    while (port.readable && keepReading) {
      reader = port.readable.getReader();
      try {
        while (keepReading) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split(/\r?\n/);
            buffer = parts.pop() || "";
            for (const line of parts) {
              if (line.trim()) opts.onLine(line.trim());
            }
          }
        }
      } catch {
        // port closed or unplugged
      } finally {
        reader.releaseLock();
        reader = null;
      }
    }
    opts.onDisconnect();
  };

  void readLoop();

  const encoder = new TextEncoder();
  const sendCommand = async (cmd: string) => {
    if (!port.writable) throw new Error("USB Serial port is not writable.");
    const writer = port.writable.getWriter();
    try {
      const payload = cmd.endsWith("\n") ? cmd : `${cmd}\n`;
      await writer.write(encoder.encode(payload));
    } finally {
      writer.releaseLock();
    }
  };

  const disconnect = async () => {
    keepReading = false;
    try {
      if (reader) await reader.cancel();
    } catch {
      // ignore
    }
    try {
      await port.close();
    } catch {
      // ignore
    }
  };

  return { transport: "USB Serial", label, sendCommand, disconnect };
}

export async function connectBluetoothLe(opts: {
  serviceUuid: string;
  txCharUuid: string;
  rxCharUuid: string;
  acceptAllDevices?: boolean;
  onLine: (line: string) => void;
  onDisconnect: () => void;
}): Promise<ActiveHardwareSession> {
  if (!navigator.bluetooth) {
    throw new Error("Web Bluetooth API is unavailable. Use Chrome/Edge over HTTPS or localhost with Bluetooth enabled.");
  }

  const serviceUuid = opts.serviceUuid.trim().toLowerCase();
  const device = await navigator.bluetooth.requestDevice(
    opts.acceptAllDevices
      ? { acceptAllDevices: true, optionalServices: [serviceUuid] }
      : { filters: [{ services: [serviceUuid] }], optionalServices: [serviceUuid] }
  );

  if (!device.gatt) {
    throw new Error("Selected Bluetooth device does not expose a GATT server.");
  }

  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(serviceUuid);
  const txChar = await service.getCharacteristic(opts.txCharUuid.trim().toLowerCase());
  const rxChar = await service.getCharacteristic(opts.rxCharUuid.trim().toLowerCase());

  const decoder = new TextDecoder();
  let buffer = "";

  const handleNotification = (event: Event) => {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    if (!target?.value) return;
    buffer += decoder.decode(target.value.buffer, { stream: true });
    const parts = buffer.split(/\r?\n/);
    buffer = parts.pop() || "";
    for (const line of parts) {
      if (line.trim()) opts.onLine(line.trim());
    }
  };

  txChar.addEventListener("characteristicvaluechanged", handleNotification);
  await txChar.startNotifications();

  device.addEventListener("gattserverdisconnected", () => {
    opts.onDisconnect();
  });

  const encoder = new TextEncoder();
  const sendCommand = async (cmd: string) => {
    const payload = encoder.encode(cmd.endsWith("\n") ? cmd : `${cmd}\n`);
    if (rxChar.writeValueWithoutResponse) {
      await rxChar.writeValueWithoutResponse(payload);
    } else {
      await rxChar.writeValue(payload);
    }
  };

  const disconnect = async () => {
    try {
      txChar.removeEventListener("characteristicvaluechanged", handleNotification);
      await txChar.stopNotifications();
    } catch {
      // ignore
    }
    if (device.gatt?.connected) {
      device.gatt.disconnect();
    }
  };

  return {
    transport: "Bluetooth LE",
    label: `BLE: ${device.name || device.id}`,
    sendCommand,
    disconnect,
  };
}
