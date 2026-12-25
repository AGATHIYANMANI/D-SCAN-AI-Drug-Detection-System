import React, { useEffect, useState } from "react";
import { Shield, UserPlus } from "lucide-react";
import api from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, Input, Select } from "@/components/ui/Primitives";
import { StatusPill } from "@/components/StatusBadges";
import type { User } from "@/types";

export const UserManagementPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<User | null>(null);

  const [form, setForm] = useState({
    username: "",
    email: "",
    full_name: "",
    badge_id: "",
    department: "Narcotics Control Unit",
    role_name: "Police Officer",
    password: "",
  });

  const isAdmin = currentUser?.role_name === "Administrator";

  const load = () => {
    Promise.all([api.get("/api/users"), api.get("/api/roles")]).then(([uRes, rRes]) => {
      setUsers(uRes.data || []);
      setRoles(rRes.data || []);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/users", form);
      toast("User Created", `${form.full_name} added under role ${form.role_name}.`, "success");
      setShowForm(false);
      setForm({
        username: "",
        email: "",
        full_name: "",
        badge_id: "",
        department: "Narcotics Control Unit",
        role_name: "Police Officer",
        password: "",
      });
      load();
    } catch (err: any) {
      toast("Creation Failed", err?.response?.data?.detail || "Administrator role required.", "error");
    }
  };

  const handleToggleActive = async () => {
    if (!toggleTarget) return;
    try {
      await api.patch(`/api/users/${toggleTarget.id}`, { is_active: !toggleTarget.is_active });
      toast("Account Updated", `${toggleTarget.username} status updated.`, "success");
      setToggleTarget(null);
      load();
    } catch (err: any) {
      toast("Update Failed", err?.response?.data?.detail || "Could not update account.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">User &amp; Role-Based Access Control (RBAC)</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Manage authorized personnel accounts, bcrypt-hashed credentials, and least-privilege role permissions.
          </p>
        </div>

        {isAdmin && (
          <Button size="sm" onClick={() => setShowForm((s) => !s)}>
            <UserPlus className="w-3.5 h-3.5" /> Add Authorized User
          </Button>
        )}
      </div>

      {/* Roles Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {roles.map((r) => (
          <Card key={r.id}>
            <CardContent className="p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
                <Shield className="w-3.5 h-3.5" /> {r.name}
              </div>
              <p className="text-[11px] text-[#64748B] mt-1.5 leading-relaxed">{r.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {showForm && isAdmin && (
        <Card className="border-[#3B82F6]/40">
          <CardHeader>
            <h2 className="text-sm font-semibold">Create New User Account</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <Input required placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
              <Input required type="email" placeholder="Official Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input required placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              <Input required placeholder="Badge / Service ID" value={form.badge_id} onChange={(e) => setForm({ ...form, badge_id: e.target.value })} />
              <Input required placeholder="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              <Select value={form.role_name} onChange={(e) => setForm({ ...form, role_name: e.target.value })}>
                {roles.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </Select>
              <Input required type="password" minLength={8} placeholder="Initial Password (min 8 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Create Account
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Badge ID</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/60">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#F1F5F9]/40">
                  <td className="px-4 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3 font-mono text-[#64748B]">{u.username}</td>
                  <td className="px-4 py-3 font-mono">{u.badge_id}</td>
                  <td className="px-4 py-3 text-[#334155]">{u.department}</td>
                  <td className="px-4 py-3"><StatusPill status={u.role_name} /></td>
                  <td className="px-4 py-3">
                    <StatusPill status={u.is_active ? "Online" : "Offline"} />
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={u.is_active ? "danger" : "outline"}
                        disabled={u.id === currentUser?.id}
                        onClick={() => setToggleTarget(u)}
                      >
                        {u.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={`${toggleTarget?.is_active ? "Deactivate" : "Activate"} user ${toggleTarget?.username}?`}
        description="Deactivated accounts are immediately blocked from API authentication and console access."
        confirmLabel={toggleTarget?.is_active ? "Deactivate User" : "Activate User"}
        danger={toggleTarget?.is_active}
        onConfirm={handleToggleActive}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
};
