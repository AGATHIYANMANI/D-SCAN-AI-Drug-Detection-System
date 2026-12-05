export type UserRole =
  | "Administrator"
  | "Police Officer"
  | "Forensic Officer"
  | "Laboratory Officer"
  | "Auditor";

export interface User {
  id: string;
  username: string;
  email: string;
  full_name: string;
  badge_id: string;
  department: string;
  role_name: UserRole;
  is_active: boolean;
  timezone: string;
  last_login_at?: string | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "error" | "success";
  link?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface CaseItem {
  id: string;
  case_number: string;
  title: string;
  agency: string;
  jurisdiction: string;
  status: string;
  is_demo: boolean;
}

export interface DeviceItem {
  id: string;
  device_code: string;
  device_name: string;
  hardware_version: string;
  firmware_version: string;
  status: "Online" | "Offline" | "Maintenance" | "Unregistered";
  connection_type?: "USB Serial" | "Bluetooth LE" | "Wi-Fi / REST" | "Offline";
  connection_address?: string | null;
  assigned_location: string;
  assigned_officer_id?: string | null;
  assigned_officer_name?: string | null;
  last_communication_at?: string | null;
  battery_level?: number | null;
  sync_status: string;
  total_tests_performed: number;
  is_active: boolean;
  is_demo: boolean;
}

export interface SampleItem {
  id: string;
  sample_id: string;
  case_id: string;
  case_number?: string | null;
  case_title?: string | null;
  officer_id: string;
  officer_name?: string | null;
  officer_badge?: string | null;
  device_id?: string | null;
  device_code?: string | null;
  sample_reference_number: string;
  collection_datetime: string;
  collection_location: string;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  sample_description: string;
  sensor_strip_id?: string | null;
  notes?: string | null;
  workflow_status: string;
  is_demo: boolean;
  created_at: string;
  initial_test_id?: string;
}

export interface TestRecordItem {
  id: string;
  sample_uuid: string;
  sample_id: string;
  case_id?: string | null;
  case_number?: string | null;
  device_uuid?: string | null;
  device_id: string;
  officer_uuid: string;
  officer_id?: string | null;
  officer_name?: string | null;
  sensor_reading_id?: string | null;
  ai_prediction_id?: string | null;
  test_date: string;
  screening_result: "Positive" | "Negative" | "Uncertain" | "Unknown" | "Pending";
  confidence_score?: number | null;
  workflow_status: string;
  evidence_status: string;
  lab_confirmation_status: string;
  failure_reason?: string | null;
  is_demo: boolean;
}

export interface SensorReadingItem {
  id: string;
  sample_uuid: string;
  sample_id: string;
  device_code?: string | null;
  dpv_raw_signal: number[];
  dpv_voltages: number[];
  peak_current: number;
  peak_position: number;
  signal_area: number;
  peak_shape: string;
  signal_noise: number;
  optical_reading: number;
  optical_spectrum: number[];
  optical_wavelengths: number[];
  data_quality_score: number;
  data_quality_status: string;
  measurement_timestamp: string;
  is_demo: boolean;
}

export interface AIPredictionItem {
  id: string;
  sample_uuid: string;
  sample_id: string;
  sensor_reading_id?: string | null;
  model_name: string;
  model_version: string;
  screening_classification: "Positive" | "Negative" | "Uncertain" | "Unknown";
  confidence_score?: number | null;
  confidence_is_calibrated: boolean;
  processing_status: string;
  input_data_quality: string;
  electrochemical_features: Record<string, any>;
  optical_features: Record<string, any>;
  human_review_status: string;
  human_reviewed_by?: string | null;
  human_review_notes?: string | null;
  human_reviewed_at?: string | null;
  prediction_timestamp: string;
  disclaimer: string;
  is_demo: boolean;
}

export interface EvidenceRecordItem {
  id: string;
  evidence_code: string;
  sample_uuid: string;
  sample_id: string;
  case_number?: string | null;
  officer_id?: string | null;
  officer_name?: string | null;
  device_id?: string | null;
  original_test_timestamp: string;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  sensor_reading_id?: string | null;
  ai_prediction_id?: string | null;
  sha256_hash: string;
  verification_status: string;
  last_verified_at?: string | null;
  canonical_payload: Record<string, any>;
  is_demo: boolean;
  created_at: string;
  events?: Array<{
    id: string;
    event_type: string;
    description: string;
    previous_hash?: string | null;
    new_hash?: string | null;
    actor_name: string;
    created_at: string;
  }>;
}

export interface LabConfirmationItem {
  id: string;
  sample_uuid: string;
  sample_id: string;
  test_record_id?: string | null;
  case_number?: string | null;
  laboratory_reference_id?: string | null;
  laboratory_name: string;
  dispatch_date?: string | null;
  received_date?: string | null;
  confirmation_method?: string | null;
  laboratory_result?: string | null;
  report_filename?: string | null;
  reviewing_officer?: string | null;
  finalized_by?: string | null;
  finalized_at?: string | null;
  confirmation_status: string;
  notes?: string | null;
  is_demo: boolean;
  updated_at: string;
}

export interface AuditLogItem {
  id: string;
  user_id?: string | null;
  username?: string | null;
  action: string;
  record_type: string;
  record_id?: string | null;
  action_status: string;
  previous_value?: Record<string, any> | null;
  new_value?: Record<string, any> | null;
  request_metadata: Record<string, any>;
  created_at: string;
}
