"use client";

import React, { useState, useEffect } from "react";
import { useCurrentUser } from "@/context/UserContext";
import { useDialog } from "@/context/DialogContext";
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  Lock,
  Mail,
  User,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Search,
  ShieldAlert,
  Calendar,
  X,
  Eye,
  EyeOff,
  UserCheck,
  Pencil,
  Server,
  Plus,
  Network,
  Radio,
  Clock,
  ClipboardList,
  ExternalLink,
} from "lucide-react";
import Link from "next/link";
import {
  DEFAULT_SERVER_OPTIONS,
  DEFAULT_BACKHAUL_OPTIONS,
  DEFAULT_INFRASTRUCTURE_OPTIONS,
  DEFAULT_MEDIA_OPTIONS,
  parseOptionsSettingList,
} from "@/lib/ticketUtils";
import { REQUEST_BARANG_LOGIN_SETTING_KEY } from "@/lib/requestBarangAuth";

interface RequestBarangAccountItem {
  id: string;
  nama: string;
  username: string;
  is_active: boolean;
  created_at: string;
}

export default function UserSettingsPage() {
  const {
    currentUser,
    users,
    roleLevels,
    getRoleDefinition,
    addUser,
    updateUser,
    deleteUser,
    changePassword,
    fetchUsers,
  } = useCurrentUser();
  const { confirm: confirmDialog } = useDialog();

  // Search & Filter (ACTIS Dashboard Accounts)
  const [searchTerm, setSearchTerm] = useState("");

  // Add ACTIS User Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newNama, setNewNama] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("noc_engineer");
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);

  // Edit ACTIS User Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editUserId, setEditUserId] = useState("");
  const [editNama, setEditNama] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState("noc_engineer");
  const [editPassword, setEditPassword] = useState("");
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);

  // Request-Barang Portal Accounts & Controls (Isolated from ACTIS accounts)
  const [rbAccounts, setRbAccounts] = useState<RequestBarangAccountItem[]>([]);
  const [rbLoading, setRbLoading] = useState(false);
  const [rbSearchTerm, setRbSearchTerm] = useState("");
  const [reqBarangLoginRequired, setReqBarangLoginRequired] = useState(true);
  const [reqBarangPolicyLoading, setReqBarangPolicyLoading] = useState(false);
  const [reqBarangPolicySuccess, setReqBarangPolicySuccess] = useState<string | null>(null);
  const [reqBarangPolicyError, setReqBarangPolicyError] = useState<string | null>(null);
  const [togglingRbAccountId, setTogglingRbAccountId] = useState<string | null>(null);

  // Add /request-barang Account Modal
  const [isRbAddOpen, setIsRbAddOpen] = useState(false);
  const [rbAddNama, setRbAddNama] = useState("");
  const [rbAddUsername, setRbAddUsername] = useState("");
  const [rbAddPassword, setRbAddPassword] = useState("");
  const [rbAddActive, setRbAddActive] = useState(true);
  const [rbAddLoading, setRbAddLoading] = useState(false);
  const [rbAddError, setRbAddError] = useState<string | null>(null);
  const [rbAddSuccess, setRbAddSuccess] = useState<string | null>(null);

  // Edit /request-barang Account Modal
  const [isRbEditOpen, setIsRbEditOpen] = useState(false);
  const [rbEditId, setRbEditId] = useState("");
  const [rbEditNama, setRbEditNama] = useState("");
  const [rbEditUsername, setRbEditUsername] = useState("");
  const [rbEditPassword, setRbEditPassword] = useState("");
  const [rbEditActive, setRbEditActive] = useState(true);
  const [rbEditLoading, setRbEditLoading] = useState(false);
  const [rbEditError, setRbEditError] = useState<string | null>(null);
  const [rbEditSuccess, setRbEditSuccess] = useState<string | null>(null);

  // Delete /request-barang Account Modal
  const [rbDeleteTarget, setRbDeleteTarget] = useState<RequestBarangAccountItem | null>(null);
  const [rbDeleteLoading, setRbDeleteLoading] = useState(false);
  const [rbDeleteError, setRbDeleteError] = useState<string | null>(null);

  // Delete User Confirmation State
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Change Password State
  const [oldPassword, setOldPassword] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [passLoading, setPassLoading] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const isAdmin = currentUser?.role === "admin";

  const fetchRbAccounts = React.useCallback(async () => {
    if (!isAdmin) return;
    setRbLoading(true);
    try {
      const res = await fetch("/api/request-barang/accounts", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setRbAccounts(json.data);
      }
    } catch (err) {
      console.error("Failed loading /request-barang accounts:", err);
    } finally {
      setRbLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      fetchRbAccounts();
    }
  }, [isAdmin, fetchRbAccounts]);

  // Server Management State (Admin only)
  const [serverList, setServerList] = useState<string[]>(DEFAULT_SERVER_OPTIONS);
  const [newServerName, setNewServerName] = useState("");
  const [serverSuccess, setServerSuccess] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    const loadServerSettings = async () => {
      try {
        const saved = localStorage.getItem("actis_server_options");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setServerList(Array.from(new Set([...DEFAULT_SERVER_OPTIONS, ...parsed])));
          }
        }
        const res = await fetch("/api/settings");
        const json = await res.json();
        if (json.success && json.data?.server_options) {
          const remoteList = JSON.parse(json.data.server_options);
          if (Array.isArray(remoteList)) {
            setServerList((prev) => Array.from(new Set([...prev, ...remoteList])));
          }
        }
      } catch (e) {
        console.error("Failed to load server options:", e);
      }
    };
    loadServerSettings();
  }, []);

  // Infrastructure Management State (Admin only)
  const [infraList, setInfraList] = useState<string[]>(DEFAULT_INFRASTRUCTURE_OPTIONS);
  const [newInfraName, setNewInfraName] = useState("");
  const [infraSuccess, setInfraSuccess] = useState<string | null>(null);
  const [infraError, setInfraError] = useState<string | null>(null);

  useEffect(() => {
    const loadInfraSettings = async () => {
      try {
        const saved = localStorage.getItem("actis_infrastructure_options");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setInfraList(Array.from(new Set([...DEFAULT_INFRASTRUCTURE_OPTIONS, ...parsed])));
          }
        }
        const res = await fetch("/api/settings");
        const json = await res.json();
        if (json.success && json.data?.infrastructure_options) {
          const remoteList = JSON.parse(json.data.infrastructure_options);
          if (Array.isArray(remoteList)) {
            setInfraList((prev) => Array.from(new Set([...prev, ...remoteList])));
          }
        }
      } catch (e) {
        console.error("Failed to load infrastructure options:", e);
      }
    };
    loadInfraSettings();
  }, []);

  const handleAdminAddInfra = async (e: React.FormEvent) => {
    e.preventDefault();
    setInfraError(null);
    setInfraSuccess(null);
    const trimmed = newInfraName.trim();
    if (!trimmed) {
      setInfraError("Nama infrastruktur tidak boleh kosong.");
      return;
    }
    if (infraList.includes(trimmed)) {
      setInfraError(`Infrastruktur '${trimmed}' sudah ada dalam daftar.`);
      return;
    }
    const updated = [...infraList, trimmed];
    setInfraList(updated);
    setNewInfraName("");
    try {
      localStorage.setItem("actis_infrastructure_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "infrastructure_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setInfraError(data.error || "Gagal menyimpan infrastruktur.");
      } else {
        setInfraSuccess(`Infrastruktur '${trimmed}' berhasil ditambahkan ke pilihan.`);
        setTimeout(() => setInfraSuccess(null), 2500);
      }
    } catch (err: any) {
      setInfraError(err.message || "Gagal menyimpan infrastruktur.");
    }
  };

  const handleAdminDeleteInfra = async (infraToDelete: string) => {
    const updated = infraList.filter((i) => i !== infraToDelete);
    setInfraList(updated);
    try {
      localStorage.setItem("actis_infrastructure_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "infrastructure_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setInfraError(data.error || "Gagal menghapus infrastruktur.");
      } else {
        setInfraSuccess(`Infrastruktur '${infraToDelete}' berhasil dihapus.`);
        setTimeout(() => setInfraSuccess(null), 2500);
      }
    } catch (err: any) {
      setInfraError(err.message || "Gagal menghapus infrastruktur.");
    }
  };

  // Media Koneksi Management State (Admin only)
  const [mediaList, setMediaList] = useState<string[]>(DEFAULT_MEDIA_OPTIONS);
  const [newMediaName, setNewMediaName] = useState("");
  const [mediaSuccess, setMediaSuccess] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    const loadMediaSettings = async () => {
      try {
        const saved = localStorage.getItem("actis_media_options");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMediaList(Array.from(new Set([...DEFAULT_MEDIA_OPTIONS, ...parsed])));
          }
        }
        const res = await fetch("/api/settings");
        const json = await res.json();
        if (json.success && json.data?.media_options) {
          const remoteList = JSON.parse(json.data.media_options);
          if (Array.isArray(remoteList)) {
            setMediaList((prev) => Array.from(new Set([...prev, ...remoteList])));
          }
        }
      } catch (e) {
        console.error("Failed to load media options:", e);
      }
    };
    loadMediaSettings();
  }, []);

  // Backhaul Management State (Admin only)
  const [backhaulList, setBackhaulList] = useState<string[]>(DEFAULT_BACKHAUL_OPTIONS);
  const [newBackhaulName, setNewBackhaulName] = useState("");
  const [backhaulSuccess, setBackhaulSuccess] = useState<string | null>(null);
  const [backhaulError, setBackhaulError] = useState<string | null>(null);

  useEffect(() => {
    const loadBackhaulSettings = async () => {
      try {
        const saved = localStorage.getItem("actis_backhaul_options");
        if (saved !== null) {
          setBackhaulList(parseOptionsSettingList(saved, DEFAULT_BACKHAUL_OPTIONS));
        }
        const res = await fetch("/api/settings");
        const json = await res.json();
        if (json.success && json.data?.backhaul_options !== undefined) {
          const remoteList = parseOptionsSettingList(
            json.data.backhaul_options,
            DEFAULT_BACKHAUL_OPTIONS
          );
          setBackhaulList(remoteList);
          localStorage.setItem("actis_backhaul_options", JSON.stringify(remoteList));
        }
      } catch (e) {
        console.error("Failed to load backhaul options:", e);
      }
    };
    loadBackhaulSettings();
  }, []);

  const handleAdminAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setMediaError(null);
    setMediaSuccess(null);
    const trimmed = newMediaName.trim();
    if (!trimmed) {
      setMediaError("Nama media koneksi tidak boleh kosong.");
      return;
    }
    if (mediaList.includes(trimmed)) {
      setMediaError(`Media koneksi '${trimmed}' sudah ada dalam daftar.`);
      return;
    }
    const updated = [...mediaList, trimmed];
    setMediaList(updated);
    setNewMediaName("");
    try {
      localStorage.setItem("actis_media_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "media_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setMediaError(data.error || "Gagal menyimpan media koneksi.");
      } else {
        setMediaSuccess(`Media koneksi '${trimmed}' berhasil ditambahkan ke pilihan.`);
        setTimeout(() => setMediaSuccess(null), 2500);
      }
    } catch (err: any) {
      setMediaError(err.message || "Gagal menyimpan media koneksi.");
    }
  };

  const handleAdminDeleteMedia = async (mediaToDelete: string) => {
    const updated = mediaList.filter((m) => m !== mediaToDelete);
    setMediaList(updated);
    try {
      localStorage.setItem("actis_media_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "media_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setMediaError(data.error || "Gagal menghapus media koneksi.");
      } else {
        setMediaSuccess(`Media koneksi '${mediaToDelete}' berhasil dihapus.`);
        setTimeout(() => setMediaSuccess(null), 2500);
      }
    } catch (err: any) {
      setMediaError(err.message || "Gagal menghapus media koneksi.");
    }
  };

  const handleAdminAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setServerSuccess(null);
    const trimmed = newServerName.trim();
    if (!trimmed) {
      setServerError("Nama server tidak boleh kosong.");
      return;
    }
    if (serverList.includes(trimmed)) {
      setServerError(`Server '${trimmed}' sudah ada dalam daftar.`);
      return;
    }
    const updated = [...serverList, trimmed];
    setServerList(updated);
    setNewServerName("");
    try {
      localStorage.setItem("actis_server_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "server_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setServerError(data.error || "Gagal menyimpan server.");
      } else {
        setServerSuccess(`Server '${trimmed}' berhasil ditambahkan ke pilihan.`);
        setTimeout(() => setServerSuccess(null), 2500);
      }
    } catch (err: any) {
      setServerError(err.message || "Gagal menyimpan server.");
    }
  };

  const handleAdminDeleteServer = async (serverToDelete: string) => {
    const updated = serverList.filter((s) => s !== serverToDelete);
    setServerList(updated);
    try {
      localStorage.setItem("actis_server_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "server_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setServerError(data.error || "Gagal menghapus server.");
      } else {
        setServerSuccess(`Server '${serverToDelete}' berhasil dihapus.`);
        setTimeout(() => setServerSuccess(null), 2500);
      }
    } catch (err: any) {
      setServerError(err.message || "Gagal menghapus server.");
    }
  };

  const handleAdminAddBackhaul = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackhaulError(null);
    setBackhaulSuccess(null);
    const trimmed = newBackhaulName.trim();
    if (!trimmed) {
      setBackhaulError("Nama backhaul tidak boleh kosong.");
      return;
    }
    if (backhaulList.includes(trimmed)) {
      setBackhaulError(`Backhaul '${trimmed}' sudah ada dalam daftar.`);
      return;
    }
    const updated = [...backhaulList, trimmed];
    setBackhaulList(updated);
    setNewBackhaulName("");
    try {
      localStorage.setItem("actis_backhaul_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "backhaul_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBackhaulError(data.error || "Gagal menyimpan pilihan backhaul.");
      } else {
        setBackhaulSuccess(`Backhaul '${trimmed}' berhasil ditambahkan ke pilihan.`);
        setTimeout(() => setBackhaulSuccess(null), 2500);
      }
    } catch (err: any) {
      setBackhaulError(err.message || "Gagal menyimpan pilihan backhaul.");
    }
  };

  const handleAdminDeleteBackhaul = async (backhaulToDelete: string) => {
    const updated = backhaulList.filter((b) => b !== backhaulToDelete);
    setBackhaulList(updated);
    try {
      localStorage.setItem("actis_backhaul_options", JSON.stringify(updated));
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "backhaul_options",
          value: JSON.stringify(updated),
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBackhaulError(data.error || "Gagal menghapus pilihan backhaul.");
      } else {
        setBackhaulSuccess(`Backhaul '${backhaulToDelete}' berhasil dihapus.`);
        setTimeout(() => setBackhaulSuccess(null), 2500);
      }
    } catch (err: any) {
      setBackhaulError(err.message || "Gagal menghapus pilihan backhaul.");
    }
  };

  // Session Idle Timeout Settings (Admin Only)
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState<string>("15");
  const [timeoutLoading, setTimeoutLoading] = useState(false);
  const [timeoutSuccess, setTimeoutSuccess] = useState<string | null>(null);
  const [timeoutError, setTimeoutError] = useState<string | null>(null);

  useEffect(() => {
    const loadSessionSettings = async () => {
      try {
        const saved = localStorage.getItem("actis_session_idle_timeout");
        if (saved) setIdleTimeoutMinutes(saved);

        const res = await fetch("/api/settings");
        const json = await res.json();
        if (json.success && json.data?.session_idle_timeout_minutes !== undefined) {
          setIdleTimeoutMinutes(String(json.data.session_idle_timeout_minutes));
          localStorage.setItem("actis_session_idle_timeout", String(json.data.session_idle_timeout_minutes));
        }
        if (json.success && json.data?.[REQUEST_BARANG_LOGIN_SETTING_KEY] !== undefined) {
          setReqBarangLoginRequired(
            String(json.data[REQUEST_BARANG_LOGIN_SETTING_KEY]).trim().toLowerCase() !== "false"
          );
        }
      } catch (err) {
        console.error("Failed to load session timeout setting", err);
      }
    };
    loadSessionSettings();
  }, []);

  const handleSaveReqBarangPolicy = async (nextRequired: boolean) => {
    setReqBarangPolicyLoading(true);
    setReqBarangPolicyError(null);
    setReqBarangPolicySuccess(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: REQUEST_BARANG_LOGIN_SETTING_KEY,
          value: nextRequired ? "true" : "false",
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setReqBarangPolicyError(data.error || "Gagal menyimpan kebijakan login /request-barang.");
      } else {
        setReqBarangLoginRequired(nextRequired);
        setReqBarangPolicySuccess(
          nextRequired
            ? "Login Wajib untuk Web /request-barang AKTIF. Hanya akun berizin di bawah yang dapat masuk."
            : "Login untuk Web /request-barang dinonaktifkan (mode formulir terbuka)."
        );
        setTimeout(() => setReqBarangPolicySuccess(null), 3500);
      }
    } catch (err: any) {
      setReqBarangPolicyError(err?.message || "Gagal menyimpan pengaturan /request-barang.");
    } finally {
      setReqBarangPolicyLoading(false);
    }
  };

  const handleToggleRbAccountStatus = async (account: RequestBarangAccountItem) => {
    if (!isAdmin || togglingRbAccountId) return;
    const nextActive = !account.is_active;
    setTogglingRbAccountId(account.id);
    setReqBarangPolicyError(null);
    try {
      const res = await fetch(`/api/request-barang/accounts/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        await fetchRbAccounts();
      } else {
        setReqBarangPolicyError(json.error || "Gagal mengubah status akun /request-barang.");
      }
    } catch (err: any) {
      setReqBarangPolicyError(err?.message || "Gagal menghubungi server saat mengubah status akun.");
    } finally {
      setTogglingRbAccountId(null);
    }
  };

  const handleOpenAddModal = () => {
    setAddError(null);
    setAddSuccess(null);
    setNewNama("");
    setNewEmail("");
    setNewPassword("");
    setNewRole("noc_engineer");
    setIsAddModalOpen(true);
  };

  const handleOpenRbAddModal = () => {
    setRbAddError(null);
    setRbAddSuccess(null);
    setRbAddNama("");
    setRbAddUsername("");
    setRbAddPassword("");
    setRbAddActive(true);
    setIsRbAddOpen(true);
  };

  const handleAddRbAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setRbAddError(null);
    setRbAddSuccess(null);

    const cleanUsername = rbAddUsername.trim().toLowerCase();
    if (!rbAddNama.trim() || !cleanUsername || !rbAddPassword) {
      setRbAddError("Nama lengkap, username, dan password wajib diisi.");
      return;
    }
    if (rbAddPassword.length < 8) {
      setRbAddError("Password minimal 8 karakter.");
      return;
    }

    setRbAddLoading(true);
    try {
      const res = await fetch("/api/request-barang/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: rbAddNama.trim(),
          username: cleanUsername,
          password: rbAddPassword,
          is_active: rbAddActive,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRbAddError(json.error || "Gagal menambahkan akun /request-barang.");
      } else {
        setRbAddSuccess(`Akun @${cleanUsername} berhasil ditambahkan.`);
        await fetchRbAccounts();
        setTimeout(() => {
          setIsRbAddOpen(false);
          setRbAddSuccess(null);
        }, 1000);
      }
    } catch (err: any) {
      setRbAddError(err?.message || "Gagal menghubungi server.");
    } finally {
      setRbAddLoading(false);
    }
  };

  const handleOpenRbEdit = (acc: RequestBarangAccountItem) => {
    setRbEditId(acc.id);
    setRbEditNama(acc.nama);
    setRbEditUsername(acc.username);
    setRbEditPassword("");
    setRbEditActive(acc.is_active);
    setRbEditError(null);
    setRbEditSuccess(null);
    setIsRbEditOpen(true);
  };

  const handleSaveRbEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRbEditError(null);
    setRbEditSuccess(null);

    const cleanUsername = rbEditUsername.trim().toLowerCase();
    if (!rbEditNama.trim() || !cleanUsername) {
      setRbEditError("Nama lengkap dan username wajib diisi.");
      return;
    }
    if (rbEditPassword && rbEditPassword.length < 8) {
      setRbEditError("Password baru minimal 8 karakter (atau kosongkan jika tidak diubah).");
      return;
    }

    setRbEditLoading(true);
    try {
      const res = await fetch(`/api/request-barang/accounts/${rbEditId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama: rbEditNama.trim(),
          username: cleanUsername,
          password: rbEditPassword || undefined,
          is_active: rbEditActive,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRbEditError(json.error || "Gagal memperbarui akun /request-barang.");
      } else {
        setRbEditSuccess(`Akun @${cleanUsername} berhasil diperbarui.`);
        await fetchRbAccounts();
        setTimeout(() => {
          setIsRbEditOpen(false);
          setRbEditSuccess(null);
        }, 900);
      }
    } catch (err: any) {
      setRbEditError(err?.message || "Gagal menghubungi server.");
    } finally {
      setRbEditLoading(false);
    }
  };

  const handleDeleteRbAccount = async () => {
    if (!rbDeleteTarget) return;
    setRbDeleteError(null);
    setRbDeleteLoading(true);
    try {
      const res = await fetch(`/api/request-barang/accounts/${rbDeleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRbDeleteError(json.error || "Gagal menghapus akun /request-barang.");
      } else {
        setRbDeleteTarget(null);
        await fetchRbAccounts();
      }
    } catch (err: any) {
      setRbDeleteError(err?.message || "Gagal menghapus akun.");
    } finally {
      setRbDeleteLoading(false);
    }
  };

  const handleSaveIdleTimeout = async (e: React.FormEvent) => {
    e.preventDefault();
    setTimeoutLoading(true);
    setTimeoutError(null);
    setTimeoutSuccess(null);

    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "session_idle_timeout_minutes",
          value: idleTimeoutMinutes,
          actorRole: currentUser?.role,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTimeoutError(data.error || "Gagal menyimpan batas waktu sesi.");
      } else {
        localStorage.setItem("actis_session_idle_timeout", idleTimeoutMinutes);
        window.dispatchEvent(new Event("actis_session_timeout_updated"));
        setTimeoutSuccess("Pengaturan batas waktu sesi tidak aktif berhasil diperbarui!");
        setTimeout(() => setTimeoutSuccess(null), 3000);
      }
    } catch (err: any) {
      setTimeoutError(err.message || "Gagal menyimpan batas waktu sesi.");
    } finally {
      setTimeoutLoading(false);
    }
  };

  const getRoleLabel = (role: string) => {
    const customDef = getRoleDefinition(role);
    if (customDef) return customDef.label;
    switch (role) {
      case "admin":
        return "Administrator";
      case "noc_engineer":
        return "NOC Engineer";
      case "field_engineer":
        return "Field Engineer";
      case "sales_corporate":
        return "Sales Corporate";
      case "warehouse_admin":
        return "Admin Gudang";
      default:
        return role;
    }
  };

  const getRoleBadge = (role: string) => {
    const customDef = getRoleDefinition(role);
    if (customDef && !customDef.isDefault) return customDef.badgeClass;
    switch (role) {
      case "admin":
        return "bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800";
      case "noc_engineer":
        return "bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800";
      case "field_engineer":
        return "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800";
      case "sales_corporate":
        return "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
      case "warehouse_admin":
        return "bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800";
      default:
        return "bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800";
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    setAddSuccess(null);

    if (!newNama.trim() || !newEmail.trim() || !newPassword) {
      setAddError("Nama lengkap, email kantor, dan password wajib diisi.");
      return;
    }

    if (newPassword.length < 8) {
      setAddError("Password baru minimal 8 karakter.");
      return;
    }

    setAddLoading(true);
    const res = await addUser({
      nama: newNama.trim(),
      email: newEmail.trim(),
      password: newPassword,
      role: newRole,
    });
    setAddLoading(false);

    if (!res.success) {
      setAddError(res.error || "Gagal menambah user.");
    } else {
      setAddSuccess(`Akun ACTIS '${newNama}' berhasil ditambahkan.`);
      setNewNama("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("noc_engineer");
      setTimeout(() => {
        setIsAddModalOpen(false);
        setAddSuccess(null);
      }, 1200);
    }
  };

  const handleOpenEdit = (user: any) => {
    setEditUserId(user.id);
    setEditNama(user.nama);
    setEditEmail(user.email || "");
    setEditRole(user.role);
    setEditPassword("");
    setEditError(null);
    setEditSuccess(null);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setEditSuccess(null);

    if (!editNama.trim() || !editEmail.trim()) {
      setEditError("Nama lengkap dan email kantor wajib diisi.");
      return;
    }

    if (editPassword && editPassword.length < 8) {
      setEditError("Password baru minimal 8 karakter (atau kosongkan jika tidak diubah).");
      return;
    }

    setEditLoading(true);
    const res = await updateUser(editUserId, {
      nama: editNama.trim(),
      email: editEmail.trim(),
      role: editRole,
      password: editPassword || undefined,
    });
    setEditLoading(false);

    if (!res.success) {
      setEditError(res.error || "Gagal memperbarui data pengguna.");
    } else {
      setEditSuccess(`Data pengguna '${editNama}' berhasil diperbarui.`);
      setTimeout(() => {
        setIsEditModalOpen(false);
        setEditSuccess(null);
      }, 1000);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleteLoading(true);

    const res = await deleteUser(deleteTarget.id);
    setDeleteLoading(false);

    if (!res.success) {
      setDeleteError(res.error || "Gagal menghapus user.");
    } else {
      setDeleteTarget(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(null);
    setPassSuccess(null);

    if (!oldPassword || !newPass || !confirmPass) {
      setPassError("Semua field password wajib diisi.");
      return;
    }

    if (newPass.length < 6) {
      setPassError("Password baru minimal 6 karakter.");
      return;
    }

    if (newPass !== confirmPass) {
      setPassError("Konfirmasi password baru tidak cocok.");
      return;
    }

    setPassLoading(true);
    const res = await changePassword(oldPassword, newPass);
    setPassLoading(false);

    if (!res.success) {
      setPassError(res.error || "Gagal mengubah password.");
    } else {
      setPassSuccess(res.message || "Password berhasil diperbarui!");
      setOldPassword("");
      setNewPass("");
      setConfirmPass("");
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchTerm.toLowerCase();
    return (
      u.nama.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const filteredRbAccounts = rbAccounts.filter((acc) => {
    const q = rbSearchTerm.toLowerCase();
    return acc.nama.toLowerCase().includes(q) || acc.username.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-bold text-blue-600 uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>PENGATURAN KEAMANAN & AKSES</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Pengaturan User Akses
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manajemen terpisah akun login <strong>actis.jembatandata.com</strong> dan akun login portal <strong>/request-barang</strong>.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings/access-levels"
              className="inline-flex items-center justify-center px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-2xs transition"
            >
              <Lock className="w-4 h-4 mr-1.5 text-blue-600" />
              Level Akses Menu
            </Link>
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-md shadow-blue-500/25 transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4 mr-2" />
              + Tambah Akun ACTIS
            </button>
          </div>
        )}
      </div>

      {/* User Identity Banner */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-xl font-black shadow-md shadow-blue-500/25">
            {currentUser?.nama?.charAt(0) || "U"}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-bold text-slate-900">{currentUser?.nama}</h2>
              <span
                className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${getRoleBadge(
                  currentUser?.role || ""
                )}`}
              >
                {getRoleLabel(currentUser?.role || "")}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{currentUser?.email}</p>
          </div>
        </div>

        {/* Role Privileges Notice */}
        <div className="max-w-md bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs">
          {isAdmin ? (
            <div className="flex items-start space-x-2 text-purple-900">
              <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Akses Administrator Aktif</p>
                <p className="text-[11px] text-purple-700 mt-0.5">
                  Anda memiliki otoritas penuh untuk <strong>menambah</strong>, <strong>mengedit</strong>, dan <strong>menghapus</strong> pengguna serta mengelola akun.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start space-x-2 text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Akses Terbatas ({getRoleLabel(currentUser?.role || "")})</p>
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Hanya Administrator yang dapat menambah, mengedit, dan menghapus user. Anda hanya diizinkan untuk <strong>mengganti password</strong> akun Anda.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ADMIN ONLY SECTION: Separated ACTIS Accounts Card & /request-barang Accounts Card */}
      {isAdmin ? (
        <div className="space-y-6">
          {/* CARD 1: AKUN LOGIN DASHBOARD ACTIS (actis.jembatandata.com) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <span>Akun Login Dashboard ACTIS</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    actis.jembatandata.com
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {filteredUsers.length} Akun
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akun staf internal untuk login ke dashboard utama ACTIS menggunakan <strong>Email Kantor &amp; Password</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Search className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama, email, role..."
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleOpenAddModal}
                  className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition cursor-pointer shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                  + Tambah Akun ACTIS
                </button>
              </div>
            </div>

            {/* ACTIS Users Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                  <tr>
                    <th className="px-5 py-3.5">Nama &amp; Pengguna</th>
                    <th className="px-5 py-3.5">Email Kantor</th>
                    <th className="px-5 py-3.5">Level Akses (Role)</th>
                    <th className="px-5 py-3.5">Hak Akses Sistem</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const isUserAdmin = u.role === "admin";
                    const isWarehouseAdmin = u.role === "warehouse_admin";
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/60 transition">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center space-x-3">
                            <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center font-bold text-xs text-slate-700">
                              {u.nama.charAt(0)}
                            </div>
                            <div>
                              <span className="font-bold text-slate-900 block">{u.nama}</span>
                              {isSelf && (
                                <span className="text-[10px] font-extrabold text-blue-600">
                                  (Akun Anda Saat Ini)
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-3.5 font-medium text-slate-600">
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                            <Mail className="w-3.5 h-3.5 text-slate-400" />
                            <span>{u.email}</span>
                          </span>
                        </td>

                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${getRoleBadge(
                              u.role
                            )}`}
                          >
                            {getRoleLabel(u.role)}
                          </span>
                        </td>

                        <td className="px-5 py-3.5">
                          {isUserAdmin ? (
                            <span className="inline-flex items-center text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-500" />
                              Penuh (Tambah, Edit &amp; Hapus)
                            </span>
                          ) : isWarehouseAdmin ? (
                            <span className="inline-flex items-center text-[11px] font-semibold text-indigo-700">
                              <UserCheck className="w-3.5 h-3.5 mr-1 text-indigo-500" />
                              Manajemen Inventory
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[11px] font-semibold text-slate-400">
                              <Lock className="w-3.5 h-3.5 mr-1 text-slate-400" />
                              Hanya Ganti Password
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(u)}
                              className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition cursor-pointer"
                              title="Edit Akun ACTIS"
                            >
                              <Pencil className="w-3.5 h-3.5 mr-1" />
                              Edit
                            </button>

                            {isSelf ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-400 border border-slate-200">
                                (Anda)
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget(u);
                                }}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
                                title="Hapus Akun ACTIS"
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Hapus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                        Tidak ada akun ACTIS yang cocok dengan pencarian "{searchTerm}".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* CARD 2: AKUN LOGIN WEB FORM REQUEST BARANG (actis.jembatandata.com/request-barang) */}
          <div className="bg-white rounded-2xl border border-sky-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-sky-100 bg-sky-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-sky-600" />
                  <span>Akun Login Web Request Barang</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-sky-700 border border-sky-200">
                    /request-barang
                  </span>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                      reqBarangLoginRequired
                        ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                        : "bg-amber-100 text-amber-800 border-amber-200"
                    }`}
                  >
                    {reqBarangLoginRequired ? "Wajib Login Aktif" : "Mode Tanpa Login"}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                    {rbAccounts.length} Akun
                  </span>
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                  Akun login terpisah khusus untuk portal{" "}
                  <Link
                    href="/request-barang"
                    target="_blank"
                    className="inline-flex items-center gap-0.5 font-bold text-sky-700 hover:underline"
                  >
                    <span>actis.jembatandata.com/request-barang</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>{" "}
                  menggunakan <strong>Username &amp; Password</strong> (terpisah penuh dari akun ACTIS di atas).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="relative w-full sm:w-52">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Search className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="text"
                    value={rbSearchTerm}
                    onChange={(e) => setRbSearchTerm(e.target.value)}
                    placeholder="Cari nama atau username..."
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-sky-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-600 transition"
                  />
                </div>
                <button
                  type="button"
                  disabled={reqBarangPolicyLoading}
                  onClick={() => handleSaveReqBarangPolicy(!reqBarangLoginRequired)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                    reqBarangLoginRequired
                      ? "bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      : "bg-amber-600 border-amber-600 text-white hover:bg-amber-700"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {reqBarangPolicyLoading
                      ? "Menyimpan..."
                      : reqBarangLoginRequired
                        ? "Wajib Login: ON"
                        : "Wajib Login: OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenRbAddModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>+ Tambah Akun /request-barang</span>
                </button>
              </div>
            </div>

            {reqBarangPolicyError && (
              <div className="mx-4 mt-4 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{reqBarangPolicyError}</span>
              </div>
            )}

            {reqBarangPolicySuccess && (
              <div className="mx-4 mt-4 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{reqBarangPolicySuccess}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
                  <tr>
                    <th className="px-5 py-3.5">Nama Lengkap</th>
                    <th className="px-5 py-3.5">Username Login</th>
                    <th className="px-5 py-3.5">Status Akun</th>
                    <th className="px-5 py-3.5">Dibuat</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rbLoading && rbAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                        Memuat daftar akun portal /request-barang...
                      </td>
                    </tr>
                  ) : (
                    filteredRbAccounts.map((acc) => {
                      const isToggling = togglingRbAccountId === acc.id;
                      return (
                        <tr key={acc.id} className="hover:bg-sky-50/30 transition">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center space-x-3">
                              <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-xs">
                                {acc.nama.charAt(0).toUpperCase()}
                              </div>
                              <span className="font-bold text-slate-900">{acc.nama}</span>
                            </div>
                          </td>

                          <td className="px-5 py-3.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 font-mono text-xs font-bold">
                              <User className="w-3 h-3 text-slate-500" />
                              @{acc.username}
                            </span>
                          </td>

                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => handleToggleRbAccountStatus(acc)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                acc.is_active
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                  : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                              }`}
                              title={
                                acc.is_active
                                  ? "Klik untuk menonaktifkan akun ini"
                                  : "Klik untuk mengaktifkan kembali akun ini"
                              }
                            >
                              {acc.is_active ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>{isToggling ? "..." : "Aktif"}</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                                  <span>{isToggling ? "..." : "Nonaktif"}</span>
                                </>
                              )}
                            </button>
                          </td>

                          <td className="px-5 py-3.5 text-slate-500">
                            <span className="inline-flex items-center gap-1 text-[11px]">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              {new Date(acc.created_at).toLocaleDateString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenRbEdit(acc)}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition cursor-pointer"
                                title="Edit Akun /request-barang"
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRbDeleteError(null);
                                  setRbDeleteTarget(acc);
                                }}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
                                title="Hapus Akun /request-barang"
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}

                  {!rbLoading && filteredRbAccounts.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                        {rbAccounts.length === 0
                          ? "Belum ada akun Web /request-barang. Klik + Tambah Akun /request-barang untuk membuat akun login portal request barang."
                          : `Tidak ada akun /request-barang yang cocok dengan pencarian "${rbSearchTerm}".`}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* CARD 3: SERVER, INFRASTRUKTUR, MEDIA KONEKSI & SESSION TIMEOUT */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Server Management Section (Admin Only) */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Server className="w-4 h-4 text-blue-600" />
                  <span>Manajemen Pilihan Server / BRAS Aggregator</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                    {serverList.length} Server
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Daftar server yang muncul pada pilihan registrasi POP Site dan Enterprise Dedicated.
                </p>
              </div>

              {/* Add server inline form */}
              <form onSubmit={handleAdminAddServer} className="flex items-center space-x-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="Nama server / lokasi baru..."
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 transition flex-1 sm:w-64"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </form>
            </div>

            {serverError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            {serverSuccess && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{serverSuccess}</span>
              </div>
            )}

            {/* Server Chips List with Delete Buttons */}
            <div className="flex flex-wrap gap-2">
              {serverList.map((srv) => (
                <div
                  key={srv}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs group hover:border-slate-300 transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  <span>{srv}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog(`Hapus server "${srv}" dari daftar pilihan?`)) {
                        handleAdminDeleteServer(srv);
                      }
                    }}
                    className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer ml-1"
                    title={`Hapus server ${srv}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Infrastructure Management Section (Admin Only) */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-emerald-50/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Network className="w-4 h-4 text-emerald-600" />
                  <span>Manajemen Pilihan Infrastruktur</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                    {infraList.length} Infrastruktur
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Daftar pilihan infrastruktur pada registrasi POP Site (JDP, Mitra, Metronexia, Metro-E, dll).
                </p>
              </div>

              {/* Add infrastructure inline form */}
              <form onSubmit={handleAdminAddInfra} className="flex items-center space-x-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={newInfraName}
                  onChange={(e) => setNewInfraName(e.target.value)}
                  placeholder="Nama infrastruktur baru..."
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 transition flex-1 sm:w-64"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </form>
            </div>

            {infraError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{infraError}</span>
              </div>
            )}

            {infraSuccess && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{infraSuccess}</span>
              </div>
            )}

            {/* Infrastructure Chips List with Delete Buttons */}
            <div className="flex flex-wrap gap-2">
              {infraList.map((infra) => (
                <div
                  key={infra}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs group hover:border-slate-300 transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{infra}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog(`Hapus infrastruktur "${infra}" dari daftar pilihan?`)) {
                        handleAdminDeleteInfra(infra);
                      }
                    }}
                    className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer ml-1"
                    title={`Hapus infrastruktur ${infra}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Backhaul (Khusus Metronexia) Management Section (Admin Only) */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-violet-50/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Server className="w-4 h-4 text-violet-600" />
                  <span>Manajemen Pilihan Backhaul (Metronexia)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
                    {backhaulList.length} Backhaul
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Daftar pilihan Backhaul yang muncul saat memilih infrastruktur METRONEXIA pada formulir tiket.
                </p>
              </div>

              <form onSubmit={handleAdminAddBackhaul} className="flex items-center space-x-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={newBackhaulName}
                  onChange={(e) => setNewBackhaulName(e.target.value)}
                  placeholder="Nama backhaul baru..."
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-violet-600 transition flex-1 sm:w-64"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </form>
            </div>

            {backhaulError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{backhaulError}</span>
              </div>
            )}

            {backhaulSuccess && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{backhaulSuccess}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {backhaulList.map((bh) => (
                <div
                  key={bh}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs group hover:border-slate-300 transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                  <span>{bh}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog(`Hapus backhaul "${bh}" dari daftar pilihan?`)) {
                        handleAdminDeleteBackhaul(bh);
                      }
                    }}
                    className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer ml-1"
                    title={`Hapus backhaul ${bh}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Media Koneksi Management Section (Admin Only) */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-indigo-50/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Radio className="w-4 h-4 text-indigo-600" />
                  <span>Manajemen Pilihan Media Koneksi</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                    {mediaList.length} Media Koneksi
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Daftar pilihan media koneksi perangkat (SFP, ONT, dll) pada formulir registrasi.
                </p>
              </div>

              {/* Add media inline form */}
              <form onSubmit={handleAdminAddMedia} className="flex items-center space-x-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={newMediaName}
                  onChange={(e) => setNewMediaName(e.target.value)}
                  placeholder="Nama media koneksi baru..."
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-600 transition flex-1 sm:w-64"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </form>
            </div>

            {mediaError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{mediaError}</span>
              </div>
            )}

            {mediaSuccess && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{mediaSuccess}</span>
              </div>
            )}

            {/* Media Chips List with Delete Buttons */}
            <div className="flex flex-wrap gap-2">
              {mediaList.map((media) => (
                <div
                  key={media}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 shadow-2xs group hover:border-slate-300 transition"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  <span>{media}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await confirmDialog(`Hapus media koneksi "${media}" dari daftar pilihan?`)) {
                        handleAdminDeleteMedia(media);
                      }
                    }}
                    className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer ml-1"
                    title={`Hapus media koneksi ${media}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Session Inactivity Timeout Management Section (Admin Only) */}
          <div className="p-4 sm:p-5 border-t border-slate-100 bg-amber-50/20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>Batas Waktu Ketidakaktifan Sesi (Auto-Logout)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    {idleTimeoutMinutes === "0" ? "Dinonaktifkan" : `${idleTimeoutMinutes} Menit`}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Secara otomatis mengeluarkan akun (logout) jika pengguna meninggalkan web atau tidak ada aktivitas (mouse, keyboard, scroll) dalam jangka waktu tertentu demi keamanan.
                </p>
              </div>

              {/* Select timeout form */}
              <form onSubmit={handleSaveIdleTimeout} className="flex items-center space-x-2 w-full sm:w-auto">
                <select
                  value={idleTimeoutMinutes}
                  onChange={(e) => setIdleTimeoutMinutes(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500 transition flex-1 sm:w-64"
                >
                  <option value="5">5 Menit (Sangat Ketat)</option>
                  <option value="10">10 Menit (Ketat)</option>
                  <option value="15">15 Menit (Rekomendasi Standar)</option>
                  <option value="30">30 Menit</option>
                  <option value="60">60 Menit (1 Jam)</option>
                  <option value="120">120 Menit (2 Jam)</option>
                  <option value="0">Nonaktifkan (Tidak Pernah Logout Otomatis)</option>
                </select>
                <button
                  type="submit"
                  disabled={timeoutLoading}
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {timeoutLoading ? (
                    <span>Menyimpan...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Simpan</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            {timeoutError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{timeoutError}</span>
              </div>
            )}

            {timeoutSuccess && (
              <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{timeoutSuccess}</span>
              </div>
            )}
          </div>
          </div>
        </div>
      ) : (
        /* NON-ADMIN NOTICE: Explaining clearly why user cannot add or delete */
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl p-6 text-amber-900 shadow-xs">
          <div className="flex items-start space-x-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-700">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-amber-950">
                Akses Pengelolaan Akun Terbatas
              </h3>
              <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                Anda saat ini masuk dengan tingkat akses <strong>{getRoleLabel(currentUser?.role || "")}</strong>.
                Berdasarkan aturan keamanan sistem ISP ACTIS, menu untuk <strong>menambah</strong>, <strong>mengedit</strong>, dan <strong>menghapus</strong> pengguna sistem hanya dapat dilakukan oleh akun dengan level akses <strong>Administrator</strong>.
              </p>
              <div className="mt-3 inline-flex items-center px-3 py-1 rounded-lg bg-amber-100 text-[11px] font-bold text-amber-900">
                Fitur yang tersedia untuk Anda: Ganti Password Akun Pribadi.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHANGE PASSWORD FORM (Available to ALL levels: Admin & Non-Admin) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs max-w-2xl">
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Ganti Password Akun Saya
            </h3>
            <p className="text-xs text-slate-500">
              Perbarui password login untuk akun {currentUser?.email}.
            </p>
          </div>
        </div>

        {passError && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{passError}</span>
          </div>
        )}

        {passSuccess && (
          <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{passSuccess}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Password Saat Ini
            </label>
            <div className="relative">
              <input
                type={showOldPass ? "text" : "password"}
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="Masukkan password saat ini (cth: actis123)"
                className="w-full pl-3.5 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                required
              />
              <button
                type="button"
                onClick={() => setShowOldPass(!showOldPass)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
              >
                {showOldPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Password Baru
              </label>
              <div className="relative">
                <input
                  type={showNewPass ? "text" : "password"}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-3.5 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass(!showNewPass)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Konfirmasi Password Baru
              </label>
              <input
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Ulangi password baru"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                required
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={passLoading}
              className="px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm text-white bg-slate-900 hover:bg-slate-800 shadow-md transition disabled:opacity-50 flex items-center space-x-2 cursor-pointer"
            >
              {passLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Simpan Perubahan Password</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* MODAL: TAMBAH AKUN ACTIS (actis.jembatandata.com) */}
      {isAdmin && isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-100 animate-scaleUp">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Tambah Akun ACTIS
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Login dashboard https://actis.jembatandata.com
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            {addSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{addSuccess}</span>
              </div>
            )}

            <form onSubmit={handleAddUser} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder="Cth: Joko Susilo (NOC Engineer)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Email Kantor
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="joko.susilo@isp-enterprise.net"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Password Awal
                </label>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter (cth: actis1234)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Level Akses (Peran / Role)
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                >
                  {roleLevels.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                      {r.key === "admin"
                        ? " (Bisa Tambah, Edit & Hapus User)"
                        : r.key === "warehouse_admin"
                          ? " (Manajemen Inventory)"
                          : !r.isDefault
                            ? " (Level Kustom)"
                            : ""}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  {newRole === "admin"
                    ? "Akun Administrator memiliki hak penuh untuk menambah, mengedit & menghapus user."
                    : "Akun staf non-admin tidak dapat mengelola pengguna lain."}
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={addLoading}
                  className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 transition shadow-md shadow-blue-500/25 disabled:opacity-50 flex items-center space-x-1.5"
                >
                  {addLoading ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menambahkan...</span>
                    </>
                  ) : (
                    <span>+ Simpan Akun ACTIS</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT AKUN ACTIS (actis.jembatandata.com) */}
      {isAdmin && isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-100 animate-scaleUp">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Edit Akun ACTIS
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Login dashboard https://actis.jembatandata.com
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            {editSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{editSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Email Kantor
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="email@isp-enterprise.net"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Level Akses (Peran / Role)
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                >
                  {roleLevels.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                      {r.key === "admin"
                        ? " (Bisa Tambah, Edit & Hapus User)"
                        : r.key === "warehouse_admin"
                          ? " (Manajemen Inventory)"
                          : !r.isDefault
                            ? " (Level Kustom)"
                            : ""}
                    </option>
                  ))}
                  {!roleLevels.some((r) => r.key === editRole) && (
                    <option value={editRole}>{editRole} (Level Tersimpan)</option>
                  )}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  {editRole === "admin"
                    ? "Akun Administrator memiliki hak penuh untuk menambah, mengedit & menghapus user."
                    : "Akun staf non-admin tidak dapat mengelola pengguna lain."}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Reset Password Baru (Opsional)
                </label>
                <input
                  type="text"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak ingin mengubah password"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Isi minimal 8 karakter jika ingin mereset password akun ini. Biarkan kosong untuk tetap memakai password saat ini.
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editLoading}
                  className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 transition shadow-md shadow-blue-500/25 disabled:opacity-50 flex items-center space-x-1.5"
                >
                  {editLoading ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Perubahan</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: KONFIRMASI HAPUS AKUN ACTIS */}
      {isAdmin && deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl border border-slate-100 animate-scaleUp text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 mx-auto flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-slate-900">
              Hapus Akun ACTIS?
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Apakah Anda yakin ingin menghapus akun <strong>{deleteTarget.nama}</strong> ({deleteTarget.email})? Akses login akun ini ke dashboard ACTIS akan dicabut permanen, sedangkan riwayat tiket &amp; log aktivitas tetap tersimpan aman.
            </p>

            {deleteError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-left">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-center space-x-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteUser}
                disabled={deleteLoading}
                className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-rose-600 hover:bg-rose-700 transition shadow-md shadow-rose-500/25 disabled:opacity-50 flex items-center space-x-1.5"
              >
                {deleteLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <span>Ya, Hapus Akun ACTIS</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH AKUN WEB /request-barang (TERPISAH DARI ACTIS) */}
      {isAdmin && isRbAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-sky-100 animate-scaleUp">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Tambah Akun /request-barang
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Portal pengajuan https://actis.jembatandata.com/request-barang
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRbAddOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rbAddError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{rbAddError}</span>
              </div>
            )}

            {rbAddSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{rbAddSuccess}</span>
              </div>
            )}

            <form onSubmit={handleAddRbAccount} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={rbAddNama}
                  onChange={(e) => setRbAddNama(e.target.value)}
                  placeholder="Cth: Rendi Yana Muhammad"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Username Login *
                </label>
                <input
                  type="text"
                  value={rbAddUsername}
                  onChange={(e) => setRbAddUsername(e.target.value.replace(/\s+/g, "").toLowerCase())}
                  placeholder="cth: rendi.teknisi (tanpa spasi & @)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                  required
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Minimal 3 karakter (huruf, angka, titik, underscore `_`, atau strip `-`). Akun ini khusus portal /request-barang.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Password Awal *
                </label>
                <input
                  type="text"
                  value={rbAddPassword}
                  onChange={(e) => setRbAddPassword(e.target.value)}
                  placeholder="Minimal 8 karakter (cth: req12345)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                  required
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50/70 border border-sky-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rbAddActive}
                  onChange={(e) => setRbAddActive(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-sky-600"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  <strong className="block text-slate-900">Aktifkan Akun Sekarang</strong>
                  <span className="text-[11px] text-slate-500">
                    Jika dicentang, username ini dapat langsung login di /request-barang (tanpa akses dashboard ACTIS).
                  </span>
                </span>
              </label>

              <div className="pt-3 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRbAddOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={rbAddLoading}
                  className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-sky-600 hover:bg-sky-700 transition shadow-md shadow-sky-500/25 disabled:opacity-50 flex items-center space-x-1.5"
                >
                  {rbAddLoading ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>+ Simpan Akun /request-barang</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT AKUN WEB /request-barang */}
      {isAdmin && isRbEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-sky-100 animate-scaleUp">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Edit Akun /request-barang
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Portal pengajuan https://actis.jembatandata.com/request-barang
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRbEditOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rbEditError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{rbEditError}</span>
              </div>
            )}

            {rbEditSuccess && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{rbEditSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveRbEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={rbEditNama}
                  onChange={(e) => setRbEditNama(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Username Login *
                </label>
                <input
                  type="text"
                  value={rbEditUsername}
                  onChange={(e) => setRbEditUsername(e.target.value.replace(/\s+/g, "").toLowerCase())}
                  placeholder="cth: rendi.teknisi (tanpa spasi & @)"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                  required
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50/70 border border-sky-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rbEditActive}
                  onChange={(e) => setRbEditActive(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-sky-600"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  <strong className="block text-slate-900">Status Akun Aktif</strong>
                  <span className="text-[11px] text-slate-500">
                    Matikan centang jika ingin membekukan login akun ini di Web /request-barang.
                  </span>
                </span>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Reset Password Baru (Opsional)
                </label>
                <input
                  type="text"
                  value={rbEditPassword}
                  onChange={(e) => setRbEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak ingin mengubah password"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white transition"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Isi minimal 8 karakter jika ingin mereset password. Biarkan kosong untuk tetap memakai password saat ini.
                </p>
              </div>

              <div className="pt-3 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRbEditOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={rbEditLoading}
                  className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-sky-600 hover:bg-sky-700 transition shadow-md shadow-sky-500/25 disabled:opacity-50 flex items-center space-x-1.5"
                >
                  {rbEditLoading ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Perubahan</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: KONFIRMASI HAPUS AKUN WEB /request-barang */}
      {isAdmin && rbDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl border border-slate-100 animate-scaleUp text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 mx-auto flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-slate-900">
              Hapus Akun /request-barang?
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Apakah Anda yakin ingin menghapus akun portal <strong>{rbDeleteTarget.nama}</strong> (<span className="font-mono">@{rbDeleteTarget.username}</span>)? Akun tidak akan memengaruhi pengguna dashboard ACTIS maupun riwayat pengajuan barang.
            </p>

            {rbDeleteError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-left">
                {rbDeleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-center space-x-3">
              <button
                type="button"
                onClick={() => setRbDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteRbAccount}
                disabled={rbDeleteLoading}
                className="px-4 py-2 rounded-xl font-bold text-xs text-white bg-rose-600 hover:bg-rose-700 transition shadow-md shadow-rose-500/25 disabled:opacity-50 flex items-center space-x-1.5"
              >
                {rbDeleteLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <span>Ya, Hapus Akun</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
