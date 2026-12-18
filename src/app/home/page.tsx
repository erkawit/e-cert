"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { UserRow } from "@/lib/supabase";
import { TrainingListTab } from "@/components/dashboard/TrainingListTab";
import { MyProjectsTab } from "@/components/dashboard/MyProjectsTab";
import { UsersTab } from "@/components/dashboard/UsersTab";
import { SettingsTab } from "@/components/dashboard/SettingsTab";
import { ProfileTab } from "@/components/dashboard/ProfileTab";
import { swalConfirm, swalToast } from "@/lib/swal";

type TabType = "home" | "my-projects" | "users" | "settings" | "profile";

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserRow | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("home");

  useEffect(() => {
    const raw = sessionStorage.getItem("ecert_user");
    if (!raw) {
      router.replace("/");
      return;
    }
    try {
      setUser(JSON.parse(raw) as UserRow);
    } catch {
      router.replace("/");
    }
  }, [router]);

  const handleLogout = async () => {
    const ok = await swalConfirm({
      title: "ยืนยันการออกจากระบบ?",
      text: "คุณต้องการออกจากระบบจัดการ e-Certificate ใช่หรือไม่",
      confirmText: "ออกจากระบบ",
      cancelText: "ยกเลิก",
      danger: true,
    });
    if (!ok) return;
    sessionStorage.removeItem("ecert_user");
    swalToast("success", "ออกจากระบบเรียบร้อยแล้ว");
    router.replace("/");
  };

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col bg-gdms-bg">
      <Navbar
        mode="auth"
        user={user}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={handleLogout}
      />

      <main className="flex-1 w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6">
        {activeTab === "home" && <TrainingListTab user={user} />}
        {activeTab === "my-projects" && <MyProjectsTab user={user} />}
        {activeTab === "users" && <UsersTab />}
        {activeTab === "settings" && <SettingsTab />}
        {activeTab === "profile" && (
          <ProfileTab user={user} onUpdated={(updated) => setUser(updated)} />
        )}
      </main>
    </div>
  );
}
