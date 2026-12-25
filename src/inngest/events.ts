/** Event names for the research workflow — see docs/ARCHITECTURE.md › Workflow. */
export const EV = {
  projectCreated: "research/project.created",
  projectDeleted: "research/project.deleted",
  paperAnalyze: "research/paper.analyze",
  paperAnalyzed: "research/paper.analyzed",
  paperReanalyze: "research/paper.reanalyze",
  libraryApproved: "research/library.approved",
  evidenceSynthesize: "research/evidence.synthesize",
  manuscriptWrite: "research/manuscript.write",
  monitorStart: "research/monitor.start",
  digestPerson: "account/digest.send",
  monitorCheck: "research/monitor.check",
  notesUpdated: "research/notes.updated",
  reviewRated: "research/review.rated",
} as const;
