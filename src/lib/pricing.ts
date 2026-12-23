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

/** Pro in US dollars, as set in Paddle. Shown until the price for the visitor's country is known. */
export const BASE_PRICES = { month: "$15", year: "$144", zero: "$0" };

/** "$15.00" reads better as "$15". Everything else stays as Paddle wrote it. */
export const tidyPrice = (price: string) => price.replace(/[.,]00(?=\D*$)/, "");

/**
 * Provisional tiers, accepted for the first release. Revisit with the real product
 * brief after launch. Keeping them here gives the landing page one source of truth.
 * What Pro unlocks is decided in billing.ts and the API routes: keep these lists in step.
 */
export const PRICING_TIERS: PricingTier[] = [
  {
    name: "Free",
    price: BASE_PRICES.zero,
    description: "For one paper trail.",
    features: [
      "1 research project at a time",
      "25 papers per library",
      "Evidence graph, gaps and cited review",
      "Teams, live editing and comments",
      "Figures, 8 citation styles, all exports",
      "Zotero and Mendeley sync",
    ],
    cta: "Start free",
    href: "/projects",
  },
  {
    name: "Pro",
    price: BASE_PRICES.month,
    cadence: "/ month",
    description: "For a thesis-sized library.",
    features: [
      "Everything in Free",
      "Unlimited projects and papers",
      "Full-text PDFs with page numbers",
      "Full manuscript drafts",
      "Data analysis",
      "Research monitor and alerts",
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
      "Everything in Pro, for your group",
      "Priority support",
      "Institution SSO (planned)",
    ],
    cta: "Talk to us",
    href: "/projects",
  },
];

export const JOURNEY = [
  { title: "Ask", body: "State your research question in a sentence." },
  { title: "Discover", body: "Klarity searches the literature. Add your own from Zotero, Mendeley or BibTeX." },
  { title: "Analyse", body: "Each paper becomes objective, method, findings, limitations and claims." },
  { title: "Approve", body: "You and your team choose what stays before anything is synthesised." },
  { title: "Connect", body: "Themes show which papers agree, which don't, and what nobody has studied." },
  { title: "Review", body: "A literature review where every citation leads back to its paper." },
  { title: "Write", body: "Edit the draft together, add figures and tables, then export." },
  { title: "Monitor", body: "Klarity keeps looking for new papers on your question." },
];
