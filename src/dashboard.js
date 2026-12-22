(() => {
  'use strict';

  const UNAVAILABLE = 'unavailable / 未取得';
  const FILES = {
    market: 'data/market-data.json',
    overview: 'data/overview.json',
    positioning: 'data/positioning-percentiles.json',
    crowded: 'data/crowded-trades.json',
    hedge: 'data/hedge-fund-exposure.json',
    health: 'data/health.json'
  };

  const THRESHOLDS = {
    bofa: { bear: v => v >= 8, bull: v => v <= 2 },
    fearGreed: { bear: v => v >= 60, bull: v => v <= 20 },
    vix: { bear: v => v >= 30, bull: v => v <= 15 },
    cta: { bear: v => v >= 70, bull: v => v <= 30 },
    cash: { bear: v => v < 4, bull: v => v >= 5.5 },
    sox: { bear: v => v >= 10, bull: v => v <= 3 }
  };

  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v));

  function fmtNum(v, digits) {
    if (isMissing(v) || typeof v !== 'number') return UNAVAILABLE;
    if (digits == null) return String(v);
    return v.toFixed(digits);
  }

  function fmtPct(v, digits = 2) {
    if (isMissing(v) || typeof v !== 'number') return UNAVAILABLE;
    const sign = v > 0 ? '+' : '';
    return sign + v.toFixed(digits) + '%';
  }

  function statusFor(key, value) {
    const rule = THRESHOLDS[key];
    if (!rule || isMissing(value) || typeof value !== 'number') return null;
    if (rule.bear(value)) return 'bearish';
    if (rule.bull(value)) return 'bullish';
    return 'neutral';
  }

  function badge(status, unscored) {
    if (unscored) return '<span class="status-badge status-neutral">Unscored</span>';
    if (!status) return `<span class="status-badge status-neutral">${UNAVAILABLE}</span>`;
    const label = status.charAt(0).toUpperCase() + status.slice(1);
    return `<span class="status-badge status-${esc(status)}">${esc(label)}</span>`;
  }

  function staleFlag(metric) {
    const text = `${metric?.description || ''} ${metric?.note || ''} ${metric?.period || ''}`;
    return /\bSTALE\b/i.test(text) || metric?._stale === true || metric?.stale === true;
  }

  function sourceBits(metric) {
    const desc = metric?.description || '';
    const urlMatch = desc.match(/https?:\/\/[^\s)]+/);
    return {
      description: desc,
      url: urlMatch ? urlMatch[0] : null
    };
  }

  function metricBlock(opts) {
    const {
      label, valueHtml, unit, status, unscored, stale, description, extra
    } = opts;
    return `<article class="metric-item">
      <div class="metric-header">
        <span class="metric-label">${esc(label)} ${badge(status, unscored)}</span>
        ${stale ? '<span class="stale-pill">STALE</span>' : ''}
      </div>
      <p class="metric-value">${valueHtml}${unit ? `<span class="metric-unit">${esc(unit)}</span>` : ''}</p>
      ${description ? `<details class="metric-source"><summary>Source / definition</summary><p class="metric-description">${esc(description)}</p></details>` : ''}
      ${extra || ''}
    </article>`;
  }

  function displayMetricValue(metric, digits) {
    if (!metric || isMissing(metric.value)) return UNAVAILABLE;
    if (typeof metric.value === 'number') return fmtNum(metric.value, digits);
    return esc(metric.value);
  }

  async function loadJson(path) {
    const res = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error(path + ' HTTP ' + res.status);
    return res.json();
  }

  function asOfFrom(market, overview) {
    return market?.asOf || market?.lastUpdated || overview?.priceAsOf || null;
  }

  function regimeColour(level, title) {
    const lvl = String(level || '').toLowerCase();
    if (/\b(high|red)\b/.test(lvl) || lvl.includes('high-risk')) return 'red';
    if (/\b(low|green)\b/.test(lvl) || lvl.includes('low-risk')) return 'green';
    if (/\b(medium|yellow)\b/.test(lvl) || lvl.includes('medium-risk')) return 'yellow';
    const t = String(title || '').toLowerCase();
    if (/\bred zone\b/.test(t) || /\bred\b/.test(t)) return 'red';
    if (/\bgreen zone\b/.test(t) || /\bgreen\b/.test(t)) return 'green';
    return 'yellow';
  }

  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function renderRegime(market, asOf) {
    const regime = market?.regime || {};
    const colour = regimeColour(regime.level, regime.title);
    const title = regime.title || UNAVAILABLE;
    const advice = regime.advice || UNAVAILABLE;
    const details = Array.isArray(regime.details) ? regime.details : [];
    const lightClass = colour === 'red' ? 'regime-red' : colour === 'green' ? 'regime-green' : 'regime-yellow';
    const badgeClass = colour === 'red' ? 'status-bearish' : colour === 'green' ? 'status-bullish' : 'status-neutral';
    return `<section class="regime-hero card" id="regimeHero">
      <div class="regime-hero-top">
        <div class="regime-light ${lightClass}" id="regimeLight" aria-hidden="true"></div>
        <div>
          <p class="card-category">Regime conclusion · from data file</p>
          <h2 class="regime-title" id="regimeTitle">${esc(title)}</h2>
          <span class="status-badge ${badgeClass}" id="regimeBadge">${esc(regime.level || colour)}</span>
          <p class="regime-score" id="regimeScore">Score: unverified — data file does not publish a verified total. Legacy colour is shown as stored.</p>
          <p class="asof-line">Data as-of: <strong id="regimeAsOf">${esc(asOf || UNAVAILABLE)}</strong>${market?.asOfBasis ? ' · ' + esc(market.asOfBasis) : ''}</p>
        </div>
      </div>
      <div class="regime-advice" id="regimeAdvice">${linkify(advice)}</div>
      ${details.length ? `<ul class="regime-details">${details.map(d => `<li>${linkify(d)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  function renderSentiment(m) {
    const items = [
      ['fearGreed', 'CNN Fear & Greed', 0, '/100'],
      ['bofa', 'BofA Bull & Bear', 1, '/10'],
      ['aaii', 'AAII Bull-Bear Spread', 1, '%'],
      ['vix', 'VIX Index', 2, '']
    ];
    return items.map(([key, label, digits, unit]) => {
      const metric = m?.[key];
      const scored = Boolean(THRESHOLDS[key]);
      const status = scored ? statusFor(key, metric?.value) : null;
      const valueHtml = key === 'aaii' && !isMissing(metric?.value)
        ? ((metric.value > 0 ? '+' : '') + fmtNum(metric.value, digits))
        : displayMetricValue(metric, digits);
      return metricBlock({
        label,
        valueHtml,
        unit: metric && !isMissing(metric.value) ? (metric.unit || unit) : '',
        status,
        unscored: !scored,
        stale: staleFlag(metric),
        description: metric?.description || (metric ? '' : UNAVAILABLE)
      });
    }).join('');
  }

  function renderFlow(m, positioning) {
    const street = m?.streetGamma;
    const streetVal = street && !isMissing(street.value)
      ? `${street.value < 0 ? '−' : '+'}$${Math.abs(street.value).toFixed(2)}`
      : UNAVAILABLE;
    const retail = positioning?.retail;
    const ctaUnranked = (positioning?.unranked || []).find(r => r.typeKey === 'cta');
    const retailHtml = retail?.items?.length
      ? `<ul class="plain-list">${retail.items.map(it => `<li><strong>${esc(it.label)}:</strong> ${esc(it.value)}</li>`).join('')}</ul>
         <p class="metric-description">${esc(retail.note || '')} Source: ${esc(retail.sourceName || UNAVAILABLE)} · as-of ${esc(retail.asOf || UNAVAILABLE)}</p>`
      : `<p class="metric-description">${UNAVAILABLE}</p>`;
    return `
      ${metricBlock({
        label: 'Street Gamma (hedging flow, not cash equity flow)',
        valueHtml: streetVal,
        unit: street && !isMissing(street.value) ? 'B per 1% SPX' : '',
        unscored: true,
        stale: staleFlag(street),
        description: street?.description || UNAVAILABLE
      })}
      <article class="metric-item">
        <div class="metric-header"><span class="metric-label">US equity cash flow</span></div>
        <p class="metric-value">${UNAVAILABLE}</p>
        <p class="metric-description">No verified US equity cash-flow figure is stored in the current data files.</p>
      </article>
      <article class="metric-item">
        <div class="metric-header"><span class="metric-label">${esc(retail?.title || 'Retail flow')}</span></div>
        ${retailHtml}
      </article>
      <article class="metric-item">
        <div class="metric-header"><span class="metric-label">CTA estimated flow (not a percentile)</span></div>
        <p class="metric-value" style="font-size:1rem">${ctaUnranked?.raw ? esc(ctaUnranked.raw) : UNAVAILABLE}</p>
        <p class="metric-description">${esc(ctaUnranked?.reason || '')} Reported ${esc(ctaUnranked?.reportedAt || UNAVAILABLE)}. Fund type: ${esc(positioning?.types?.cta || 'CTA')}.</p>
      </article>`;
  }

  function renderPosition(m, structural) {
    const cta = m?.cta;
    const cash = m?.cash;
    const lev = m?.levEtfAum;
    return `
      ${metricBlock({
        label: 'CTA Exposure Percentile',
        valueHtml: displayMetricValue(cta, 0),
        unit: cta && !isMissing(cta.value) ? (cta.unit || 'th') : '',
        status: statusFor('cta', cta?.value),
        stale: staleFlag(cta),
        description: cta?.description || UNAVAILABLE
      })}
      ${metricBlock({
        label: 'Fund Manager Cash',
        valueHtml: displayMetricValue(cash, 1),
        unit: cash && !isMissing(cash.value) ? (cash.unit || '%') : '',
        status: statusFor('cash', cash?.value),
        stale: staleFlag(cash),
        description: cash?.description || UNAVAILABLE
      })}
      ${metricBlock({
        label: 'Leveraged ETF AUM',
        valueHtml: lev && !isMissing(lev.value) ? '$' + fmtNum(lev.value, 1) : UNAVAILABLE,
        unit: lev && !isMissing(lev.value) ? 'B' : '',
        unscored: true,
        stale: staleFlag(lev),
        description: lev?.description || UNAVAILABLE
      })}
      ${metricBlock({
        label: 'Dealer Gamma',
        valueHtml: structural?.dealerGamma ? esc(structural.dealerGamma) : UNAVAILABLE,
        unscored: true,
        description: 'From market-data.json structural.dealerGamma. No owner threshold is defined, so this is not scored.'
      })}
      ${metricBlock({
        label: 'Vol Target',
        valueHtml: structural?.volTarget ? esc(structural.volTarget) : UNAVAILABLE,
        unscored: true,
        description: 'From market-data.json structural.volTarget. Displayed as stored; not scored.'
      })}`;
  }

  function renderStructure(m, overview, structural) {
    const sox = m?.sox;
    const ndx = m?.ndx;
    const rut = m?.russell2000;
    const health = overview?.marketHealth || {};
    const soxVal = sox && !isMissing(sox.value) ? fmtNum(sox.value, 2) : UNAVAILABLE;
    const sectors = Array.isArray(overview?.sectors) ? [...overview.sectors] : [];
    const ranked = sectors.filter(s => Number.isFinite(s.w)).sort((a, b) => b.w - a.w);
    const sectorRows = ranked.map((s, i) => `<tr>
      <td>${i + 1}</td>
      <td>${esc(s.ticker)} · ${esc(s.name)}</td>
      <td>${fmtPct(s.w)}</td>
      <td>${fmtPct(s.m)}</td>
      <td>${Number.isFinite(s.rm) ? ((s.rm > 0 ? '+' : '') + s.rm.toFixed(2) + ' pp') : UNAVAILABLE}</td>
    </tr>`).join('');
    return `<section class="card structure-card" id="structureBucket">
      <div class="card-header"><div>
        <p class="card-category">Structure / breadth</p>
        <h2 class="card-title">Market Structure</h2>
      </div></div>
      <div class="structure-grid">
        ${metricBlock({
          label: 'SOX Drawdown',
          valueHtml: soxVal,
          unit: sox && !isMissing(sox.value) ? '%' : '',
          status: statusFor('sox', sox?.value),
          stale: staleFlag(sox),
          description: sox?.description || UNAVAILABLE
        })}
        ${metricBlock({
          label: 'NDX Performance',
          valueHtml: ndx && !isMissing(ndx.value) ? fmtPct(ndx.value) : UNAVAILABLE,
          unit: '',
          unscored: true,
          description: (ndx?.drawdownNote ? ndx.drawdownNote + '. ' : '') + (ndx?.description || UNAVAILABLE)
        })}
        ${metricBlock({
          label: 'Russell 2000 YTD',
          valueHtml: rut && !isMissing(rut.value) ? fmtPct(rut.value) : UNAVAILABLE,
          unscored: true,
          description: rut?.description || UNAVAILABLE
        })}
        ${metricBlock({
          label: '% above 50DMA',
          valueHtml: Number.isFinite(health.above50DMA) ? fmtNum(health.above50DMA, 1) + '%' : UNAVAILABLE,
          unscored: true,
          description: 'overview.json marketHealth.above50DMA is ' + (Number.isFinite(health.above50DMA) ? String(health.above50DMA) : 'null') + '. Constituent breadth was not verified in the current snapshot.'
        })}
        ${metricBlock({
          label: '% above 200DMA',
          valueHtml: Number.isFinite(health.above200DMA) ? fmtNum(health.above200DMA, 1) + '%' : UNAVAILABLE,
          unscored: true,
          description: 'overview.json marketHealth.above200DMA is ' + (Number.isFinite(health.above200DMA) ? String(health.above200DMA) : 'null') + '. Constituent breadth was not verified in the current snapshot.'
        })}
        ${metricBlock({
          label: 'Breadth flag',
          valueHtml: structural?.breadth ? esc(structural.breadth) : UNAVAILABLE,
          unscored: true,
          description: 'Qualitative structural.breadth from market-data.json; not a measured constituent percentage.'
        })}
      </div>
      <h3 class="subhead">Sector rotation · 1W / 1M</h3>
      <p class="metric-description">Price as-of ${esc(overview?.priceAsOf || UNAVAILABLE)}. ${esc(overview?.priceBasis || '')}</p>
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>Sector</th><th>1W</th><th>1M</th><th>1M vs SPY</th></tr></thead>
        <tbody>${sectorRows || `<tr><td colspan="5">${UNAVAILABLE}</td></tr>`}</tbody>
      </table></div>
    </section>`;
  }

  function renderOverviewExtras(overview) {
    if (!overview) return `<section class="card"><h2 class="card-title">Market overview</h2><p>${UNAVAILABLE}</p></section>`;
    const benches = (overview.benchmarks || []).map(b => `<tr>
      <td>${esc(b.ticker)}</td><td>${esc(b.name)}</td><td>${fmtPct(b.w)}</td><td>${fmtPct(b.m)}</td>
    </tr>`).join('');
    const themes = (overview.themes || []).map(t => {
      const c = t.closes || [];
      const w = Number.isFinite(c[1]) && Number.isFinite(c[2]) && c[1] ? ((c[2] / c[1] - 1) * 100) : null;
      const m = Number.isFinite(c[0]) && Number.isFinite(c[2]) && c[0] ? ((c[2] / c[0] - 1) * 100) : null;
      return `<tr><td>${esc(t.ticker)}</td><td>${esc(t.name)}</td><td>${fmtPct(w)}</td><td>${fmtPct(m)}</td><td>${esc(t.fit || '')}</td></tr>`;
    }).join('');
    const cross = (overview.crossAssets || []).map(x => `<tr>
      <td>${esc(x.name)}</td>
      <td>${Number.isFinite(x.value) ? esc(String(x.value) + (x.unit ? ' ' + x.unit : '')) : UNAVAILABLE}</td>
      <td>${esc(x.observedAt || x.reason || UNAVAILABLE)}</td>
    </tr>`).join('');
    const events = (overview.events || []).map(ev => `<details class="event-card">
      <summary>${esc(ev.eventDate)} · ${esc(ev.title)}</summary>
      <p>${esc(ev.event)}</p>
      <p><strong>Hypothesis:</strong> ${esc(ev.hypothesis)}</p>
      <p><strong>Follow-through:</strong> ${esc(ev.followStatus || UNAVAILABLE)}</p>
      <p class="metric-description">Source: ${esc(ev.source)} · published ${esc(ev.publishedAt)}</p>
    </details>`).join('');
    return `<section class="card" id="overviewPanel">
      <div class="card-header"><div>
        <p class="card-category">overview.json</p>
        <h2 class="card-title">Market Overview</h2>
      </div></div>
      <p class="metric-description">Prepared ${esc(overview.preparedAt)} · prices ${esc(overview.priceAsOf)} · week ${esc(overview.period?.weekStart)} → ${esc(overview.period?.end)}</p>
      <h3 class="subhead">Benchmarks</h3>
      <div class="table-wrap"><table><thead><tr><th>Ticker</th><th>Name</th><th>1W</th><th>1M</th></tr></thead><tbody>${benches}</tbody></table></div>
      <h3 class="subhead">Themes</h3>
      <div class="table-wrap"><table><thead><tr><th>Ticker</th><th>Theme</th><th>1W</th><th>1M</th><th>Fit note</th></tr></thead><tbody>${themes}</tbody></table></div>
      <h3 class="subhead">Cross-asset</h3>
      <div class="table-wrap"><table><thead><tr><th>Asset</th><th>Value</th><th>As-of / note</th></tr></thead><tbody>${cross}</tbody></table></div>
      <h3 class="subhead">Events</h3>
      ${events}
    </section>`;
  }

  function renderPositioningTable(d) {
    if (!d) return `<section class="card"><h2 class="card-title">Positioning percentiles</h2><p>${UNAVAILABLE}</p></section>`;
    const rows = (d.rows || []).map(r => {
      const type = d.types?.[r.typeKey] || r.typeKey || UNAVAILABLE;
      const src = d.sources?.[r.sourceId];
      const pct = Number.isFinite(r.percentile) ? ((r.approximate ? '~' : '') + r.percentile) : UNAVAILABLE;
      const raw = Number.isFinite(r.rawValue) ? `${r.rawValue} ${r.rawUnit || ''}`.trim() : UNAVAILABLE;
      return `<tr>
        <td>${esc(r.provider)}<br><small>${esc(r.label)}</small></td>
        <td>${esc(type)}</td>
        <td>${esc(r.lookback || 'lookback 未取得')}</td>
        <td>${esc(r.measure)}<br><small>${esc(r.scope)}</small></td>
        <td>${esc(pct)}</td>
        <td>${esc(raw)}</td>
        <td>${esc(r.weeklyPosition || UNAVAILABLE)}</td>
        <td>${r.previous == null ? UNAVAILABLE : esc(String(r.previous))}</td>
        <td>obs ${esc(r.observedAt || '未披露')}<br>rpt ${esc(r.reportedAt || UNAVAILABLE)}</td>
        <td>${src ? `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.name)}</a>` : UNAVAILABLE}</td>
      </tr>`;
    }).join('');
    const unranked = (d.unranked || []).map(r => `<tr>
      <td>${esc(r.label)}</td>
      <td>${esc(d.types?.[r.typeKey] || r.typeKey)}</td>
      <td>${esc(r.raw || UNAVAILABLE)}</td>
      <td>${esc(r.reason || '')}</td>
    </tr>`).join('');
    return `<section class="card" id="positioningPercentiles">
      <div class="card-header"><div>
        <p class="card-category">positioning-percentiles.json · reviewed ${esc(d.reviewedAt)}</p>
        <h2 class="card-title">${esc(d.title || 'Positioning percentiles')}</h2>
      </div></div>
      <p class="metric-description">${esc(d.notice)}</p>
      <ul class="plain-list">${(d.takeaways || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="table-wrap"><table>
        <thead><tr>
          <th>Provider / label</th><th>Fund type</th><th>Lookback</th><th>Measure / scope</th>
          <th>Percentile</th><th>Position / raw</th><th>Weekly position change</th><th>Weekly percentile change</th>
          <th>Dates</th><th>Source</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <h3 class="subhead">Unranked / missing percentiles</h3>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>Fund type</th><th>Raw</th><th>Note</th></tr></thead><tbody>${unranked}</tbody></table></div>
    </section>`;
  }

  function renderCrowded(d) {
    if (!d) return `<section class="card"><h2 class="card-title">Crowded trades</h2><p>${UNAVAILABLE}</p></section>`;
    const rows = (d.rows || []).map((r, i) => `<tr>
      <td>${i + 1}</td>
      <td>${esc(r.name)}</td>
      <td>${esc(r.evidence)}</td>
      <td>${r.d5Note ? esc(r.d5Note) : (Number.isFinite(r.d5) ? fmtPct(r.d5) : UNAVAILABLE)}</td>
      <td>${r.d20Note ? esc(r.d20Note) : (Number.isFinite(r.d20) ? fmtPct(r.d20) : UNAVAILABLE)}</td>
    </tr>`).join('');
    return `<section class="card" id="crowdedTrades">
      <div class="card-header"><div>
        <p class="card-category">crowded-trades.json · reviewed ${esc(d.reviewedAt)}</p>
        <h2 class="card-title">Crowded trades</h2>
      </div></div>
      <p class="metric-description">${esc(d.note)}</p>
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>Trade / basket</th><th>Crowding evidence</th><th>5-day</th><th>20-day</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </section>`;
  }

  function renderHedge(d) {
    if (!d) return `<section class="card"><h2 class="card-title">Hedge fund exposure</h2><p>${UNAVAILABLE}</p></section>`;
    const cell = v => Number.isFinite(v) ? v.toFixed(1) + '%' : UNAVAILABLE;
    const pp = v => Number.isFinite(v) ? ((v > 0 ? '+' : '') + v.toFixed(1) + ' pp') : UNAVAILABLE;
    const g = d.context?.globalPrimeBookNet || {};
    const mtd = d.context?.monthToDate || {};
    return `<section class="card" id="hedgeFundExposure">
      <div class="card-header"><div>
        <p class="card-category">hedge-fund-exposure.json · reviewed ${esc(d.reviewedAt)}</p>
        <h2 class="card-title">Hedge fund gross / net exposure</h2>
      </div></div>
      <p class="metric-description">${esc(d.scope)} · observed ${esc(d.observedAt)} · previous ${esc(d.previousObservedAt)}</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Metric</th><th>Latest</th><th>Previous week</th><th>Weekly change</th></tr></thead>
        <tbody>
          <tr><td>Gross leverage</td><td>${cell(d.gross?.value)}</td><td>${cell(d.gross?.previous)}</td><td>${pp(d.gross?.weeklyChangePP)}</td></tr>
          <tr><td>Net exposure</td><td>${cell(d.net?.value)}</td><td>${cell(d.net?.previous)}</td><td>${pp(d.net?.weeklyChangePP)}</td></tr>
        </tbody>
      </table></div>
      <p class="metric-description">${esc(d.comment)}</p>
      <p class="metric-description">Month-to-date (not weekly): gross ${pp(mtd.grossChangePP)}, net ${pp(mtd.netChangePP)}. ${esc(mtd.quality || '')}</p>
      <p class="metric-description">Global prime book net ${cell(g.value)} · ${esc(g.period || '')} · ${esc(g.scope || '')}</p>
      <p class="metric-description">${esc(d.quality)}</p>
      <p class="metric-description">${(d.sources || []).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a> (${esc(s.publishedAt)})`).join(' · ')}</p>
    </section>`;
  }

  function renderResearchShell() {
    return `<aside class="card research-panel" id="researchPanel">
      <div class="card-header"><div>
        <p class="card-category">Free public sources</p>
        <h2 class="card-title">Company / Industry Research</h2>
      </div></div>
      <p class="metric-description">Type a US ticker or company name. Figures come from Yahoo Finance, SEC EDGAR and Wikipedia via this site’s worker/local proxy. Missing fields show 未取得.</p>
      <form id="researchForm" class="research-form">
        <input id="researchQuery" name="q" type="search" placeholder="e.g. AAPL or Apple" autocomplete="off" required>
        <button type="submit" class="btn-fetch">Look up</button>
      </form>
      <div id="researchResult" class="research-result"><p class="metric-description">No lookup yet.</p></div>
    </aside>`;
  }

  function field(label, value, meta) {
    const shown = isMissing(value) ? UNAVAILABLE : value;
    return `<div class="research-field"><p class="mini-label">${esc(label)}</p><p class="research-value">${shown}</p>${meta ? `<p class="metric-description">${meta}</p>` : ''}</div>`;
  }

  function money(v) {
    if (!Number.isFinite(v)) return UNAVAILABLE;
    const abs = Math.abs(v);
    if (abs >= 1e12) return (v / 1e12).toFixed(2) + 'T';
    if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    return v.toLocaleString('en-US');
  }

  function renderResearchResult(data) {
    if (!data?.ok) return `<p class="metric-description">${esc(data?.error || UNAVAILABLE)}</p>`;
    const r = data.resolved || {};
    const cap = data.marketCap || {};
    const ni = data.netIncome || {};
    const px = data.price || {};
    const mo = data.monthPerformance;
    return `
      <p class="research-name">${esc(r.name || UNAVAILABLE)} ${r.ticker ? '(' + esc(r.ticker) + ')' : ''}</p>
      <p class="metric-description">${esc([r.exchange, r.sector, r.industry].filter(Boolean).join(' · ') || '')}</p>
      ${field('What the company does', data.business?.text ? esc(data.business.text) : null, data.business?.source ? `${esc(data.business.source)}${data.business.date ? ' · ' + esc(data.business.date) : ''}${data.business.sourceUrl ? ' · <a href="' + esc(data.business.sourceUrl) + '" target="_blank" rel="noopener noreferrer">source</a>' : ''}` : '')}
      ${field('How it makes money', data.howMakesMoney?.text ? esc(data.howMakesMoney.text) : null, data.howMakesMoney?.source ? esc(data.howMakesMoney.source) : 'Not separately disclosed by the free sources used here.')}
      ${field('Market cap', Number.isFinite(cap.value) ? esc((cap.currency || '') + ' ' + money(cap.value)) : null, cap.formula ? `${esc(cap.formula)} · shares ${esc(String(cap.shares))} as of ${esc(cap.sharesDate || UNAVAILABLE)} · price date ${esc(cap.date || UNAVAILABLE)}` : '')}
      ${field('Net income', Number.isFinite(ni.value) ? esc((ni.unit || 'USD') + ' ' + money(ni.value)) : null, ni.period ? `${esc(ni.form || '')} ${esc(ni.period)} · filed ${esc(ni.filed || UNAVAILABLE)} · ${esc(ni.source || '')}` : '')}
      ${field('Spot price', Number.isFinite(px.value) ? esc((px.currency || '') + ' ' + px.value) : null, px.asOf ? `${esc(px.source)} · ${esc(px.asOf)}` : '')}
      ${field("Last month's performance", mo && Number.isFinite(mo.pct) ? esc(fmtPct(mo.pct)) : null, mo ? `${esc(mo.definition)} Window ${esc(mo.startDate)} → ${esc(mo.endDate)}.` : '')}
      ${field('Quick takeaway', data.takeaway ? esc(data.takeaway) : null, 'Assembled only from retrieved figures.')}
      ${(data.limitations || []).length ? `<ul class="plain-list">${data.limitations.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    `;
  }

  async function runResearch(query) {
    const box = document.getElementById('researchResult');
    box.innerHTML = '<p class="metric-description">Looking up free sources…</p>';
    try {
      const res = await fetch('/api/research?q=' + encodeURIComponent(query), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      box.innerHTML = renderResearchResult(data);
    } catch (err) {
      box.innerHTML = `<p class="metric-description">Research lookup failed (${esc(err.message)}). Fields remain ${UNAVAILABLE}.</p>`;
    }
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  async function updateHealthBadge() {
    const badgeEl = document.getElementById('healthBadge');
    const tooltip = document.getElementById('healthTooltip');
    if (!badgeEl || !tooltip) return;
    try {
      const health = await loadJson(FILES.health);
      const sources = Object.values(health.sources || {});
      const anySuccess = sources.some(s => s.success);
      const lastRun = health.lastRun ? new Date(health.lastRun) : null;
      badgeEl.className = 'health-badge ' + (anySuccess ? 'stale' : 'failed');
      badgeEl.querySelector('.status-text').textContent = anySuccess ? 'Partial source health' : 'Source health unavailable / failed';
      tooltip.textContent = lastRun ? ('Last run: ' + health.lastRun) : UNAVAILABLE;
    } catch {
      badgeEl.className = 'health-badge failed';
      badgeEl.querySelector('.status-text').textContent = 'Health data unavailable';
      tooltip.textContent = 'Failed to load data/health.json';
    }
  }

  async function boot() {
    const info = document.getElementById('dataSourceInfo');
    const errors = [];
    const loaded = {};
    for (const [key, path] of Object.entries(FILES)) {
      if (key === 'health') continue;
      try { loaded[key] = await loadJson(path); }
      catch (err) { errors.push(err.message); loaded[key] = null; }
    }

    const asOf = asOfFrom(loaded.market, loaded.overview);
    setText('timestamp', asOf ? ('Data as-of ' + asOf) : UNAVAILABLE);
    setText('lastUpdated', asOf || UNAVAILABLE);

    const market = loaded.market || {};
    const metrics = market.metrics || {};
    document.getElementById('regimeMount').innerHTML = renderRegime(market, asOf);
    document.getElementById('sentimentMetrics').innerHTML = renderSentiment(metrics);
    document.getElementById('flowMetrics').innerHTML = renderFlow(metrics, loaded.positioning);
    document.getElementById('positionMetrics').innerHTML = renderPosition(metrics, market.structural);
    document.getElementById('structureMount').innerHTML = renderStructure(metrics, loaded.overview, market.structural);
    document.getElementById('overviewMount').innerHTML = renderOverviewExtras(loaded.overview);
    document.getElementById('positioningMount').innerHTML = renderPositioningTable(loaded.positioning);
    document.getElementById('crowdedMount').innerHTML = renderCrowded(loaded.crowded);
    document.getElementById('hedgeMount').innerHTML = renderHedge(loaded.hedge);
    document.getElementById('researchMount').innerHTML = renderResearchShell();

    const form = document.getElementById('researchForm');
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const q = document.getElementById('researchQuery').value.trim();
      if (q) runResearch(q);
    });

    if (errors.length) {
      info.className = 'data-source-info error';
      info.textContent = 'Some data files failed to load: ' + errors.join('; ');
    } else {
      info.className = 'data-source-info';
      info.textContent = 'Loaded market-data, overview, positioning percentiles, crowded trades and hedge-fund exposure. As-of ' + (asOf || UNAVAILABLE) + '.';
    }
    updateHealthBadge();
  }

  window.setTheme = function setTheme(theme) {
    document.body.setAttribute('data-theme', theme);
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });
    const title = document.getElementById('dashboardTitle');
    if (title) title.textContent = theme === 'macro' ? 'Macro Risk Dashboard' : 'Global Macro Research';
    localStorage.setItem('dashboard-theme', theme);
  };

  window.refreshMarketData = async function refreshMarketData() {
    const status = document.getElementById('refreshStatus');
    status.style.display = 'block';
    status.textContent = 'Reloading local JSON snapshots…';
    try {
      const response = await fetch('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      if (!response.ok) throw new Error('Refresh endpoint returned ' + response.status);
      status.textContent = 'Refresh endpoint responded. Reloading snapshots.';
    } catch (err) {
      status.textContent = 'Auto refresh unavailable (' + err.message + '). Reloading stored JSON only.';
    }
    await boot();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const saved = localStorage.getItem('dashboard-theme') || 'macro';
    window.setTheme(saved);
    boot().catch(err => {
      const info = document.getElementById('dataSourceInfo');
      if (info) {
        info.className = 'data-source-info error';
        info.textContent = 'Dashboard failed to start: ' + err.message;
      }
      console.error(err);
    });
  });
})();
