'use strict';

// 纯静态版：数据按月拆分，默认加载最新月，历史按月按需加载
let allData = [];
let state = { page: 1, pageSize: 20, keyword: '', region: '', notice_type: '', total: 0 };
let monthIndex = [];        // 升序月份列表，如 ['2026-10','2026-11','2026-12']
let loadedMonths = new Set();
let loadingMore = false;

const $ = (sel) => document.querySelector(sel);

function fmtAmount(yuan) {
  if (yuan == null) return '';
  if (yuan >= 10000) return (yuan / 10000).toFixed(1) + ' 万';
  return yuan.toFixed(0) + ' 元';
}

// 金额展示：预算与中标金额相同时只显示一个，避免重复
function fmtMoney(n) {
  if (n.budget && n.amount && n.budget === n.amount) {
    return `<span class="amount">💰 ${fmtAmount(n.amount)}</span>`;
  }
  let html = '';
  if (n.budget) html += `<span class="amount">💰 ${fmtAmount(n.budget)}</span>`;
  if (n.amount) html += `<span class="amount">💰 ${fmtAmount(n.amount)}</span>`;
  return html;
}

function fmtDate(s) {
  if (!s) return '';
  return s.slice(0, 16);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// 加载数据：先索引（全局统计），再默认加载最新月
async function load() {
  try {
    const idxResp = await fetch('notices-index.json');
    const idx = await idxResp.json();
    monthIndex = idx.months.map(m => m.ym);
    buildStatsFromIndex(idx);
    const latest = monthIndex[monthIndex.length - 1];
    await loadMonth(latest);
    buildFilters();
    applyFilters();
    updateLoadMore();
  } catch (e) {
    $('#list').innerHTML = '<div class="empty">数据加载失败</div>';
  }
}

function buildStatsFromIndex(idx) {
  $('#stat-total').textContent = idx.total;
  $('#stat-regions').textContent = idx.regions;
  $('#stat-winners').textContent = idx.winners;
  $('#stat-amount').textContent = idx.amountSum >= 100000000
    ? (idx.amountSum / 100000000).toFixed(1) + ' 亿'
    : (idx.amountSum / 10000).toFixed(0) + ' 万';
}

async function loadMonth(ym) {
  if (loadedMonths.has(ym)) return;
  const resp = await fetch(`notices-${ym}.json`);
  const data = await resp.json();
  allData = allData.concat(data);
  loadedMonths.add(ym);
}

function buildFilters() {
  const count = (field) => {
    const m = {};
    allData.forEach(d => { const v = d[field]; if (v) m[v] = (m[v] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const rSel = $('#region');
  const rPrev = state.region;
  rSel.innerHTML = '<option value="">全部地区</option>';
  count('region').forEach(([v, c]) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = `${v} (${c})`;
    rSel.appendChild(o);
  });
  if (rPrev) rSel.value = rPrev;
  const tSel = $('#notice-type');
  const tPrev = state.notice_type;
  tSel.innerHTML = '<option value="">全部类型</option>';
  count('notice_type').forEach(([v, c]) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = `${v} (${c})`;
    tSel.appendChild(o);
  });
  if (tPrev) tSel.value = tPrev;
}

function applyFilters() {
  let list = allData;
  if (state.keyword) list = list.filter(d => (d.title || '').includes(state.keyword));
  if (state.region) list = list.filter(d => d.region === state.region);
  if (state.notice_type) list = list.filter(d => d.notice_type === state.notice_type);
  state.total = list.length;
  const start = (state.page - 1) * state.pageSize;
  renderList(list.slice(start, start + state.pageSize));
  renderPager();
}

function renderList(list) {
  if (!list.length) {
    $('#list').innerHTML = '<div class="empty">暂无数据</div>';
    return;
  }
  $('#list').innerHTML = list.map(n => `
    <div class="card">
      <a class="title" href="${esc(n.detail_url)}" target="_blank" rel="noopener">${esc(n.title)}</a>
      ${n.project_name ? `<div class="pname">📋 ${esc(n.project_name)}</div>` : ''}
      <div class="tags">
        ${n.trade_type && n.trade_type !== '政府采购' ? `<span class="tag ${n.trade_type === '企业招采' ? 'enterprise' : n.trade_type === '定安政务' ? 'dingan' : 'army'}">${esc(n.trade_type)}</span>` : ''}
        ${n.region ? `<span class="tag region">${esc(n.region)}</span>` : ''}
        ${n.notice_type && n.trade_type !== '定安政务' ? `<span class="tag type">${esc(n.notice_type)}</span>` : ''}
        ${n.winner ? `<span class="tag winner">${esc(n.winner)}</span>` : ''}
      </div>
      <div class="meta">
        ${fmtMoney(n)}
        ${n.purchaser ? `<span>🏛 ${esc(n.purchaser)}</span>` : ''}
        <span class="time">${fmtDate(n.publish_time)}</span>
      </div>
    </div>
  `).join('');
}

function renderPager() {
  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  $('#pager').innerHTML = `
    <button id="prev" ${state.page <= 1 ? 'disabled' : ''}>上一页</button>
    <span class="info">${state.page} / ${totalPages} · 已加载 ${state.total} 条</span>
    <button id="next" ${state.page >= totalPages ? 'disabled' : ''}>下一页</button>
  `;
  $('#prev')?.addEventListener('click', () => { state.page--; applyFilters(); window.scrollTo(0, 0); });
  $('#next')?.addEventListener('click', () => { state.page++; applyFilters(); window.scrollTo(0, 0); });
}

// 加载更早的月份
async function loadEarlier() {
  const earliest = monthIndex.find(ym => loadedMonths.has(ym));
  const ei = monthIndex.indexOf(earliest);
  if (ei <= 0 || loadingMore) return;
  loadingMore = true;
  const btn = $('#load-more');
  btn.textContent = '加载中…';
  try {
    await loadMonth(monthIndex[ei - 1]);
    buildFilters();
    applyFilters();
    updateLoadMore();
  } catch (e) {
    btn.textContent = '加载失败，点击重试';
  } finally {
    loadingMore = false;
  }
}

function updateLoadMore() {
  const earliest = monthIndex.find(ym => loadedMonths.has(ym));
  const ei = monthIndex.indexOf(earliest);
  const wrap = $('#load-more-wrap');
  const btn = $('#load-more');
  if (ei <= 0) {
    wrap.style.display = 'none';
  } else {
    wrap.style.display = 'block';
    btn.textContent = `加载更早数据（${monthIndex[ei - 1]}）`;
  }
}

// 搜索防抖
let timer;
$('#keyword').addEventListener('input', (e) => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.keyword = e.target.value.trim();
    state.page = 1;
    applyFilters();
  }, 200);
});

$('#region').addEventListener('change', (e) => {
  state.region = e.target.value; state.page = 1; applyFilters();
});
$('#notice-type').addEventListener('change', (e) => {
  state.notice_type = e.target.value; state.page = 1; applyFilters();
});
$('#load-more').addEventListener('click', loadEarlier);

load();
