import { LogoLoader } from "@/components/ui";

export default function WorkspaceLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink">
      <LogoLoader label="Loading" />
    </div>
  );
}
