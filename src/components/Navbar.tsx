"use client";

import Link from "next/link";
import {
  FileText,
  Search,
  ShieldCheck,
  Home,
  PlusCircle,
  Users,
  Settings,
  UserCog,
  LogOut,
} from "lucide-react";
import { UserRow } from "@/lib/supabase";

interface PublicNavbarProps {
  mode: "public";
}

interface AuthNavbarProps {
  mode: "auth";
  user: UserRow;
  activeTab: string;
  onSelectTab: (tab: "home" | "my-projects" | "users" | "settings" | "profile") => void;
  onLogout: () => void;
}

export function Navbar(props: PublicNavbarProps | AuthNavbarProps) {
  if (props.mode === "public") {
    return (
      <nav className="bg-gdms-navy800 text-white shadow-md sticky top-0 z-30 border-b-2 border-gdms-gold">
        <div className="w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-16 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-bold text-base sm:text-lg tracking-wide hover:text-gdms-goldSoft transition shrink-0"
          >
            <img
              src="/logo.jpg"
              alt="โลโก้ระบบ e-Certificate"
              className="w-10 h-10 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-gdms-gold/70"
            />
            <span className="hidden xs:inline">e-Certificate</span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm font-medium">
            <Link
              href="/print-certificate"
              className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-gdms-gold text-white hover:bg-[#a38232] transition shadow-sm"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>พิมพ์ใบประกาศ</span>
            </Link>
            <Link
              href="/verify"
              className="flex items-center gap-1.5 px-3 py-2 rounded-md text-white/90 hover:bg-gdms-navy700 hover:text-gdms-goldSoft transition"
            >
              <ShieldCheck className="w-4 h-4 text-gdms-goldSoft shrink-0" />
              <span>ตรวจสอบใบประกาศ</span>
            </Link>
            <Link
              href="/request-assign"
              className="flex items-center gap-1.5 px-3 py-2 rounded-md text-white/90 hover:bg-gdms-navy700 hover:text-gdms-goldSoft transition"
            >
              <Search className="w-4 h-4 text-gdms-goldSoft shrink-0" />
              <span className="hidden md:inline">เข้าร่วมอบรม</span>
            </Link>
          </div>
        </div>
      </nav>
    );
  }

  const { user, activeTab, onSelectTab, onLogout } = props;
  const isAdmin = String(user._authentication_level) === "1";

  return (
    <nav className="bg-gdms-navy800 text-white shadow-md sticky top-0 z-30 border-b-2 border-gdms-gold">
      <div className="w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-16 flex items-center justify-between">
        <button
          onClick={() => onSelectTab("home")}
          className="flex items-center gap-2.5 font-bold text-base sm:text-lg tracking-wide hover:text-gdms-goldSoft transition"
        >
          <img
            src="/logo.jpg"
            alt="โลโก้ระบบ e-Certificate"
            className="w-10 h-10 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-gdms-gold/70"
          />
          <span className="hidden sm:inline">e-Cert Management</span>
        </button>

        <div className="flex items-center gap-1 sm:gap-1.5 text-sm font-medium">
          <button
            onClick={() => onSelectTab("home")}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md transition ${
              activeTab === "home"
                ? "bg-gdms-navy600 text-white ring-1 ring-gdms-gold/60"
                : "hover:bg-gdms-navy700 text-white/85 hover:text-white"
            }`}
          >
            <Home className="w-4 h-4 text-gdms-goldSoft" />
            <span className="hidden sm:inline">หน้าหลัก</span>
          </button>

          <button
            onClick={() => onSelectTab("my-projects")}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md transition ${
              activeTab === "my-projects"
                ? "bg-gdms-navy600 text-white ring-1 ring-gdms-gold/60"
                : "hover:bg-gdms-navy700 text-white/85 hover:text-white"
            }`}
          >
            <PlusCircle className="w-4 h-4 text-gdms-goldSoft" />
            <span className="hidden sm:inline">โครงการของฉัน</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => onSelectTab("users")}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-md transition ${
                activeTab === "users"
                  ? "bg-gdms-navy600 text-white ring-1 ring-gdms-gold/60"
                  : "hover:bg-gdms-navy700 text-white/85 hover:text-white"
              }`}
            >
              <Users className="w-4 h-4 text-gdms-goldSoft" />
              <span className="hidden sm:inline">ผู้ใช้งาน</span>
            </button>
          )}

          {isAdmin && (
            <button
              onClick={() => onSelectTab("settings")}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-md transition ${
                activeTab === "settings"
                  ? "bg-gdms-navy600 text-white ring-1 ring-gdms-gold/60"
                  : "hover:bg-gdms-navy700 text-white/85 hover:text-white"
              }`}
            >
              <Settings className="w-4 h-4 text-gdms-goldSoft" />
              <span className="hidden sm:inline">ตั้งค่า</span>
            </button>
          )}

          <button
            onClick={() => onSelectTab("profile")}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md transition ${
              activeTab === "profile"
                ? "bg-gdms-navy600 text-white ring-1 ring-gdms-gold/60"
                : "hover:bg-gdms-navy700 text-white/85 hover:text-white"
            }`}
          >
            <UserCog className="w-4 h-4 text-gdms-goldSoft" />
            <span className="hidden md:inline">
              {user._fname} {user._lname}
            </span>
          </button>

          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-gdms-danger/80 text-white hover:bg-gdms-danger transition ml-1"
            title="ออกจากระบบ"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">ออก</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
