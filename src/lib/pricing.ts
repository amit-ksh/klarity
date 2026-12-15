export type PricingTier = {
  name: string;
  price: string;
  cadence?: string;
  description: string;
  features: string[];
  cta: string;
  href: string;
  highlighted?: boolean;
};

/**
 * Provisional tiers, accepted for the build week. Revisit with the real product
 * brief after the hackathon. Keeping them here gives the landing page one source of truth.
 */
export const PRICING_TIERS: PricingTier[] = [
  {
    name: "Free",
    price: "$0",
    description: "For one paper trail.",
    features: [
      "1 research project",
      "25 papers per library",
      "Evidence graph & gap finder",
      "Markdown export",
    ],
    cta: "Start free",
    href: "/projects",
  },
  {
    name: "Pro",
    price: "$15",
    cadence: "/ month",
    description: "For a thesis-sized library.",
    features: [
      "Unlimited projects",
      "Unlimited papers & full-text claims",
      "Research monitor & alerts",
      "Zotero / BibTeX import & export",
    ],
    cta: "Go Pro",
    href: "/projects",
    highlighted: true,
  },
  {
    name: "Lab",
    price: "Custom",
    description: "For groups and institutions.",
    features: [
      "Shared lab workspaces",
      "Institution SSO",
      "Citation styles (APA / IEEE)",
      "Priority support",
    ],
    cta: "Talk to us",
    href: "/projects",
  },
];

export const JOURNEY = [
  { n: "01", title: "Ask", body: "State your research question in a sentence." },
  { n: "02", title: "Discover", body: "OpenAlex and arXiv surface the relevant literature." },
  {
    n: "03",
    title: "Analyse",
    body: "Each paper becomes objective, method, findings, limitations and claims.",
  },
  {
    n: "04",
    title: "Approve",
    body: "You curate the library before any synthesis happens.",
  },
  {
    n: "05",
    title: "Connect",
    body: "Themes link to papers with supports, contradicts and mixed edges.",
  },
  {
    n: "06",
    title: "Find gaps",
    body: "Contradictions, methodological, population and temporal gaps.",
  },
  {
    n: "07",
    title: "Review",
    body: "A citation-backed literature review, thematic or debate style.",
  },
  {
    n: "08",
    title: "Monitor",
    body: "A watcher keeps checking for new papers while you sleep.",
  },
];
