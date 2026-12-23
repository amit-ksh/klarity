import { FeedbackDialog } from "@/components/feedback/FeedbackDialog";
import { MascotAssistant } from "@/components/mascot/MascotAssistant";
import { OnboardingTour } from "@/components/onboarding/OnboardingTour";
import { ProjectRail } from "@/components/workspace/ProjectRail";
import { SkipLink } from "@/components/ui";
import { ThemeProvider, ThemedContent } from "@/components/workspace/ThemeProvider";

// The workspace is private app UI — keep it out of search indexes.
export const metadata = {
  robots: { index: false, follow: false },
};

// Workspace shell: project list rail + themed canvas (see docs/DESIGN_SYSTEM.md › Layout).
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <SkipLink />
      <div className="flex min-h-screen pl-[var(--klarity-rail-w)]">
        <ProjectRail />
        <ThemedContent>
          {children}
          <MascotAssistant />
          <OnboardingTour />
          <FeedbackDialog />
        </ThemedContent>
      </div>
    </ThemeProvider>
  );
}
