/**
 * Free, no-key company research lookup.
 * Sources: Yahoo Finance chart/search, SEC EDGAR, Wikipedia.
 * Missing fields stay null — callers must display 未取得 / unavailable.
 */

const UA = 'MarcoDashboard/1.0 (https://github.com/wasahin/Marco-dashboard; educational research panel)';
const SEC_UA = 'MarcoDashboard research contact@marco-dashboard.local';

function jsonSafe(value) {
    return value === undefined ? null : value;
}

async function fetchJson(url, headers = {}) {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers } });
    if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        err.status = res.status;
        throw err;
    }
    return res.json();
}

function looksLikeTicker(q) {
    return /^[A-Za-z][A-Za-z0-9.\-]{0,9}$/.test(q.trim());
}

function isoFromUnix(sec) {
    if (!Number.isFinite(sec)) return null;
    return new Date(sec * 1000).toISOString();
}

function pickLatestAnnual(units) {
    if (!Array.isArray(units) || units.length === 0) return null;
    const annual = units.filter(x => x && Number.isFinite(x.val) && (x.fp === 'FY' || x.form === '10-K' || x.form === '20-F' || x.form === '40-F'));
    const pool = annual.length ? annual : units.filter(x => x && Number.isFinite(x.val));
    if (!pool.length) return null;
    return pool[pool.length - 1];
}

async function yahooSearch(query) {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`;
    const data = await fetchJson(url, { 'User-Agent': 'Mozilla/5.0' });
    const quotes = Array.isArray(data.quotes) ? data.quotes : [];
    const equity = quotes.find(q => q && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF') && q.symbol);
    return equity || quotes.find(q => q && q.symbol) || null;
}

async function yahooChart(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1mo`;
    const data = await fetchJson(url, { 'User-Agent': 'Mozilla/5.0' });
    const result = data?.chart?.result?.[0];
    if (!result) throw new Error('No Yahoo chart result');
    return result;
}

async function secTickerMap() {
    return fetchJson('https://www.sec.gov/files/company_tickers.json', { 'User-Agent': SEC_UA });
}

function findCik(map, ticker) {
    const want = String(ticker || '').toUpperCase();
    for (const row of Object.values(map || {})) {
        if (row && String(row.ticker).toUpperCase() === want) {
            return { cik: String(row.cik_str).padStart(10, '0'), title: row.title || null };
        }
    }
    return null;
}

async function secConcept(cik, taxonomy, tag) {
    const url = `https://data.sec.gov/api/xbrl/companyconcept/CIK${cik}/${taxonomy}/${tag}.json`;
    try {
        return await fetchJson(url, { 'User-Agent': SEC_UA });
    } catch (err) {
        if (err.status === 404) return null;
        throw err;
    }
}

async function wikipediaSummary(title) {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    try {
        return await fetchJson(url);
    } catch {
        return null;
    }
}

