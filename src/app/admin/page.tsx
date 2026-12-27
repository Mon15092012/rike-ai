import AuthGate from "@/components/auth/AuthGate";
import AdminPanel from "@/components/admin/AdminPanel";

export default function AdminPage() {
  return (
    <AuthGate>
      <AdminPanel />
    </AuthGate>
  );
}
