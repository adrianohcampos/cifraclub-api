const http = require('node:http');
const cifraHandler = require('./api/cifra');

const PORT = process.env.PORT || 3000;

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (parsedUrl.pathname !== '/api/cifra') {
    return sendJson(res, 404, { error: 'Rota não encontrada' });
  }

  // Adapta a requisição e resposta HTTP para o formato que a função serverless espera
  const adaptedReq = {
    query: Object.fromEntries(parsedUrl.searchParams),
    method: req.method,
    headers: req.headers
  };

  const adaptedRes = {
    get statusCode() {
      return res.statusCode;
    },
    set statusCode(code) {
      res.statusCode = code;
    },
    setHeader: (name, value) => res.setHeader(name, value),
    status: (statusCode) => {
      res.statusCode = statusCode;
      return adaptedRes;
    },
    json: (data) => sendJson(res, res.statusCode, data),
    end: (body) => res.end(body)
  };

  try {
    await cifraHandler(adaptedReq, adaptedRes);
  } catch (e) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: `Erro interno no servidor: ${e.message}` });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  console.log(`Teste a API em: http://localhost:${PORT}/api/cifra?artist=legiao-urbana&song=tempo-perdido`);
});
