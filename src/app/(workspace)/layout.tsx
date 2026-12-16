import { MascotAssistant } from "@/components/mascot/MascotAssistant";
import { OnboardingTour } from "@/components/onboarding/OnboardingTour";
import { ProjectRail } from "@/components/workspace/ProjectRail";

// Workspace shell: project list rail + dark canvas (see docs/DESIGN_SYSTEM.md › Layout).
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <ProjectRail />
      <div className="min-w-0 flex-1">{children}</div>
      <MascotAssistant />
      <OnboardingTour />
    </div>
  );
}
