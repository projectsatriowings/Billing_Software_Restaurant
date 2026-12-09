import type { Metadata } from "next";
import { AdminApp } from "@/components/admin/AdminApp";

export const metadata: Metadata = {
  title: "Super Admin · Clients & Plans",
};

/** Super Admin login and SaaS client/plan management dashboard. */
export default function AdminPage() {
  return <AdminApp />;
}
