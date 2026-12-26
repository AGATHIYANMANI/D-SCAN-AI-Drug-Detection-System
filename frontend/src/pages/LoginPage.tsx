import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { Button, Card, CardContent } from "@/components/ui/Primitives";

export const LoginPage: React.FC = () => {
  const { startSession } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async () => {
    setError(null);
    setStarting(true);
    try {
      await startSession();
      toast("Welcome", "Entered D-SCAN Forensic Platform.", "success");
      navigate("/");
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Unable to start session. Make sure the backend server is running.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-[#3B82F6]/10 border border-[#3B82F6]/30 flex items-center justify-center">
            <ShieldCheck className="w-9 h-9 text-[#3B82F6]" />
          </div>
          <h1 className="text-3xl font-bold text-[#0F172A] tracking-tight">D-SCAN Platform</h1>
          <p className="text-sm text-[#64748B]">
            AI-Powered Portable Synthetic Drug Screening &amp; Evidence Management
          </p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-4 text-center">
            {error && (
              <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#B91C1C]">
                {error}
              </div>
            )}

            <p className="text-sm text-[#64748B]">
              Click below to open the forensic screening dashboard and continue.
            </p>

            <Button onClick={handleStart} className="w-full py-3 text-base" disabled={starting}>
              {starting ? "Starting..." : "Start"}
              {!starting && <ArrowRight className="w-4 h-4" />}
            </Button>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-[#64748B]">
          Preliminary Screening Tool — Accredited laboratory confirmation is required for final identification.
        </p>
      </div>
    </div>
  );
};
