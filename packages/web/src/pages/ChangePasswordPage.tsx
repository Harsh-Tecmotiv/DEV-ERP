import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Shown instead of the app until a temporary password has been replaced. */
export default function ChangePasswordPage() {
  const { changePassword, logout, error, clearError } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const mismatch = confirm.length > 0 && next !== confirm;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return;
    setSaving(true);
    clearError();
    try {
      await changePassword(current, next);
    } catch {
      setSaving(false); // the context holds the message
    }
  };

  const field = (label: string, value: string, set: (v: string) => void, auto: string) => (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        type="password"
        required
        minLength={auto === "new-password" ? 8 : 1}
        autoComplete={auto}
        value={value}
        onChange={(e) => set(e.target.value)}
        className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
      />
    </label>
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Choose your own password</CardTitle>
          <CardDescription>
            You signed in with a temporary password. Replace it to continue, then sign in again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {field("Temporary password", current, setCurrent, "current-password")}
            {field("New password", next, setNext, "new-password")}
            {field("Repeat new password", confirm, setConfirm, "new-password")}
            {mismatch ? <p className="text-xs text-destructive">The passwords do not match.</p> : null}
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
            <Button type="submit" className="w-full" disabled={saving || mismatch}>
              {saving ? "Saving…" : "Change password"}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => void logout()}>
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
