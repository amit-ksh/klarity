// Canonical site metadata shared by the root layout, sitemap and robots.
// Override the origin with NEXT_PUBLIC_SITE_URL when the app moves to a custom domain.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://klarity-oam9t2.amplify.app").replace(
  /\/+$/,
  "",
);

export const SITE_NAME = "Klarity";

export const SITE_TITLE = "Klarity — your research, connected";

export const SITE_DESCRIPTION =
  "AI research workspace for PhD students and their teams: find and read papers, connect the evidence, spot research gaps, and write cited reviews and manuscripts together.";

export const SITE_KEYWORDS = [
  "Klarity",
  "AI research workspace",
  "PhD research tools",
  "literature review",
  "systematic review",
  "research papers",
  "evidence synthesis",
  "research gaps",
  "manuscript drafting",
  "citation verification",
  "citation styles",
  "collaborative writing",
  "Zotero",
  "Mendeley",
  "OpenAlex",
  "arXiv",
  "Fireworks AI",
  "Inngest",
  "Next.js",
];

export const OG_IMAGE = {
  url: "/og/klarity-og.png",
  width: 1200,
  height: 630,
  alt: "Klarity — read less, cite everything. AI research workspace for PhD students with a review ready: 24 papers, 4 themes, 5 gaps, 83% coverage.",
  type: "image/png",
};
