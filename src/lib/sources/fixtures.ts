import type { Paper } from "@/lib/schemas";

/**
 * Deterministic literature fixture used by the end-to-end test (`KLARITY_FIXTURES=1`).
 * It mirrors the shape of real OpenAlex records so the whole pipeline can run
 * without network access, while production uses the live sources.
 */
const at = "2026-12-01T09:00:00.000Z";

const fixture = (
  id: string,
  title: string,
  year: number,
  venue: string,
  citations: number,
  topics: string[],
  abstract: string,
  authors = ["A. Researcher", "B. Scientist", "C. Scholar"],
): Paper => ({
  id,
  source: "openalex",
  title,
  abstract,
  year,
  authors,
  venue,
  url: `https://example.org/${id}`,
  citations,
  topics,
  pinned: false,
  addedAt: at,
  fromMonitor: false,
  hasFullText: false,
  fullTextPages: 0,
});

export const fixturePapers: Paper[] = [
  fixture(
    "fixture-01",
    "Polystyrene nanoplastics activate microglia and increase hippocampal cytokine expression in mice",
    2024,
    "Nature Nanotechnology",
    212,
    ["Microplastics", "Neuroinflammation", "Microglia"],
    "We investigated whether polystyrene nanoplastics cross into the hippocampus and trigger microglial activation. Using oral exposure in C57BL/6 mice, we measured particle accumulation, Iba1 staining and cytokine levels. Results show significant microglial activation and elevated IL-1β and TNF-α after 28 days, with a dose-dependent increase in activated microglia. However, the study used a single polymer type and a small number of animals per group. Future work should test environmentally relevant mixtures and longer exposure windows.",
  ),
  fixture(
    "fixture-02",
    "No evidence of blood–brain barrier disruption after chronic environmental microplastic exposure",
    2023,
    "Environmental Health Perspectives",
    96,
    ["Microplastics", "Blood–brain barrier", "Microglia"],
    "We tested whether chronic exposure to environmentally relevant microplastic concentrations disrupts the blood–brain barrier. Adult rats received a mixture of polyethylene and polystyrene particles for twelve weeks. We found no evidence of barrier leakage using Evans blue and tight-junction protein assays, and microglial density was unchanged. However, the exposure was limited to two polymers and the oldest animals were excluded. Further research should examine aged animals and particles below 100 nm.",
  ),
  fixture(
    "fixture-03",
    "Microplastic accumulation in human brain tissue correlates with neuroinflammatory markers",
    2025,
    "Toxicological Sciences",
    41,
    ["Microplastics", "Human cohorts", "Neuroinflammation"],
    "We measured microplastic concentrations in post-mortem frontal cortex from 24 donors and compared them with neuroinflammatory gene expression. Pyrolysis gas chromatography revealed detectable polymers in 21 of 24 samples. Results show a significant positive association between polystyrene burden and GFAP expression, but the cross-sectional design cannot establish causality. Limitations include small sample size and unknown exposure histories. Future studies should combine longitudinal cohorts with mechanistic models.",
  ),
  fixture(
    "fixture-04",
    "Gut microbiome disruption mediates microplastic-induced neuroinflammation",
    2022,
    "Cell Reports",
    158,
    ["Gut–brain axis", "Microglia", "Neuroinflammation"],
    "We examined whether the gut microbiome mediates the link between microplastic exposure and neuroinflammation. Mice treated with polystyrene particles showed altered microbial composition and increased hippocampal microglial activation. Results demonstrate that antibiotic depletion of the microbiome attenuated the neuroinflammatory response, suggesting a mediating role for the gut–brain axis. However, the model used a high dose and germ-free controls were not included. Further research should test lower doses and human-relevant microbial communities.",
  ),
  fixture(
    "fixture-05",
    "Dose–response of nanoplastics in rodent cortex: a systematic review and meta-analysis",
    2021,
    "Environmental Pollution",
    305,
    ["Microplastics", "Dose response", "Microglia"],
    "We conducted a systematic review and meta-analysis of rodent studies on nanoplastic neurotoxicity. Thirty-one studies met inclusion criteria and were pooled for microglial activation and cytokine outcomes. Results show a consistent positive dose–response relationship, with significant heterogeneity across studies. Limitations include publication bias and inconsistent exposure reporting. Future research should standardise dose metrics and report particle characterisation in full.",
  ),
  fixture(
    "fixture-06",
    "Sex-specific microglial responses to polyethylene microplastics",
    2024,
    "Brain, Behavior, and Immunity",
    73,
    ["Microplastics", "Microglia", "Sex differences"],
    "We compared male and female mice exposed to polyethylene microplastics for eight weeks. Females showed a larger increase in cortical microglial branching and IL-6 expression than males. Results demonstrate a significant sex-by-exposure interaction, but the mechanism remains unclear and the sample was limited to one mouse strain. Future work should test hormonal modulation and replicate the finding in rats.",
  ),
  fixture(
    "fixture-07",
    "Microplastics and neurodevelopment: a longitudinal birth cohort",
    2020,
    "JAMA Pediatrics",
    420,
    ["Human cohorts", "Neurodevelopment", "Microplastics"],
    "We followed 1,024 mother–child pairs to test whether prenatal microplastic exposure is associated with neurodevelopmental outcomes. Exposure was estimated from drinking-water and diet questionnaires. Results show a small but significant association with attention scores at age six, with no association for language or motor outcomes. However, exposure was not biomarker-validated and residual confounding is likely. Further research should use biomonitoring and repeated outcome assessment.",
  ),
  fixture(
    "fixture-08",
    "In vitro blood–brain barrier models show limited nanoplastic translocation",
    2019,
    "Biomaterials",
    188,
    ["Blood–brain barrier", "In vitro", "Microplastics"],
    "We used a human induced pluripotent stem cell blood–brain barrier model to quantify nanoplastic translocation. Particles of 50, 100 and 500 nm were applied to the apical compartment and measured in the basal compartment over 72 hours. Results show that only the 50 nm particles crossed in measurable amounts, and barrier integrity remained intact. Limitations include the absence of flow and immune cells. Future studies should incorporate shear stress and microglia.",
  ),
  fixture(
    "fixture-09",
    "Critical review: methodological limitations of microplastic neurotoxicity studies",
    2023,
    "Critical Reviews in Toxicology",
    134,
    ["Methods", "Microplastics", "Review"],
    "We reviewed 84 experimental studies of microplastic neurotoxicity and assessed risk of bias. Most studies used high doses, a single polymer and short exposure periods, and fewer than one third reported particle size distributions. Results highlight inconsistent outcome measures and a lack of blinding. However, the review was limited to English-language publications. Future work should adopt harmonised protocols and pre-registration.",
  ),
  fixture(
    "fixture-10",
    "Microplastics in human serum and cerebrospinal fluid: a pilot study",
    2026,
    "Environment International",
    12,
    ["Human cohorts", "Microplastics", "Biomonitoring"],
    "We piloted a method to detect microplastics in paired serum and cerebrospinal fluid samples from 18 patients. Raman spectroscopy identified polyethylene and polypropylene in serum, but cerebrospinal fluid concentrations were below the limit of detection in all but one sample. Results suggest limited central nervous system exposure, although the method cannot exclude smaller particles. Limitations include a small clinical sample and single time point. Further research should improve detection limits and include repeated sampling.",
  ),
  fixture(
    "fixture-11",
    "Microglia depletion prevents nanoplastic-induced cognitive deficits",
    2025,
    "Journal of Neuroinflammation",
    28,
    ["Microglia", "Behaviour", "Microplastics"],
    "We tested whether microglia are required for nanoplastic-induced cognitive impairment. Mice received a CSF1R inhibitor to deplete microglia before six weeks of polystyrene exposure. Results demonstrate that microglia-depleted animals were protected from spatial memory deficits and showed reduced synaptic pruning. However, the inhibitor also affects peripheral macrophages and the study did not measure particle clearance. Future work should use conditional genetic models and longer follow-up.",
  ),
  fixture(
    "fixture-12",
    "Environmental microplastics and Alzheimer's disease risk: an ecological analysis",
    2022,
    "Neurotoxicology",
    67,
    ["Human cohorts", "Neurodegeneration", "Microplastics"],
    "We examined the ecological association between regional microplastic pollution and Alzheimer's disease mortality. Pollution estimates were combined with public health records across 42 regions. Results show a positive correlation after adjustment for age and income, but the analysis cannot control for individual exposure or diagnosis practices. Limitations include the ecological design and coarse exposure estimates. Future research should link biomarkers of exposure to clinical outcomes in cohort studies.",
  ),
];

export const fixtureSource = "fixture";
