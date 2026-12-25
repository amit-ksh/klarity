import type { Paper } from "@/lib/schemas";

/** Real papers for the landing page's sample project. Summaries are in our own words. */
const paper = (id: string, title: string, year: number, authors: string[], arxiv: string, venue = "arXiv"): Paper => ({
  id,
  title,
  year,
  authors,
  venue,
  url: `https://arxiv.org/abs/${arxiv}`,
  source: "arxiv",
  abstract: "",
  citations: 0,
  topics: [],
  pinned: false,
  addedAt: "",
  fromMonitor: false,
  hasFullText: false,
  fullTextPages: 0,
});

const NEURIPS = "Advances in Neural Information Processing Systems";

export const SAMPLE = {
  wei: paper(
    "wei",
    "Chain-of-thought prompting elicits reasoning in large language models",
    2022,
    ["Jason Wei", "Xuezhi Wang", "Dale Schuurmans", "Maarten Bosma", "Brian Ichter", "Fei Xia", "Ed Chi", "Quoc Le", "Denny Zhou"],
    "2201.11903",
    NEURIPS,
  ),
  kojima: paper(
    "kojima",
    "Large language models are zero-shot reasoners",
    2022,
    ["Takeshi Kojima", "Shixiang Shane Gu", "Machel Reid", "Yutaka Matsuo", "Yusuke Iwasawa"],
    "2205.11916",
    NEURIPS,
  ),
  sprague: paper(
    "sprague",
    "To CoT or not to CoT? Chain-of-thought helps mainly on math and symbolic reasoning",
    2024,
    ["Zayne Sprague", "Fangcong Yin", "Juan Diego Rodriguez"],
    "2409.12183",
  ),
};
