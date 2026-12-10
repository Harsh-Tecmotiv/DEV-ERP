import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Lock, Mail } from "lucide-react";

const schema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const fieldClass =
  "h-11 w-full rounded-lg border border-line bg-white pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-300 transition focus:border-primary-400 focus:outline-none focus:ring-4 focus:ring-primary-100 disabled:cursor-not-allowed disabled:opacity-50";

export default function LoginPage() {
  const { login, isLoading, error, clearError } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: z.infer<typeof schema>) => {
    try {
      await login(values.email, values.password);
      navigate("/dashboard");
    } catch {
      // error is set by context
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        <div className="rail-grid pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary-600 font-display text-sm font-bold text-white">
            E
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">
            ERP Personnel
          </span>
        </div>

        <div className="relative max-w-md space-y-6">
          <h1 className="text-balance font-display text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-white">
            The work of the team, in one place.
          </h1>
          <p className="text-sm leading-relaxed text-white/55">
            Tasks, daily reports, calendars and analytics for every role in the
            organization.
          </p>
        </div>

        <div className="relative flex items-center gap-6 font-mono text-[11px] text-white/35">
          <span>Admin</span>
          <span>Sub-Admin</span>
          <span>Employee</span>
        </div>
      </aside>

      <main className="flex items-center justify-center bg-paper px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary-600 font-display text-sm font-bold text-white">
              E
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-ink">
              ERP Personnel
            </span>
          </div>

          <h2 className="font-display text-[1.7rem] font-semibold tracking-tight text-ink">
            Welcome back
          </h2>
          <p className="mt-1 text-sm text-ink-400">
            Sign in to your ERP Personnel account
          </p>

          <form onSubmit={form.handleSubmit(onSubmit)} className="mt-8 space-y-5">
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-ink">Email</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
                <input
                  {...form.register("email")}
                  type="email"
                  placeholder="name@company.com"
                  className={fieldClass}
                  disabled={isLoading}
                />
              </div>
              {form.formState.errors.email && (
                <p className="text-xs text-danger">
                  {form.formState.errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[13px] font-medium text-ink">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs font-medium text-primary-600 hover:text-primary-700"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
                <input
                  {...form.register("password")}
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  className={fieldClass}
                  disabled={isLoading}
                />
              </div>
              {form.formState.errors.password && (
                <p className="text-xs text-danger">
                  {form.formState.errors.password.message}
                </p>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
                {error}
                <button
                  onClick={clearError}
                  className="ml-2 text-xs font-medium underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            <Button
              type="submit"
              className="h-11 w-full"
              disabled={isLoading || form.formState.isSubmitting}
            >
              {isLoading ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5">
            <button
              onClick={() => navigate("/forgot-password")}
              className="w-fit text-sm font-medium text-ink-500 underline-offset-4 hover:text-ink hover:underline"
            >
              Forgot your password?
            </button>
            <p className="text-xs text-ink-400">
              Need an account? Contact your administrator to receive an
              invitation.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
