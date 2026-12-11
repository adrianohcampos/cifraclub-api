const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const handler = require('../api/cifra');
const { cifraClub, sanitizeInput } = handler;

const SAMPLE_HTML = `
<html><body>
  <h1 class="t1">The Scientist</h1>
  <h2 class="t3"><a>Coldplay</a></h2>
  <div class="player-placeholder"><img src="https://i.ytimg.com/vi/RB-RcX5DS5A/hqdefault.jpg"></div>
  <div class="cifra_cnt"><pre>[Intro] Dm7  Bb  F

Dm7         Bb
Come up to meet you
</pre></div>
</body></html>`;

function fakeRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; this.ended = true; return this; },
    end() { this.ended = true; return this; }
  };
  return res;
}

function stubGet(t, impl) {
  const original = cifraClub.session.get;
  cifraClub.session.get = impl;
  t.after(() => { cifraClub.session.get = original; });
}

test('sanitizeInput remove acentos e normaliza', () => {
  assert.equal(sanitizeInput('Legião Urbana'), 'legiao-urbana');
  assert.equal(sanitizeInput('  --The Scientist!-- '), 'the-scientist');
  assert.equal(sanitizeInput('../../etc'), 'etc');
  assert.equal(sanitizeInput(undefined), '');
  assert.equal(sanitizeInput(['a']), '');
});

test('retorna a cifra quando o HTML é válido', async (t) => {
  let requestedUrl;
  stubGet(t, async (url) => {
    requestedUrl = url;
    return { data: SAMPLE_HTML, request: { res: { responseUrl: url } } };
  });

  const res = fakeRes();
  await handler({ method: 'GET', query: { artist: 'Coldplay', song: 'The Scientist' } }, res);

  assert.equal(requestedUrl, 'https://www.cifraclub.com/coldplay/the-scientist/');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.name, 'The Scientist');
  assert.equal(res.body.artist, 'Coldplay');
  assert.equal(res.body.youtube_url, 'https://www.youtube.com/watch?v=RB-RcX5DS5A');
  assert.deepEqual(res.body.cifra, ['[Intro] Dm7  Bb  F', 'Dm7         Bb', 'Come up to meet you']);
  assert.equal(res.body.error, undefined);
  assert.equal(res.body.source, 'CifraClub API');
});

test('expõe o status do Cifra Club quando a requisição falha', async (t) => {
  stubGet(t, async () => {
    const err = new Error('Request failed with status code 403');
    err.response = { status: 403 };
    throw err;
  });

  const res = fakeRes();
  await handler({ method: 'GET', query: { artist: 'coldplay', song: 'the-scientist' } }, res);

  assert.equal(res.body.error, 'Request failed with status code 403');
  assert.equal(res.body.upstream_status, 403);
});

test('usa o primeiro <pre> quando não há contêiner conhecido', async (t) => {
  stubGet(t, async (url) => ({ data: '<html><pre>C  G\nLinha</pre><pre>outro</pre></html>', request: { res: { responseUrl: url } } }));

  const res = fakeRes();
  await handler({ method: 'GET', query: { artist: 'a', song: 'b' } }, res);
  assert.deepEqual(res.body.cifra, ['C  G', 'Linha']);
});

test('informa quando a página não tem cifra', async (t) => {
  stubGet(t, async (url) => ({ data: '<html><h1 class="t1">X</h1></html>', request: { res: { responseUrl: url } } }));

  const res = fakeRes();
  await handler({ method: 'GET', query: { artist: 'a', song: 'b' } }, res);
  assert.equal(res.body.error, 'Conteúdo da cifra não encontrado');
});

test('valida parâmetros e métodos', async () => {
  let res = fakeRes();
  await handler({ method: 'GET', query: {} }, res);
  assert.equal(res.statusCode, 400);

  res = fakeRes();
  await handler({ method: 'GET', query: { artist: '!!!', song: '???' } }, res);
  assert.equal(res.statusCode, 400);

  res = fakeRes();
  await handler({ method: 'POST', query: { artist: 'a', song: 'b' } }, res);
  assert.equal(res.statusCode, 405);

  res = fakeRes();
  await handler({ method: 'OPTIONS', query: {} }, res);
  assert.equal(res.statusCode, 204);
  assert.ok(res.ended);
});

test('server.js responde pelo adaptador HTTP local', async (t) => {
  stubGet(t, async (url) => ({ data: SAMPLE_HTML, request: { res: { responseUrl: url } } }));

  process.env.PORT = '0';
  const originalListen = http.Server.prototype.listen;
  let server;
  http.Server.prototype.listen = function (...args) {
    server = this;
    return originalListen.apply(this, args);
  };
  const originalLog = console.log;
  console.log = () => {};
  t.after(() => {
    http.Server.prototype.listen = originalListen;
    console.log = originalLog;
    server?.close();
  });

  require('../server');
  await new Promise((resolve) => server.listening ? resolve() : server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const ok = await fetch(`${base}/api/cifra?artist=coldplay&song=the-scientist`);
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.name, 'The Scientist');

  const notFound = await fetch(`${base}/outra`);
  assert.equal(notFound.status, 404);

  const options = await fetch(`${base}/api/cifra`, { method: 'OPTIONS' });
  assert.equal(options.status, 204);
});
