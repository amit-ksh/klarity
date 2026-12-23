import katex from "katex";
import "katex/dist/katex.min.css";

/** KaTeX escapes its input; `trust` stays off, so formulas can't add links or HTML. */
export const renderFormula = (tex: string, displayMode: boolean) =>
  katex.renderToString(tex, { throwOnError: false, displayMode, strict: false, trust: false });
