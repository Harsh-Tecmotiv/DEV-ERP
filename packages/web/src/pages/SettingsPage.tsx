import { useEffect, useMemo, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeMode, useTheme } from "@/contexts/ThemeContext";
import {
  NotificationPreferences,
  ProfileInfo,
  SystemSetting,
  profileApi,
  settingsApi,
} from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function toast(title: string, description: string, type: "success" | "error" = "success") {
  (window as any).__erpToast?.({ title, description, type });
}

const SETTING_LABELS: Record<string, string> = {
  "organization.timezone": "Time zone (decides what counts as today)",
  "notifications.emailEnabled": "Send notification emails",
  "notifications.pushEnabled": "Send browser notifications",
  "workload.gradeWeights": "Points per difficulty grade",
  "workload.gradeLabels": "Difficulty grade names",
  "workload.thresholds": "Workload limits (points)",
};

const inputClass =
  "flex h-10 w-full rounded-lg border border-slate-300 bg-white px-4 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary-500";

export default function SettingsPage() {
  const { user, changePassword, isLoading, error, clearError } = useAuth();
  const { theme, setTheme } = useTheme();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [profile, setProfile] = useState<ProfileInfo | null>(null);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    email: true,
    inApp: true,
    push: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [settingValues, setSettingValues] = useState<Record<string, unknown>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  const isAdmin = user?.role === "ADMIN";

  useEffect(() => {
    let cancelled = false;
    profileApi
      .get()
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setAvatarUrl(data.avatarUrl ?? "");
        setPreferences({
          email: data.notificationPreferences?.email ?? true,
          inApp: data.notificationPreferences?.inApp ?? true,
          push: data.notificationPreferences?.push ?? true,
        });
      })
      .catch((e) => {
        if (!cancelled) toast("Could not load your profile", e?.message ?? "Reload to try again.", "error");
      });

    if (isAdmin) {
      settingsApi
        .getAll()
        .then((data) => {
          if (cancelled) return;
          setSettings(data.settings);
          setSettingValues(
            Object.fromEntries(data.settings.map((s) => [s.key, s.value])),
          );
        })
        .catch((e) => {
          if (!cancelled) toast("Could not load system settings", e?.message ?? "Reload to try again.", "error");
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const groupedSettings = useMemo(() => {
    const groups = new Map<string, SystemSetting[]>();
    for (const setting of settings) {
      const list = groups.get(setting.category) ?? [];
      list.push(setting);
      groups.set(setting.category, list);
    }
    return [...groups.entries()];
  }, [settings]);

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await changePassword(currentPassword, newPassword);
      toast("Password changed", "Your password has been updated.");
      setCurrentPassword("");
      setNewPassword("");
    } catch {
      // error set by context
    }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await profileApi.update({
        avatarUrl: avatarUrl || null,
        notificationPreferences: preferences,
      });
      setProfile((current) => (current ? { ...current, ...updated } : current));
      toast("Profile saved", "Your profile and preferences were updated.");
    } catch (err: any) {
      toast("Could not save profile", err?.message ?? "Try again.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const saveSettings = async () => {
    const changed = Object.fromEntries(
      Object.entries(settingValues).filter(
        ([key, value]) =>
          JSON.stringify(value) !==
          JSON.stringify(settings.find((s) => s.key === key)?.value),
      ),
    );
    if (Object.keys(changed).length === 0) {
      toast("Nothing to save", "No settings changed.");
      return;
    }
    setSavingSettings(true);
    try {
      const result = await settingsApi.update(changed);
      setSettings(result.settings);
      setSettingValues(
        Object.fromEntries(result.settings.map((s) => [s.key, s.value])),
      );
      toast("Settings saved", `${Object.keys(changed).length} setting(s) updated.`);
    } catch (err: any) {
      toast("Could not save settings", err?.message ?? "Try again.", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const initial = (profile?.email ?? user?.email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-slate-500">Manage your account and preferences.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Email</label>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                {profile?.email ?? user?.email}
              </p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">Role</label>
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm capitalize text-slate-500">
                {profile?.role ?? user?.role}
              </p>
            </div>
            {profile?.employeeProfile ? (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">
                    Employee ID
                  </label>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    {profile.employeeProfile.employeeId}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">
                    Department
                  </label>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    {profile.employeeProfile.department ?? "—"}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">
                    Reporting manager
                  </label>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    {profile.employeeProfile.reportingManager?.email ?? "—"}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">
                    Sub-Admin
                  </label>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                    {profile.employeeProfile.subAdmin?.email ?? "Direct to Admin"}
                  </p>
                </div>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-slate-500">
            Choose your preferred theme across the entire platform.
          </p>
          <div className="grid grid-cols-3 gap-2 sm:max-w-md">
            {(
              [
                { value: "light", label: "Light", icon: Sun },
                { value: "dark", label: "Dark", icon: Moon },
                { value: "system", label: "System", icon: Monitor },
              ] as Array<{ value: ThemeMode; label: string; icon: any }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTheme(opt.value)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "border-primary-600 bg-primary-50 text-primary-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profile Photo</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="Profile"
              className="h-16 w-16 rounded-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-600 text-xl font-semibold text-white">
              {initial}
            </div>
          )}
          <div className="flex-1 space-y-2">
            <label className="text-sm font-medium text-slate-700">
              Image URL
            </label>
            <input
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://example.com/photo.png"
              className={inputClass}
            />
            <p className="text-xs text-slate-400">
              Paste a link to an image. Leave empty to use your initials.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(
            [
              ["inApp", "In-app notifications"],
              ["email", "Email notifications"],
              ["push", "Browser push notifications"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 px-3 py-2"
            >
              <span className="text-sm text-slate-700">{label}</span>
              <input
                type="checkbox"
                checked={preferences[key] !== false}
                onChange={(e) =>
                  setPreferences((current) => ({
                    ...current,
                    [key]: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
              />
            </label>
          ))}
          <Button onClick={() => void saveProfile()} disabled={savingProfile || !profile}>
            {savingProfile ? "Saving…" : "Save profile and preferences"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
              <button
                onClick={clearError}
                className="ml-2 text-xs font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}
          <form onSubmit={handlePassword} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">
                Current password
              </label>
              <input
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                type="password"
                disabled={isLoading}
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700">
                New password
              </label>
              <input
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                type="password"
                disabled={isLoading}
                className={inputClass}
              />
            </div>
            <Button
              type="submit"
              disabled={isLoading || !currentPassword || !newPassword}
            >
              {isLoading ? "Updating…" : "Change password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account Information</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 text-sm text-slate-600 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-400">Status</p>
            <p className="font-medium">
              {profile?.isActive === false ? "Inactive" : "Active"}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Member since</p>
            <p className="font-medium">
              {profile?.createdAt
                ? new Date(profile.createdAt).toLocaleDateString()
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Last login</p>
            <p className="font-medium">
              {profile?.lastLoginAt
                ? new Date(profile.lastLoginAt).toLocaleString()
                : "—"}
            </p>
          </div>
        </CardContent>
      </Card>

      {isAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle>Admin Settings</CardTitle>
            <p className="text-xs text-slate-400">
              Time zone, notifications and workload scoring.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            {groupedSettings.map(([category, items]) => (
              <div key={category} className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-700">
                  {category}
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {items.map((item) => {
                    const value = settingValues[item.key];
                    const label = SETTING_LABELS[item.key] ?? item.key;
                    if (value && typeof value === "object") {
                      const fields = value as Record<string, string | number>;
                      return (
                        <fieldset key={item.key} className="space-y-1">
                          <legend className="text-xs font-medium text-slate-500">{label}</legend>
                          {Object.entries(fields).map(([name, field]) => (
                            <label key={name} className="flex items-center gap-2">
                              <span className="w-20 text-xs text-slate-500">{name}</span>
                              <input
                                type={typeof field === "number" ? "number" : "text"}
                                value={field}
                                onChange={(e) =>
                                  setSettingValues((current) => ({
                                    ...current,
                                    [item.key]: {
                                      ...fields,
                                      [name]:
                                        typeof field === "number"
                                          ? Number(e.target.value)
                                          : e.target.value,
                                    },
                                  }))
                                }
                                className={inputClass}
                              />
                            </label>
                          ))}
                        </fieldset>
                      );
                    }
                    return (
                      <label key={item.key} className="space-y-1">
                        <span className="text-xs font-medium text-slate-500">{label}</span>
                        {typeof value === "boolean" ? (
                          <input
                            type="checkbox"
                            checked={value}
                            onChange={(e) =>
                              setSettingValues((current) => ({
                                ...current,
                                [item.key]: e.target.checked,
                              }))
                            }
                            className="block h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                          />
                        ) : (
                          <input
                            type={typeof value === "number" ? "number" : "text"}
                            value={String(value ?? "")}
                            onChange={(e) =>
                              setSettingValues((current) => ({
                                ...current,
                                [item.key]:
                                  typeof value === "number"
                                    ? Number(e.target.value)
                                    : e.target.value,
                              }))
                            }
                            className={inputClass}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
            <Button onClick={() => void saveSettings()} disabled={savingSettings}>
              {savingSettings ? "Saving…" : "Save admin settings"}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
