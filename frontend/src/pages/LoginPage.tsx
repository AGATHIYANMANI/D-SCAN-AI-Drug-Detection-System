import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ShieldCheck, User as UserIcon } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent, Input } from "@/components/ui/Primitives";

const DEMO_ACCOUNTS = [
  { label: "Administrator", user: "admin", pass: "Admin@1234" },
  { label: "Police Officer", user: "officer.sharma", pass: "Officer@1234" },
  { label: "Forensic Officer", user: "forensic.mehta", pass: "Forensic@1234" },
  { label: "Laboratory Officer", user: "lab.kapoor", pass: "Lab@1234" },
  { label: "Auditor", user: "auditor.singh", pass: "Auditor@1234" },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("Admin@1234");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username, password);
      toast("Authenticated", "Signed in to D-SCAN Forensic Platform.", "success");
      navigate("/");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#3B82F6]/15 border border-[#3B82F6]/40 flex items-center justify-center">
            <ShieldCheck className="w-8 h-8 text-[#3B82F6]" />
          </div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">D-SCAN Platform</h1>
          <p className="text-sm text-[#64748B]">
            AI-Powered Portable Synthetic Drug Screening &amp; Evidence Management
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#B91C1C]">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1.5">Username</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Verifying Credentials..." : "Sign In to Console"}
              </Button>
            </form>

            <div className="pt-3 border-t border-[#E2E8F0]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                Pilot Demonstration Accounts
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.user}
                    type="button"
                    onClick={() => {
                      setUsername(acc.user);
                      setPassword(acc.pass);
                    }}
                    className="text-left rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] hover:border-[#3B82F6]/60 transition-colors"
                  >
                    <div className="font-medium text-[#0F172A]">{acc.label}</div>
                    <div className="text-[#64748B] font-mono">{acc.user}</div>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-[#64748B]">
          Authorized Law Enforcement, Forensic &amp; Accredited Laboratory Personnel Only.
        </p>
      </div>
    </div>
  );
};
