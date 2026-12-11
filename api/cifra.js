const axios = require('axios');
const cheerio = require('cheerio');

const CIFRACLUB_URL = "https://www.cifraclub.com/";

class CifraClub {
    constructor() {
        this.session = axios.create({
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
                'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
                'Referer': 'https://www.google.com/',
                'Upgrade-Insecure-Requests': '1',
                'Sec-Fetch-Dest': 'document',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': 'cross-site',
                'Sec-Fetch-User': '?1',
                'sec-ch-ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"Windows"'
            },
            // Accept-Encoding fica a cargo do axios, que sabe descompactar o que anuncia.
            responseType: 'text',
            timeout: 10000 // 10 segundos
        });
    }

    async cifra(artist, song) {
        const result = {
            artist: artist,
            name: song,
            cifraclub_url: `${CIFRACLUB_URL}${artist}/${song}/`,
            error: null
        };

        try {
            const response = await this.session.get(result.cifraclub_url, {
                maxRedirects: 5
            });

            // Se houve redirecionamento, usar a URL final
            const finalUrl = response.request?.res?.responseUrl;
            if (finalUrl && finalUrl !== result.cifraclub_url) {
                result.cifraclub_url = finalUrl;
            }

            const $ = cheerio.load(response.data);

            this.getDetails(result, $);
            this.getCifra(result, $);
        } catch (e) {
            result.error = e.message;
            if (e.response) result.upstream_status = e.response.status;
        }

        return result;
    }

    getDetails(result, $) {
        try {
            const titleElem = $('h1.t1').first().text().trim();
            if (titleElem) result.name = titleElem;

            const artistElem = $('h2.t3').first().text().trim();
            if (artistElem) result.artist = artistElem;

            const playerPlaceholder = $('div.player-placeholder img').attr('src');
            if (playerPlaceholder && playerPlaceholder.includes('/vi/')) {
                const cod = playerPlaceholder.split('/vi/')[1].split('/')[0];
                if (cod) result.youtube_url = `https://www.youtube.com/watch?v=${cod}`;
            }
        } catch (e) {
            if (!result.error) result.error = `Erro ao obter detalhes: ${e.message}`;
        }
    }

    getCifra(result, $) {
        try {
            let cifraContent = $('div.cifra_cnt');
            if (!cifraContent.length) cifraContent = $('pre.js-tab-content');
            if (!cifraContent.length) cifraContent = $('pre').first();

            if (cifraContent.length) {
                let preTag = cifraContent.find('pre');
                if (!preTag.length) preTag = cifraContent;

                const cifraText = preTag.first().text().trim();
                if (cifraText) {
                    result.cifra = cifraText.split(/\r?\n/).filter(line => line.trim());
                } else {
                    result.error = "Cifra não encontrada";
                }
            } else {
                result.error = "Conteúdo da cifra não encontrado";
            }
        } catch (e) {
            if (!result.error) result.error = `Erro ao obter cifra: ${e.message}`;
        }
    }
}

const cifraClub = new CifraClub();

function sanitizeInput(input) {
    if (typeof input !== 'string') return '';

    // Remover acentos
    const withoutAccents = input.normalize('NFD').replace(/[̀-ͯ]/g, '');

    return withoutAccents
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, ''); // Remove hífens no início/fim
}

// Função exportada para Vercel
async function handler(req, res) {
    // Suporte a CORS básico
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        return res.end();
    }

    if (req.method && req.method !== 'GET') {
        res.setHeader('Allow', 'GET, OPTIONS');
        return res.status(405).json({ error: "Método não permitido. Use GET." });
    }

    // Rate limiting básico (não usa express-rate-limit, pois é serverless)
    // Para um controle mais robusto, use um serviço externo ou banco de dados
    const { artist, song } = req.query || {};

    if (!artist || !song) {
        return res.status(400).json({
            error: "Os parâmetros 'artist' e 'song' são obrigatórios."
        });
    }

    const sanitizedArtist = sanitizeInput(artist);
    const sanitizedSong = sanitizeInput(song);

    if (!sanitizedArtist || !sanitizedSong) {
        return res.status(400).json({
            error: "Parâmetros inválidos após sanitização."
        });
    }

    try {
        const result = await cifraClub.cifra(sanitizedArtist, sanitizedSong);

        if (!result.error) {
            // Remover propriedades null ou undefined
            Object.keys(result).forEach(key =>
                (result[key] === null || result[key] === undefined) && delete result[key]
            );

            // Adicionar metadados úteis
            result.timestamp = new Date().toISOString();
            result.source = "CifraClub API";
        }

        res.status(200).json(result);
    } catch (e) {
        res.status(500).json({
            error: `Erro interno no servidor: ${e.message}`
        });
    }
}

module.exports = handler;
module.exports.CifraClub = CifraClub;
module.exports.cifraClub = cifraClub;
module.exports.sanitizeInput = sanitizeInput;
