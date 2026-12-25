import React, { useState } from "react";
import { DatabaseBackup, RefreshCw, Settings as SettingsIcon } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, Input, Select } from "@/components/ui/Primitives";

export const SettingsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const [timezone, setTimezone] = useState(user?.timezone || "Asia/Kolkata");
  const [newPassword, setNewPassword] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      await api.patch(`/api/users/${user.id}`, {
        timezone,
        password: newPassword.length >= 8 ? newPassword : undefined,
      });
      setNewPassword("");
      await refreshUser();
      toast("Settings Saved", "Profile preferences updated.", "success");
    } catch (err: any) {
      toast("Save Failed", err?.response?.data?.detail || "Could not update settings.", "error");
    }
  };

  const resetDemo = async () => {
    try {
      await api.post("/api/system/demo-reset");
      setConfirmReset(false);
      toast("Demo Dataset Reset", "All DEMO DATA records restored to initial baseline.", "success");
    } catch (err: any) {
      toast("Reset Denied", err?.response?.data?.detail || "Administrator role required.", "error");
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A]">System &amp; Profile Settings</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Configure display timezone (backend stores canonical UTC timestamps), rotate password, and manage pilot demonstration mode.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <SettingsIcon className="w-4 h-4 text-[#3B82F6]" />
            <h2 className="text-sm font-semibold">User Preferences &amp; Security</h2>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={savePreferences} className="space-y-4 text-xs">
            <div>
              <label className="text-[#64748B] block mb-1">Display Timezone (UTC stored in DB)</label>
              <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+05:30)</option>
                <option value="UTC">UTC (Coordinated Universal Time)</option>
                <option value="America/New_York">America/New_York (EST/EDT)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
              </Select>
            </div>
            <div>
              <label className="text-[#64748B] block mb-1">Change Password (Optional, min 8 characters)</label>
              <Input
                type="password"
                placeholder="Leave blank to keep current password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm">
              Save Preferences
            </Button>
          </form>
        </CardContent>
      </Card>

      {user?.role_name === "Administrator" && (
        <Card className="border-[#F59E0B]/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-sm font-semibold">Demonstration Mode Management</h2>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-[#64748B]">
              Reset all records tagged <code className="text-[#B45309]">DEMO DATA</code> back to the original 26 simulated screening records. Live operational records (<code className="text-[#059669]">is_demo=false</code>) are never deleted.
            </p>
            <Button size="sm" variant="danger" onClick={() => setConfirmReset(true)}>
              Reset Demonstration Data
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <DatabaseBackup className="w-4 h-4 text-[#10B981]" />
            <h2 className="text-sm font-semibold">Production Security &amp; Backup Architecture</h2>
          </div>
        </CardHeader>
        <CardContent className="text-xs text-[#64748B] space-y-1.5 leading-relaxed">
          <p>• Transport security: Reverse proxy TLS 1.3 (HTTPS) termination with HSTS.</p>
          <p>• Database durability: PostgreSQL automated daily <code className="text-[#334155]">pg_dump</code> snapshots + WAL archiving.</p>
          <p>• Evidence retention: SHA-256 canonical digests paired with RBAC and append-only audit logs.</p>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        title="Reset Demonstration Dataset?"
        description="This removes all DEMO DATA records and restores the initial 26 simulated pilot screening entries. Live records remain untouched."
        confirmLabel="Reset Demo Data"
        danger
        onConfirm={resetDemo}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
};
