import { useState, useEffect, useCallback } from "react";
import { authApi, usersApi } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Check, Copy, Plus, Search, X } from "lucide-react";

export default function UserManagementPage() {
  const { hasRole, user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formEmail, setFormEmail] = useState("");
  const [formRole, setFormRole] = useState<"SUB_ADMIN" | "EMPLOYEE">("EMPLOYEE");
  const [formDepartment, setFormDepartment] = useState("");
  const [formManagerId, setFormManagerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await usersApi.listAll({
        role: roleFilter || undefined,
        isActive: statusFilter ? statusFilter === "active" : undefined,
        search: search || undefined,
      });
      setItems(res.users || []);
    } catch (e: any) {
      setError(e?.message || "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  // Loaded apart from the table: a filtered or searched table hides managers
  const [allManagers, setAllManagers] = useState<any[]>([]);
  useEffect(() => {
    Promise.all(
      (["ADMIN", "SUB_ADMIN"] as const).map((role) =>
        usersApi.listAll({ role, isActive: true }),
      ),
    )
      .then((pages) => setAllManagers(pages.flatMap((p) => p.users || [])))
      .catch((e) => setError(e?.message || "Failed to load managers"));
  }, [items]);
  const managers = allManagers.filter((u) => u.id !== editingId);

  const openCreateModal = () => {
    setEditingId(null);
    setFormEmail("");
    setFormRole("EMPLOYEE");
    setFormDepartment("");
    setFormManagerId("");
    setModalError(null);
    setOpenModal(true);
  };

  const openEditModal = (item: any) => {
    setEditingId(item.id);
    setFormEmail(item.email ?? "");
    setFormRole(item.role === "SUB_ADMIN" ? "SUB_ADMIN" : "EMPLOYEE");
    setFormDepartment(item.employeeProfile?.department ?? "");
    setFormManagerId(item.employeeProfile?.reportingManagerId ?? "");
    setModalError(null);
    setOpenModal(true);
  };

  const handleNewPassword = async (item: any) => {
    const what = item.lastLoginAt ? "Reset the password of" : "Resend the invite to";
    if (!window.confirm(`${what} ${item.email}? They will get a new temporary password.`)) return;
    setError(null);
    try {
      const issued = await authApi.temporaryPassword(item.id);
      setCreatedCredentials({ email: issued.email, password: issued.temporaryPassword });
      setCopiedPassword(false);
    } catch (err: any) {
      setError(err?.message || "Failed to issue a temporary password");
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      if (editingId) {
        const selectedManager = allManagers.find((m) => m.id === formManagerId);
        const subAdminId =
          formRole === "EMPLOYEE" && selectedManager?.role === "SUB_ADMIN"
            ? selectedManager.id
            : null;
        const original = items.find((item) => item.id === editingId);
        // "Default" after having a manager means: report to me, the Admin
        const reportingManagerId =
          formManagerId === "" && original?.employeeProfile?.reportingManagerId
            ? user?.id
            : selectedManager?.id;
        await usersApi.update(editingId, {
          // An Admin's role is not editable here
          ...(original?.role === "ADMIN" ? {} : { role: formRole }),
          department: formDepartment.trim(),
          // Unknown manager (list not loaded): leave the assignment untouched
          ...(reportingManagerId ? { reportingManagerId, subAdminId } : {}),
        });
      } else {
        const invited = await authApi.inviteUser({
          email: formEmail.trim(),
          role: formRole,
          department: formDepartment.trim() || undefined,
          reportingManagerId: formManagerId || undefined,
        });
        if (invited.temporaryPassword) {
          setCreatedCredentials({
            email: invited.email,
            password: invited.temporaryPassword,
          });
          setCopiedPassword(false);
        }
      }
      setOpenModal(false);
      await loadUsers();
    } catch (err: any) {
      setModalError(err?.message || "Failed to save user");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: any) => {
    setTogglingId(item.id);
    setError(null);
    try {
      if (item.isActive) {
        await usersApi.deactivate(item.id);
      } else {
        await usersApi.activate(item.id);
      }
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || "Failed to update user status");
    } finally {
      setTogglingId(null);
    }
  };

  if (!hasRole("ADMIN")) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Denied</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-slate-500">Only Administrators can access user management.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
          <p className="text-slate-500">
            Manage employees, Sub-Admins, and their reporting relationships.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="mr-2 h-4 w-4" /> Create user
        </Button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {createdCredentials ? (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-sm">
            <p className="font-semibold text-emerald-900">
              Sign-in details for {createdCredentials.email}
            </p>
            <p className="font-mono text-xs text-emerald-800">
              Temporary password: {createdCredentials.password}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(createdCredentials.password);
                setCopiedPassword(true);
              }}
            >
              {copiedPassword ? (
                <>
                  <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy password
                </>
              )}
            </Button>
            <button
              type="button"
              aria-label="Dismiss credentials"
              onClick={() => setCreatedCredentials(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="relative w-full md:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search users&hellip;"
                className="flex h-10 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">All roles</option>
              <option value="ADMIN">Admin</option>
              <option value="SUB_ADMIN">Sub-Admin</option>
              <option value="EMPLOYEE">Employee</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {/* Mobile card list */}
          <div className="space-y-3 md:hidden">
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-400">Loading users...</p>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">No users found</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.email}
                      </p>
                      {item.employeeProfile?.department ? (
                        <p className="text-xs text-slate-500">
                          {item.employeeProfile.department}
                        </p>
                      ) : null}
                    </div>
                    <Badge variant={item.isActive ? "success" : "destructive"}>
                      {item.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline">
                      {item.role.charAt(0).toUpperCase() + item.role.slice(1).toLowerCase()}
                    </Badge>
                    {item.role !== "ADMIN" ? (
                      <div className="flex gap-2">
                        {item.isActive && item.id !== user?.id ? (
                          <Button variant="ghost" size="sm" onClick={() => void handleNewPassword(item)}>
                            {item.lastLoginAt ? "Reset password" : "Resend invite"}
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(item)}
                        >
                          Manage
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleActive(item)}
                        >
                          {item.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8">
                      Loading users...
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8">
                      No users found
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium text-slate-900">{item.email}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {item.role.charAt(0).toUpperCase() + item.role.slice(1).toLowerCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={item.isActive ? "success" : "destructive"}
                        >
                          {item.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        {item.role !== "ADMIN" && (
                          <>
                            {item.isActive && item.id !== user?.id ? (
                              <Button variant="ghost" size="sm" onClick={() => void handleNewPassword(item)}>
                                {item.lastLoginAt ? "Reset password" : "Resend invite"}
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(item)}
                            >
                              Manage
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={togglingId === item.id}
                              onClick={() => void handleToggleActive(item)}
                            >
                              {item.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit user modal */}
      <div
        className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-sm ${openModal ? "block" : "hidden"}`}
        onClick={() => !saving && setOpenModal(false)}
      >
        <div
          className="fixed left-[50%] top-[50%] z-50 max-h-[90vh] w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 shadow-xl sm:w-full sm:p-6"
          onClick={(e) => e.stopPropagation()}
        >
          <form onSubmit={handleSaveUser} className="space-y-4">
            <CardHeader className="p-0">
              <CardTitle>{editingId ? "Manage User" : "Invite New User"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-0">
              {modalError ? (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">
                  {modalError}
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingId)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Role
                </label>
                <select
                  value={formRole}
                  onChange={(e) =>
                    setFormRole(e.target.value as "SUB_ADMIN" | "EMPLOYEE")
                  }
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="EMPLOYEE">Employee</option>
                  <option value="SUB_ADMIN">Sub-Admin</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Department (optional)
                </label>
                <input
                  type="text"
                  value={formDepartment}
                  onChange={(e) => setFormDepartment(e.target.value)}
                  placeholder="Engineering"
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reporting Manager
                </label>
                <select
                  value={formManagerId}
                  onChange={(e) => setFormManagerId(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Default (Direct to Admin)</option>
                  {managers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.email} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
            <CardFooter className="flex justify-end gap-2 p-0 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setOpenModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editingId ? "Save changes" : "Invite user"}
              </Button>
            </CardFooter>
          </form>
        </div>
      </div>
    </div>
  );
}
