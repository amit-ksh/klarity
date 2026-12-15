import { AuthShell } from "@/components/auth/AuthShell";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata = { title: "Create an account — Klarity" };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Klarity connects papers, evidence and gaps so you can write with confidence."
    >
      <SignUpForm />
    </AuthShell>
  );
}
