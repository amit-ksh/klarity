/* A small stand-in for the Zotero and Mendeley APIs, keeping its library in memory. */
import { createServer } from "node:http";

export async function fakeReferences() {
  const state = { zotero: [], mendeley: [], folder: new Set(), requests: [], failFolder: 0, refreshed: 0 };
  let next = 0;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url, "http://fake");
      state.requests.push(`${req.method} ${url.pathname}`);
      const send = (body, status = 200, headers = {}) => res.writeHead(status, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(body));
      const base = `http://localhost:${server.address().port}`;

      /* Zotero */
      const key = req.headers["zotero-api-key"];
      if (url.pathname === "/keys/current") {
        if (key === "goodkey0goodkey0") return send({ userID: 7, username: "ana", access: { user: { library: true, write: true } } });
        if (key === "readonly0readonly") return send({ userID: 7, username: "ana", access: { user: { library: true } } });
        return send({}, 403);
      }
      if (url.pathname.startsWith("/users/7/")) {
        if (key !== "goodkey0goodkey0") return send({}, 403);
        if (url.pathname.endsWith("/collections")) return send([{ key: "COLL", data: { name: "Thesis" } }]);
        if (url.pathname === "/users/7/collections/COLL/items/top") {
          const start = Number(url.searchParams.get("start") ?? 0);
          const page = state.zotero.slice(start, start + 2); // tiny pages, to exercise paging
          const link = start + 2 < state.zotero.length ? { Link: `<${base}${url.pathname}?limit=100&start=${start + 2}>; rel="next"` } : {};
          return send(page, 200, link);
        }
        if (req.method === "POST" && url.pathname === "/users/7/items") {
          const success = {};
          for (const [i, data] of JSON.parse(raw).entries()) {
            if (/refuse me/.test(data.title)) continue;
            success[i] = `NEW${++next}`;
            state.zotero.push({ key: success[i], data });
          }
          return send({ success, failed: {} });
        }
        return send({}, 404);
      }

      /* Mendeley */
      if (url.pathname === "/oauth/token") {
        if (raw.includes("code=bad")) return send({}, 400);
        state.refreshed++;
        return send({ access_token: "token", refresh_token: "refresh", expires_in: 3600 });
      }
      if (req.headers.authorization !== "Bearer token") return send({}, 401);
      if (url.pathname === "/folders") return send([{ id: "F", name: "Reading" }]);
      if (url.pathname === "/folders/F/documents") {
        if (req.method === "GET") return send([...state.folder].map((id) => ({ id })));
        if (state.failFolder-- > 0) return send({}, 500);
        state.folder.add(JSON.parse(raw).id);
        return res.writeHead(201).end();
      }
      if (url.pathname === "/documents") {
        if (req.method === "GET") return send(state.mendeley);
        const doc = { id: `doc${++next}`, ...JSON.parse(raw) };
        state.mendeley.push(doc);
        return send(doc, 201);
      }
      send({}, 404);
    });
  });
  await new Promise((r) => server.listen(0, r));
  return { state, url: `http://localhost:${server.address().port}`, close: () => server.close() };
}
