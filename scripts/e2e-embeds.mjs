/*
 * Embedded figures E2E: numbering, and what every export format really contains.
 * Starts its own servers, so it needs `npm run build` first:
 *
 *   npm run test:e2e:embeds
 */
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { extractText } from "unpdf";
import { embeddedIds, embedLine, numberEmbeds, parseEmbed } from "../src/lib/embeds.ts";
import { checker, startPeople } from "./lib/people.mjs";

const { check, crash, finish } = checker();
const PORT = Number(process.env.EMBEDS_E2E_PORT ?? 4364);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
let people;

try {
  console.log("\nKlarity E2E — embedded figures\n");

  /* ── parsing and numbering ── */
  const kinds = [{ id: "a", kind: "chart" }, { id: "b", kind: "table" }, { id: "c", kind: "image" }];
  const line = (id) => `![x](figure:${id})`;
  check("figures and tables number separately, by position", [...numberEmbeds([line("c"), line("b"), "text", line("a")].join("\n\n"), kinds)].join(";") === "c,Figure 1;b,Table 1;a,Figure 2");
  check("a repeated figure keeps its number", numberEmbeds([line("a"), line("c"), line("a")].join("\n"), kinds).get("c") === "Figure 2" && embeddedIds([line("a"), line("a")].join("\n")).length === 1);
  check("only a line of its own is an embed", parseEmbed("see ![x](figure:a) here") === null && parseEmbed("![x](https://x.y/a.png)") === null);
  check("brackets in a title can't break the line", parseEmbed(embedLine({ id: "a", title: "Dose [mg]\nresponse" }))?.id === "a");

  people = await startPeople(["owner", "vera", "outsider"], PORT, Date.now().toString(36));
  const { call, until } = people;
  const id = (await call("owner", "POST", "/api/projects", { title: "Embeds", question: "Does chronic microplastic exposure drive neuroinflammation?" })).body.project.id;
  const P = `/api/projects/${id}`;
  await until("owner", id, (b) => b.project.status === "awaiting-approval", "library");
  const { invite } = (await call("owner", "POST", `${P}/invites`, { role: "viewer" })).body;
  await call("vera", "POST", `/api/invites/${invite.token}`);
  await call("owner", "POST", `${P}/approve`);
  await until("owner", id, (b) => b.project.status === "ready", "review");

  const make = async (body) => (await call("owner", "POST", `${P}/figures`, body)).body.figure;
  const flow = await make({ kind: "mermaid", title: "Study flow", caption: "How papers were chosen", source: "flowchart TD\n A-->B" });
  const rows = Array.from({ length: 70 }, (_, i) => [`Group ${i + 1} & co_${i}`, i, i % 7 ? "a somewhat longer note about this row" : null]);
  const table = await make({ kind: "table", title: "Doses | groups", caption: "50% of <all>", source: JSON.stringify({ columns: ["Group", "Dose", "Note"], rows }) });
  const form = new FormData();
  form.set("title", "Microscope image");
  form.set("file", new Blob([PNG], { type: "image/png" }), "x.png");
  const image = (await (await fetch(`http://localhost:${PORT}${P}/figures/upload`, { method: "POST", body: form })).json()).figure;

  /* ── a generated paper places its figures ── */
  await call("owner", "POST", `${P}/paper`);
  const written = await until("owner", id, (b) => b.manuscript && b.project.status === "ready", "manuscript");
  check("a new paper embeds every figure", embeddedIds(written.manuscript.markdown).join() === [flow, table, image].map((f) => f.id).join());

  const other = (await call("outsider", "POST", "/api/projects", { title: "Other", question: "Which other question is asked in this one?" })).body.project.id;
  const theirs = (await call("outsider", "POST", `/api/projects/${other}/figures`, { kind: "table", title: "SECRET", source: JSON.stringify({ columns: ["s"], rows: [["SECRETCELL"]] }) })).body.figure;
  const markdown = ["# Paper", "Before the image.", embedLine(image), "Between.", embedLine(table), embedLine(flow), embedLine(theirs), "After everything."].join("\n\n");
  await call("owner", "PATCH", `${P}/manuscript`, { markdown });

  const send = async (who, format, pictures = {}) => {
    const body = new FormData();
    body.set("format", format);
    for (const [key, data] of Object.entries(pictures)) body.set(key, new Blob([data], { type: "image/png" }), `${key}.png`);
    const port = PORT + ["owner", "vera", "outsider"].indexOf(who);
    const res = await fetch(`http://localhost:${port}${P}/export?format=${format}`, { method: "POST", body });
    return { status: res.status, type: res.headers.get("content-type"), data: new Uint8Array(await res.arrayBuffer()) };
  };
  const drawn = { [flow.id]: PNG };

  /* ── Word ── */
  const docx = unzipSync((await send("vera", "docx", drawn)).data);
  const xml = strFromU8(docx["word/document.xml"]);
  check("Word: viewer can export, with both pictures", Object.keys(docx).filter((f) => f.startsWith("word/media/")).length >= 1 && (xml.match(/<w:drawing>/g) ?? []).length === 2);
  check("Word: a real table with every row", (xml.match(/<w:tr[ >]/g) ?? []).length === 71 && xml.includes("Group 70 &amp; co_69"));
  check("Word: numbered by position", xml.indexOf("Figure 1. ") < xml.indexOf("Table 1. ") && xml.indexOf("Table 1. ") < xml.indexOf("Figure 2. ") && xml.includes("Figure 1. "));

  /* ── PDF ── */
  const pdfBytes = (await send("owner", "pdf", drawn)).data;
  const pdf = await PDFDocument.load(pdfBytes.slice());
  const pictures = pdf.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
  const pages = (await extractText(pdfBytes.slice(), { mergePages: false })).text;
  const all = pages.join(" ").replace(/\s+/g, " ");
  check("PDF: contains the pictures", pictures.length >= 2, String(pictures.length));
  check("PDF: long table keeps every row and repeats its header", all.includes("Group 1 &") && all.includes("Group 70 &") && pages.filter((p) => /Group\s+Dose\s+Note/.test(p.replace(/\s+/g, " "))).length >= 2);
  check("PDF: text continues after the figures", all.includes("After everything."));

  /* ── text formats ── */
  const tex = await send("owner", "tex", drawn);
  const texZip = unzipSync(tex.data);
  const source = strFromU8(texZip["embeds.tex"]);
  check("LaTeX: zip with the pictures it refers to", tex.type === "application/zip" && [...source.matchAll(/\\includegraphics\[[^\]]*\]\{([^}]+)\}/g)].every(([, f]) => texZip[f]?.length) && source.includes("\\includegraphics"));
  check("LaTeX: table is escaped", source.includes("Group 1 \\& co\\_0 & 0 & —") && source.includes("50\\% of"));
  const md = unzipSync((await send("owner", "md", drawn)).data);
  const mdText = strFromU8(md["embeds.md"]);
  check("Markdown: portable links and tables", mdText.includes("(figures/figure-1.png)") && md["figures/figure-1.png"] && mdText.includes("| Group | Dose | Note |") && !mdText.includes("(figure:"));
  const jats = strFromU8(unzipSync((await send("owner", "jats", drawn)).data)["embeds.jats.xml"]);
  check("JATS: figures and tables, escaped", jats.includes('<graphic xlink:href="figures/figure-1.png"/>') && jats.includes("<table-wrap") && jats.includes("50% of &lt;all&gt;"));

  /* ── missing or bad input ── */
  const without = strFromU8(unzipSync((await send("owner", "docx")).data)["word/document.xml"]);
  check("an undrawn figure leaves a note, not a gap", without.includes("the picture could not be included"));
  const junk = await send("owner", "docx", { [flow.id]: Buffer.from("not a png"), [image.id]: Buffer.from("nope") });
  check("a broken picture is refused, the export still works", junk.status === 200 && strFromU8(unzipSync(junk.data)["word/document.xml"]).includes("could not be included"));
  const everything = JSON.stringify([xml, all, source, mdText, jats]);
  check("another project's figure is never included", !everything.includes("SECRETCELL") && xml.includes("[Missing figure"));
  check("outsiders can't export", (await send("outsider", "docx", drawn)).status === 404);
  check("oversized pictures are refused", (await send("owner", "docx", { [flow.id]: Buffer.alloc(2_200_000) })).status === 413);

  /* ── citation styles ── */
  const papers = (await call("owner", "GET", P)).body.papers;
  const [one, two] = papers;
  const entry = (p, i) => `${i}. ${p.authors[0]} (${p.year}). *${p.title}*.`;
  const cited = `# T\n\nFirst [2]. Then [1, 2].\n\n## References\n\n${entry(one, 1)}\n${entry(two, 2)}`;
  await call("owner", "PATCH", `${P}/manuscript`, { markdown: cited });
  const setStyle = (who, citationStyle) => call(who, "PATCH", P, { citationStyle });
  const text = async (format) => new TextDecoder().decode((await send("owner", format)).data);
  const word = async () => strFromU8(unzipSync((await send("owner", "docx")).data)["word/document.xml"]).replace(/<[^>]+>/g, "|");
  check("viewers can't change the style, unknown styles are refused", (await setStyle("vera", "apa")).status === 403 && (await setStyle("owner", "nope")).status === 400);
  await setStyle("owner", "apa");
  const apa = await text("md");
  check("APA: author and year in the text, and in the list", /First \(.+?, \d{4}\)\./.test(apa) && apa.includes(`(${one.year}`) && !/\[\d\]/.test(apa), apa.slice(0, 300));
  check("APA: same in Word and LaTeX", /First \(.+?, \d{4}\)\./.test((await word()).replace(/\|/g, "")) && /First \(.+?, \d{4}\)\./.test(await text("tex")));
  await setStyle("owner", "ama");
  check("AMA: superscripts, renumbered by first use", (await text("md")).includes("First.<sup>1</sup> Then.<sup>1</sup><sup>,</sup><sup>2</sup>") && (await text("tex")).includes("First.\\textsuperscript{1}"));
  const amaPdf = (await extractText((await send("owner", "pdf")).data, { mergePages: true })).text.replace(/\s+/g, " ");
  check("AMA: PDF draws them too", /First\.\s?1/.test(amaPdf) && !/[\u0001\u0002?]\s?1/.test(amaPdf), amaPdf.slice(0, 120));
  const amaJats = await text("jats");
  check("JATS: citations link to entries that exist", [...amaJats.matchAll(/rid="(ref-\d+)"/g)].length === 3 && [...amaJats.matchAll(/rid="(ref-\d+)"/g)].every(([, r]) => amaJats.includes(`<ref id="${r}">`)));
  await setStyle("owner", null);
  check("no style gives back the text as written", (await text("md")).trim() === cited);

  /* ── older drafts ── */
  await call("owner", "PATCH", `${P}/manuscript`, { markdown: "# Old\n\n## Figures\n\n**Figure 1. Study flow.** Caption" });
  const plain = await fetch(`http://localhost:${PORT}${P}/export?format=md`);
  check("drafts without embeds export as before", plain.headers.get("content-type").startsWith("text/markdown") && (await plain.text()).includes("**Figure 1. Study flow.**"));
  await call("owner", "DELETE", P);
  await call("outsider", "DELETE", `/api/projects/${other}`);
} catch (e) {
  crash(e);
} finally {
  people?.stop();
}
finish();
