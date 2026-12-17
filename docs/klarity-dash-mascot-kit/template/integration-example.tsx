import { DashMascot, type DashActivity } from "./src/DashMascot";

// Example only: replace these selectors with the real Klarity application state.
// Do not map demo timers or fabricated values to production workflow reactions.
function getDashMoodFromResearchState(state: string): DashActivity {
  switch (state) {
    case "discovering":
      return "curious";
    case "analyzing":
      return "thinking";
    case "completed":
      return "celebrate";
    case "error":
      return "concerned";
    default:
      return "idle";
  }
}

export function DashLauncherExample({
  researchState,
  assistantIsOpen,
  openAssistant,
}: {
  researchState: string;
  assistantIsOpen: boolean;
  openAssistant: () => void;
}) {
  const mood = getDashMoodFromResearchState(researchState);

  return (
    <DashMascot
      assets={{
        idle: "/mascot/dash-idle.png",
        curious: "/mascot/dash-curious.png",
        happy: "/mascot/dash-happy.png",
        thinking: "/mascot/dash-thinking.png",
        sleepy: "/mascot/dash-sleepy.png",
        boba: "/mascot/dash-boba.png",
        wave: "/mascot/dash-wave.png",
        stretch: "/mascot/dash-stretch.png",
        celebrate: "/mascot/dash-celebrate.png",
        concerned: "/mascot/dash-concerned.png",
      }}
      mood={mood}
      paused={assistantIsOpen}
      onActivate={openAssistant}
    />
  );
}
