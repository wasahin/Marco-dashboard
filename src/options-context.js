(() => {
  'use strict';
  const add = (p,t,s) => {const e=document.createElement(t); e.textContent=s; p.append(e); return e;};
  const table = (parent, head, rows) => {
    const wrap = document.createElement('div'); wrap.style.overflowX = 'auto';
    const t = document.createElement('table'); t.style.cssText = 'width:100%;border-collapse:collapse;text-align:left;font-size:.85rem';
    const mk = (cells, tag) => { const tr = document.createElement('tr'); cells.forEach(c => { const td = add(tr, tag, c); td.style.cssText = 'padding:6px 8px;border-bottom:1px solid rgba(128,128,128,.25)'; }); t.append(tr); };
    mk(head, 'th'); rows.forEach(r => mk(r, 'td'));
    wrap.append(t); parent.append(wrap);
  };
  const pct = v => Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(2) + '%' : 'unavailable';
  const mount = async () => {
    const grid = document.querySelector('.dashboard-grid');
    const place = (re, id) => {
      const title = [...(grid?.querySelectorAll('.card-title') || [])].find(e => re.test(e.textContent));
      const card = title?.closest('.card') || grid;
      const section = document.createElement('section'); section.id = id; section.className = 'card';
      section.style.gridColumn = '1/-1';
      if (card) card.after(section); else (document.querySelector('.container') || document.body).append(section);
      return section;
    };
    const flows = place(/資金流向|\bflow\b/i, 'spx-hedge-scenarios');
    add(flows, 'h2', 'SPX 對沖情景 · CTA 買賣量');
    add(flows, 'em', '未取得可核實嘅交易商有方向淨倉，暫不估算交易商買賣額。');
    add(flows, 'p', '以下係壓力測試，唔係預測。2026-12-18 係年內最大期權到期日（約 US$7.7T 名義值，Citadel Securities 估計）。');
    const list = add(flows, 'ul', '');
    add(list, 'li', '時間流逝｜SPX、隱含波幅不變：價外 Put 嘅對沖淡倉可能縮細。');
    add(list, 'li', '平靜反彈｜SPX +1%，隱含波幅 −2 個波幅點：可能增加對沖回補。');
    add(list, 'li', '再度下跌｜SPX −1%，隱含波幅 +3 個波幅點：靠近行使價時可能轉為加淡倉。');
    add(flows, 'h3', 'CTA 買賣量（估算，以 S&P 7,046 為基準）');
    table(flows, ['S&P 變動', '指數水平', 'CTA 行為（估算）'], [
      ['-3%', '~6,835', '加速沽，可能 $30-60B+'],
      ['-1%', '~6,976', '沽 ~$10-20B'],
      ['0%', '7,046', '約 -$9B（Goldman 持平情境）'],
      ['+1%', '~7,116', '沽減少／轉淨買 ~$5-10B'],
      ['+2.2%', '7,164+', '轉買，上看 ~$20B+']]);
    add(flows, 'small', 'Goldman 未公開每 1% 精確數字；上表為按其情境線性插值嘅粗略估算，唔計入風險計分。Goldman CTA 觸發線 7,164（Dec 11）。');
    add(flows, 'h3', 'Hedge fund 槓桿（Global prime book，Goldman）');
    table(flows, ['指標', '數值', '日期／備註'], [
      ['Gross leverage', '311.9%', 'Dec 8 報告；1 年第 68 百分位'],
      ['Net leverage', '71.4%', '截至 Dec 3 當周；1 年第 8 百分位']]);
    add(flows, 'small', '呢個係整體 prime book 口徑，同上面「Hedge Fund Gross / Net Exposure」基本面多空樣本（gross 206.3% / net 41.6%）唔同，唔可串成同一數列。分板塊槓桿冇公開數據。');
    const crowd = place(/倉位|positioning/i, 'crowded-trades');
    add(crowd, 'h2', '擠迫交易排名 · 5日／20日');
    add(crowd, 'em', '排名係按來源擠迫指標嘅主觀排序；缺數據顯示 unavailable，唔以零代替。');
    try {
      const res = await fetch('data/crowded-trades.json', {cache: 'no-store'}); if (!res.ok) throw Error();
      const d = await res.json();
      table(crowd, ['#', '交易／板塊', '擠迫證據', '5日', '20日'], d.rows.map((r, i) => [String(i + 1), r.name, r.evidence, r.d5Note || pct(r.d5), r.d20Note || pct(r.d20)]));
      add(crowd, 'small', d.note);
    } catch { add(crowd, 'p', '未能載入擠迫交易數據；唔以零代替。'); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once: true}); else mount();
})();