async function wikipediaSearch(query) {
    const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json`;
    try {
        const data = await fetchJson(url);
        const titles = Array.isArray(data?.[1]) ? data[1] : [];
        return titles[0] || null;
    } catch {
        return null;
    }
}

function monthPerformance(chart) {
    const ts = chart.timestamp || [];
    const closes = chart.indicators?.quote?.[0]?.close || [];
    const points = [];
    for (let i = 0; i < ts.length; i++) {
        if (Number.isFinite(closes[i])) points.push({ t: ts[i], close: closes[i] });
    }
    if (points.length < 2) return null;
    const first = points[0];
    const last = points[points.length - 1];
    if (!first.close) return null;
    return {
        pct: ((last.close - first.close) / first.close) * 100,
        startPrice: first.close,
        endPrice: last.close,
        startDate: isoFromUnix(first.t),
        endDate: isoFromUnix(last.t),
        sessions: points.length,
        definition: 'Price return from first to last available daily close in the Yahoo 1-month chart window; not dividend-adjusted total return.'
    };
}

function compactMoney(v) {
    if (!Number.isFinite(v)) return null;
    const abs = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (abs >= 1e12) return sign + (abs / 1e12).toFixed(2) + 'T';
    if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + 'M';
    return String(v);
}

function buildTakeaway(payload) {
    const bits = [];
    if (payload.price?.value != null) {
        bits.push(`Spot ${payload.price.value} ${payload.price.currency || ''}`.trim() + (payload.price.asOf ? ` as of ${payload.price.asOf}` : ''));
    }
    if (payload.monthPerformance?.pct != null) {
        const pct = payload.monthPerformance.pct;
        bits.push(`1-month price return ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`);
    }
    if (payload.netIncome?.value != null) {
        bits.push(`latest reported net income ${compactMoney(payload.netIncome.value)} ${payload.netIncome.unit || 'USD'} (${payload.netIncome.period || 'period 未取得'})`);
    }
    if (!bits.length) return null;
    return bits.join('. ') + '. Context only — not a VCP entry signal.';
}

export async function researchCompany(query) {
    const q = String(query || '').trim();
    if (!q) {
        return { ok: false, error: 'Enter a company name or ticker.' };
    }

    const out = {
        ok: true,
        query: q,
        resolved: { ticker: null, name: null, exchange: null, sector: null, industry: null, quoteType: null },
        business: { text: null, source: null, sourceUrl: null, date: null },
        howMakesMoney: { text: null, source: null, sourceUrl: null, date: null },
        marketCap: { value: null, currency: null, derived: false, formula: null, source: null, date: null, shares: null, sharesDate: null },
        netIncome: { value: null, unit: 'USD', period: null, form: null, filed: null, source: null, sourceUrl: null },
        price: { value: null, currency: null, asOf: null, source: null, sourceUrl: null },
        monthPerformance: null,
        takeaway: null,
        limitations: []
    };

    let quote = null;
    try {
        quote = await yahooSearch(q);
    } catch (err) {
        out.limitations.push('Yahoo Finance search unavailable: ' + err.message);
    }

    let ticker = quote?.symbol || (looksLikeTicker(q) ? q.toUpperCase() : null);
    if (quote) {
        out.resolved.ticker = quote.symbol || null;
        out.resolved.name = quote.longname || quote.shortname || null;
        out.resolved.exchange = quote.exchDisp || quote.exchange || null;
        out.resolved.sector = quote.sectorDisp || quote.sector || null;
        out.resolved.industry = quote.industryDisp || quote.industry || null;
        out.resolved.quoteType = quote.quoteType || null;
    }

    let chart = null;
    if (ticker) {
        try {
            chart = await yahooChart(ticker);
            const meta = chart.meta || {};
            out.resolved.ticker = meta.symbol || ticker;
            out.resolved.name = out.resolved.name || meta.longName || meta.shortName || null;
            if (Number.isFinite(meta.regularMarketPrice)) {
                out.price = {
                    value: meta.regularMarketPrice,
                    currency: meta.currency || null,
                    asOf: isoFromUnix(meta.regularMarketTime),
                    source: 'Yahoo Finance chart API',
                    sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(out.resolved.ticker)}`
                };
            }
            const perf = monthPerformance(chart);
            if (perf) {
                out.monthPerformance = {
                    ...perf,
                    source: 'Yahoo Finance chart API (1mo daily closes)',
                    sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(out.resolved.ticker)}`
                };
            } else {
                out.limitations.push('Last-month performance 未取得: Yahoo chart did not return two valid closes.');
            }
        } catch (err) {
            out.limitations.push('Yahoo Finance chart unavailable: ' + err.message);
        }
    } else {
        out.limitations.push('Ticker 未取得 from Yahoo Finance search.');
    }

    // SEC fundamentals for US-listed names
    if (out.resolved.ticker) {
        try {
            const map = await secTickerMap();
            const found = findCik(map, out.resolved.ticker);
            if (!found) {
                out.limitations.push('SEC CIK 未取得 for this ticker (non-US listing or not in company_tickers.json).');
            } else {
                out.resolved.name = out.resolved.name || found.title;
                const ni = await secConcept(found.cik, 'us-gaap', 'NetIncomeLoss');
                const niRow = pickLatestAnnual(ni?.units?.USD);
                if (niRow) {
                    out.netIncome = {
                        value: niRow.val,
                        unit: 'USD',
                        period: niRow.start && niRow.end ? `${niRow.start} to ${niRow.end}` : (niRow.end || null),
                        form: niRow.form || null,
                        filed: niRow.filed || null,
                        fy: niRow.fy || null,
                        fp: niRow.fp || null,
                        source: 'SEC EDGAR companyconcept NetIncomeLoss',
                        sourceUrl: `https://data.sec.gov/api/xbrl/companyconcept/CIK${found.cik}/us-gaap/NetIncomeLoss.json`
                    };
                } else {
                    out.limitations.push('Net income 未取得 from SEC EDGAR.');
                }

                let sharesRow = null;
                const dei = await secConcept(found.cik, 'dei', 'EntityCommonStockSharesOutstanding');
                sharesRow = pickLatestAnnual(dei?.units?.shares) || (dei?.units?.shares || []).filter(x => Number.isFinite(x.val)).slice(-1)[0] || null;
                if (!sharesRow) {
                    const gaapShares = await secConcept(found.cik, 'us-gaap', 'CommonStockSharesOutstanding');
                    sharesRow = pickLatestAnnual(gaapShares?.units?.shares) || (gaapShares?.units?.shares || []).filter(x => Number.isFinite(x.val)).slice(-1)[0] || null;
                }
                if (sharesRow && Number.isFinite(out.price.value)) {
                    out.marketCap = {
                        value: out.price.value * sharesRow.val,
                        currency: out.price.currency,
                        derived: true,
                        formula: 'Yahoo spot price × SEC shares outstanding',
                        source: 'Derived from Yahoo Finance chart price and SEC EDGAR shares outstanding',
                        date: out.price.asOf,
                        shares: sharesRow.val,
                        sharesDate: sharesRow.end || sharesRow.filed || null,
                        sharesSource: dei ? 'dei:EntityCommonStockSharesOutstanding' : 'us-gaap:CommonStockSharesOutstanding'
                    };
                } else {
                    out.limitations.push('Market cap 未取得: need both a spot price and SEC shares outstanding.');
                }
            }
        } catch (err) {
            out.limitations.push('SEC EDGAR unavailable: ' + err.message);
        }
    }

    const wikiQuery = out.resolved.name || (out.resolved.ticker ? out.resolved.ticker : null);
    let wikiTitle = wikiQuery ? await wikipediaSearch(wikiQuery) : null;
    if (!wikiTitle && out.resolved.ticker) wikiTitle = await wikipediaSearch(out.resolved.ticker);
    if (wikiTitle && out.resolved.name) {
        const a = wikiTitle.toLowerCase();
        const b = out.resolved.name.toLowerCase();
        if (!a.includes(b.split(' ')[0]) && !b.includes(a.split(' ')[0])) wikiTitle = null;
    }
    if (!out.resolved.ticker && !out.resolved.name) {
        out.limitations.push('Wikipedia lookup skipped because no company or ticker was resolved.');
        wikiTitle = null;
    }
    if (wikiTitle) {
        const summary = await wikipediaSummary(wikiTitle);
        if (summary?.extract) {
            out.business = {
                text: summary.extract,
                source: 'Wikipedia REST summary',
                sourceUrl: summary.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(wikiTitle)}`,
                date: summary.timestamp || null
            };
            const extract = summary.extract;
            const moneyish = /revenue|sales|sells|products|services|subscription|advertis|hardware|software/i.test(extract);
            if (moneyish) {
                out.howMakesMoney = {
                    text: extract,
                    source: 'Wikipedia REST summary (first paragraph; not a 10-K segment table)',
                    sourceUrl: out.business.sourceUrl,
                    date: summary.timestamp || null
                };
            } else {
                out.limitations.push('How the company makes money 未取得: Wikipedia summary did not describe products, services, or revenue.');
            }
        } else {
            out.limitations.push('Wikipedia summary 未取得.');
        }
    } else {
        out.limitations.push('Wikipedia page 未取得 for this query.');
    }

    if (!out.business.text && (out.resolved.sector || out.resolved.industry)) {
        out.business = {
            text: [out.resolved.sector, out.resolved.industry].filter(Boolean).join(' · '),
            source: 'Yahoo Finance search classification',
            sourceUrl: out.resolved.ticker ? `https://finance.yahoo.com/quote/${encodeURIComponent(out.resolved.ticker)}` : null,
            date: null
        };
    }

    out.takeaway = buildTakeaway(out);
    out.resolved = Object.fromEntries(Object.entries(out.resolved).map(([k, v]) => [k, jsonSafe(v)]));
    return out;
}
