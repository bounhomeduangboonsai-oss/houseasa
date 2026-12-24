// ເຊີບເວີ Firestore REST ຈຳລອງ (ສະເພາະຄຳສັ່ງທີ່ແອັບໃຊ້) ກວດເງື່ອນໄຂ precondition ຄືຂອງຈິງ
import http from 'node:http';

export async function mockFirestore() {
  const docs = new Map(); let tick = 0;
  const calls = { runQuery: 0, writes: 0 };
  const stamp = () => new Date(1.7e12 + ++tick).toISOString().replace('Z', String(tick).padStart(3, '0') + 'Z');
  const srv = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = b ? JSON.parse(b) : null, u = new URL(req.url, 'http://x');
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const root = /^\/v1\/(projects\/[^/]+\/databases\/\(default\)\/documents)(.*)$/.exec(u.pathname);
    if (!root) return send(404, {});
    const rest = decodeURIComponent(root[2]);
    if (rest === ':listCollectionIds') return send(200, { collectionIds: [...new Set([...docs.keys()].map((k) => k.split('/')[1]))] });
    if (rest === ':runQuery') {
      calls.runQuery++;
      const t = body.structuredQuery.from[0].collectionId;
      const hit = [...docs].filter(([k]) => k.startsWith(`/${t}/`)).sort((a, c) => (a[0] < c[0] ? -1 : 1));
      return send(200, hit.length ? hit.map(([, d]) => ({ document: d })) : [{ readTime: stamp() }]);
    }
    if (req.method === 'POST') {
      const k = rest + '/' + u.searchParams.get('documentId');
      if (docs.has(k)) return send(409, { error: { status: 'ALREADY_EXISTS' } });
      const d = { name: root[1] + k, fields: body.fields, updateTime: stamp() }; docs.set(k, d); calls.writes++; return send(200, d);
    }
    const d = docs.get(rest);
    if (req.method === 'GET') return d ? send(200, d) : send(404, {});
    if (req.method === 'DELETE') { docs.delete(rest); return send(200, {}); }
    if (req.method === 'PATCH') {
      if (!d) return send(404, { error: { status: 'NOT_FOUND' } });
      const want = u.searchParams.get('currentDocument.updateTime');
      if (want && want !== d.updateTime) return send(400, { error: { status: 'FAILED_PRECONDITION' } });
      const n = { ...d, fields: { ...d.fields }, updateTime: stamp() };
      for (const f of u.searchParams.getAll('updateMask.fieldPaths')) n.fields[f] = body.fields[f];
      docs.set(rest, n); calls.writes++; return send(200, n);
    }
    send(400, {});
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const s = (v) => (Number.isInteger(v) ? { integerValue: String(v) } : { stringValue: String(v) });
  return {
    host: '127.0.0.1:' + srv.address().port, docs, calls,
    put(t, id, rec) { docs.set(`/${t}/${id}`, { name: `projects/emulator/databases/(default)/documents/${t}/${id}`, updateTime: stamp(), fields: Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, s(v)])) }); },
    close: () => { srv.closeAllConnections(); srv.close(); }
  };
}
