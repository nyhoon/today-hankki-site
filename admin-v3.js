const db = window.supabase.createClient(
  'https://vnauldcdzgbhwdhsnyub.supabase.co',
  'sb_publishable_2Vn37T_maDEEx2aODezSfA_YxLZQm1z',
  { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } },
);

const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const status = (message) => { byId('status').textContent = message; };

async function login() {
  status('Google 로그인으로 이동 중이에요…');
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: new URL('admin.html', location.href).href },
  });
  if (error) status(`로그인을 시작하지 못했어요: ${error.message}`);
}

function requestReason(title, message, confirmation = null, durationHours = null, reasonDefault = '') {
  const dialog = byId('confirm-dialog');
  const input = byId('confirm-reason');
  const submit = byId('confirm-submit');
  const nameWrap = byId('confirm-name-wrap');
  const nameInput = byId('confirm-name');
  const durationWrap = byId('confirm-duration-wrap');
  const durationInput = byId('confirm-duration');
  byId('confirm-title').textContent = title;
  byId('confirm-message').textContent = message;
  input.value = reasonDefault;
  nameInput.value = '';
  nameWrap.hidden = !confirmation;
  durationInput.value = durationHours ?? '';
  durationWrap.hidden = durationHours === null;
  submit.disabled = true;
  const onInput = () => {
    submit.disabled = input.value.trim().length < 3 || (confirmation !== null && nameInput.value !== confirmation) || (durationHours !== null && (!Number.isInteger(Number(durationInput.value)) || Number(durationInput.value) < 1 || Number(durationInput.value) > 8760));
  };
  onInput();
  input.addEventListener('input', onInput);
  nameInput.addEventListener('input', onInput);
  durationInput.addEventListener('input', onInput);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      input.removeEventListener('input', onInput);
      nameInput.removeEventListener('input', onInput);
      durationInput.removeEventListener('input', onInput);
      const valid = dialog.returnValue === 'confirm' && input.value.trim().length >= 3 && (confirmation === null || nameInput.value === confirmation) && (durationHours === null || (Number.isInteger(Number(durationInput.value)) && Number(durationInput.value) >= 1 && Number(durationInput.value) <= 8760));
      resolve(valid ? { reason: input.value.trim(), confirmation: nameInput.value, durationHours: durationHours === null ? null : Number(durationInput.value) } : null);
    }, { once: true });
    dialog.showModal();
    input.focus();
  });
}

async function moderate(id, decision) {
  const result = await requestReason('레시피 상태 변경', `${decision === 'published' ? '게시를 승인' : decision === 'rejected' ? '게시를 반려' : '레시피를 숨김'}합니다. 운영 기록에 남길 사유를 입력해 주세요.`);
  if (!result) return;
  status('처리 중이에요…');
  const { error } = await db.rpc('operator_moderate_community_recipe', {
    p_recipe_id: id,
    p_decision: decision,
    p_reason: result.reason,
  });
  if (error) return status(`처리하지 못했어요: ${error.message}`);
  await loadDashboard();
  status(decision === 'published' ? '게시를 승인했습니다.' : '레시피를 반려했습니다.');
}

async function resolveReport(id, hide) {
  const result = await requestReason('신고 처리', `${hide ? '신고된 콘텐츠를 숨김 처리' : '신고를 기각'}합니다. 처리 사유를 입력해 주세요.`);
  if (!result) return;
  const { error } = await db.rpc('operator_resolve_community_report', {
    p_report_id: id,
    p_outcome: hide ? 'content_hidden' : 'dismissed',
    p_reason: result.reason,
  });
  if (error) return status(`신고를 처리하지 못했어요: ${error.message}`);
  await loadDashboard();
  status('신고를 처리했습니다.');
}

function recipeCard(recipe) {
  return `<article class="review-card">
    <div><span class="status-tag">게시 대기</span><h3>${escapeHtml(recipe.title)}</h3><p>${escapeHtml(recipe.summary)}</p><small>${escapeHtml(recipe.author ?? '한끼유저')} · ${recipe.minutes}분 · ${recipe.servings}인분</small></div>
    <div class="review-actions"><button data-recipe="${recipe.id}" data-decision="published">승인</button><button class="danger-button" data-recipe="${recipe.id}" data-decision="rejected">반려</button></div>
  </article>`;
}

function reportCard(report) {
  const label = report.recipe_id ? '레시피 신고' : '후기 신고';
  return `<article class="review-card"><div><span class="status-tag warning">${label}</span><h3>${escapeHtml(report.reason)}</h3><small>${new Date(report.created_at).toLocaleString('ko-KR')}</small></div><div class="review-actions"><button data-report="${report.id}" data-hide="true">숨김 처리</button><button class="secondary-button" data-report="${report.id}" data-hide="false">기각</button></div></article>`;
}

const dateText = (value) => value ? new Date(value).toLocaleString('ko-KR') : '-';
const appVisitText = (value) => value ? dateText(value) : '기록 없음';
const opsTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short',
});
const metricRows = (items, targets = {}) => items.map(([label, value]) => {
  const target = targets[label];
  return target
    ? `<button class="metric-row" type="button" data-dashboard-target="${escapeHtml(target)}" aria-label="${escapeHtml(label)} ${escapeHtml(value)}건, 해당 목록 보기"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></button>`
    : `<div class="metric-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}).join('');

function navigateAdminPage(pageId) {
  const panel = byId(`page-${pageId}`);
  const buttons = [...document.querySelectorAll('[data-admin-page]')];
  if (!panel || !buttons.some((button) => button.dataset.adminPage === pageId)) return false;
  document.querySelectorAll('[data-page-panel]').forEach((item) => { item.hidden = item !== panel; });
  buttons.forEach((button) => {
    if (button.dataset.adminPage === pageId) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.body.classList.remove('admin-menu-open');
  byId('mobile-menu-toggle').setAttribute('aria-expanded', 'false');
  byId('mobile-menu-toggle').setAttribute('aria-label', '운영 메뉴 열기');
  if (pageId === 'community') loadCommunity();
  if (pageId === 'marketing') loadMarketingWork();
  if (pageId === 'affiliate') loadAffiliateManagement();
  if (pageId === 'lifecycle') loadLifecycleManagement();
  if (pageId === 'users') loadUsers();
  if (pageId === 'kitchens') loadKitchens();
  if (pageId === 'catalog') loadCatalog();
  if (pageId === 'push') loadPushOperations();
  if (pageId === 'policies') loadPolicies();
  if (pageId === 'operators') loadOperators();
  return true;
}

document.querySelectorAll('[data-admin-page]').forEach((button) => {
  button.addEventListener('click', () => navigateAdminPage(button.dataset.adminPage));
});
byId('mobile-menu-toggle').addEventListener('click', () => {
  const expanded = byId('mobile-menu-toggle').getAttribute('aria-expanded') !== 'true';
  byId('mobile-menu-toggle').setAttribute('aria-expanded', String(expanded));
  byId('mobile-menu-toggle').setAttribute('aria-label', expanded ? '운영 메뉴 닫기' : '운영 메뉴 열기');
  document.body.classList.toggle('admin-menu-open', expanded);
});
byId('denied-logout').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });

function renderSnapshot(snapshot) {
  byId('total-user-count').textContent = snapshot.total_users ?? '–';
  const community = snapshot.community ?? {};
  byId('community-summary').innerHTML = metricRows([
    ['작성자', community.authors ?? 0], ['초안', community.drafts ?? 0], ['검토 대기', community.pending ?? 0],
    ['공개', community.published ?? 0], ['숨김', community.hidden ?? 0], ['후기', community.reviews ?? 0],
    ['좋아요', community.likes ?? 0], ['팔로우', community.follows ?? 0], ['신고 대기', community.open_reports ?? 0],
  ], { '작성자': 'community:recipe:', '초안': 'community:recipe:draft', '검토 대기': 'community:recipe:pending', '공개': 'community:recipe:published', '숨김': 'community:recipe:hidden', '후기': 'community:review:', '좋아요': 'detail:likes', '팔로우': 'detail:follows', '신고 대기': 'community:report:open' });
  const kitchens = snapshot.kitchens ?? {};
  byId('total-kitchen-count').textContent = kitchens.total ?? '–';
  byId('inventory-lot-count').textContent = kitchens.inventory_lots ?? '–';
  byId('kitchen-summary').innerHTML = metricRows([
    ['키친', kitchens.total ?? 0], ['멤버', kitchens.members ?? 0], ['활성 초대', kitchens.active_invites ?? 0],
    ['만료 초대', kitchens.expired_invites ?? 0], ['보관 재료', kitchens.inventory_lots ?? 0], ['미완료 장보기', kitchens.shopping_open ?? 0],
  ], { '키친': 'kitchens', '멤버': 'kitchens', '활성 초대': 'kitchens', '만료 초대': 'kitchens', '보관 재료': 'kitchens', '미완료 장보기': 'kitchens' });
  const push = snapshot.push ?? {};
  byId('push-summary').innerHTML = metricRows([
    ['알림 사용', push.enabled_users ?? 0], ['Android 기기', push.active_android ?? 0], ['iOS 기기', push.active_ios ?? 0],
    ['24시간 발송', push.sent_24h ?? 0], ['처리 중', push.pending_claims ?? 0],
  ], { '알림 사용': 'push', 'Android 기기': 'push', 'iOS 기기': 'push', '24시간 발송': 'push', '처리 중': 'push' });
  const ingredients = snapshot.ingredients ?? {};
  byId('ingredient-summary').innerHTML = metricRows([
    ['표준 재료', ingredients.canonical ?? 0], ['식약처 재료명', ingredients.source_names ?? 0],
    ['미연결 재료명', ingredients.unmapped_source_names ?? 0], ['상품', ingredients.products ?? 0],
    ['미연결 상품', ingredients.unmapped_products ?? 0], ['공개 레시피', ingredients.recipes ?? 0],
  ], { '표준 재료': 'catalog:ingredient', '식약처 재료명': 'catalog:source', '미연결 재료명': 'catalog:source', '상품': 'catalog:product', '미연결 상품': 'catalog:product', '공개 레시피': 'catalog:recipe' });
}

function openDashboardTarget(target) {
  const [page, kind, filter] = target.split(':');
  if (page === 'detail') return openMetricDetails(kind, 1);
  if (page === 'community') {
    byId('community-kind').value = kind;
    setCommunityStatuses(false);
    byId('community-status').value = filter || '';
    communityPage = 1;
  } else if (page === 'users') {
    byId('users-provider').value = 'all';
    byId('users-search').value = '';
    userPage = 1;
  } else if (page === 'catalog') {
    byId('catalog-kind').value = kind;
    byId('catalog-search').value = '';
    catalogPage = 1;
  }
  navigateAdminPage(page);
}

async function openMetricDetails(kind, page = 1) {
  const title = { likes: '레시피별 좋아요', follows: '팔로우 관계' }[kind];
  if (!title) return;
  const dialog = byId('metric-dialog');
  byId('metric-title').textContent = title;
  byId('metric-items').innerHTML = '<p class="empty-admin">상세 기록을 불러오는 중이에요…</p>';
  if (!dialog.open) dialog.showModal();
  const { data, error } = await db.rpc('operator_list_community_engagement', { p_kind: kind, p_query: null, p_page: page, p_page_size: 25 });
  if (error) {
    byId('metric-items').innerHTML = `<p class="empty-admin">기록을 불러오지 못했어요: ${escapeHtml(error.message)}</p>`;
    return;
  }
  byId('metric-total').textContent = `${Number(data.total).toLocaleString('ko-KR')}건 · 최신순`;
  byId('metric-items').innerHTML = (data.items ?? []).map((item) => `<article><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.detail)}</span></article>`).join('') || '<p class="empty-admin">표시할 기록이 없습니다.</p>';
  byId('metric-pagination').innerHTML = pageControl('metric', page, Number(data.total) || 0, 25);
  document.querySelectorAll('[data-metric-page]').forEach((button) => button.addEventListener('click', () => openMetricDetails(kind, Number(button.dataset.metricPage))));
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-dashboard-target]');
  if (button) openDashboardTarget(button.dataset.dashboardTarget);
});

const kstDate = () => {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const utcDate = (date) => date.toISOString().slice(0, 10);

function getTrendRange(grain, today = kstDate()) {
  const [year, month, day] = today.split('-').map(Number);
  const current = new Date(Date.UTC(year, month - 1, day));
  if (grain === 'day') return { from: utcDate(new Date(Date.UTC(year, month - 1, day - 29))), to: today };
  if (grain === 'week') {
    const mondayOffset = (current.getUTCDay() + 6) % 7;
    const weekStart = new Date(Date.UTC(year, month - 1, day - mondayOffset));
    return { from: utcDate(new Date(weekStart.getTime() - 77 * 86400000)), to: today };
  }
  if (grain === 'month') return { from: utcDate(new Date(Date.UTC(year, month - 12, 1))), to: today };
  return { from: `${year - 4}-01-01`, to: today };
}

function trendTicks(max) {
  const ceilingValue = Math.max(1, Math.ceil(Number(max) || 0));
  const step = Math.max(1, Math.ceil(ceilingValue / 3));
  const ceiling = Math.ceil(ceilingValue / step) * step;
  return [...new Set(Array.from({ length: ceiling / step + 1 }, (_, index) => index * step))];
}

function formatTrendPeriod(period, grain) {
  const [year, month, day] = String(period).slice(0, 10).split('-').map(Number);
  if (!year || !month) return String(period);
  if (grain === 'year') return `${year}년`;
  if (grain === 'month') return `${String(year).slice(-2)}.${month}`;
  return grain === 'week' ? `${month}/${day} 주` : `${month}/${day}`;
}

function fullTrendPeriod(period, grain) {
  const [year, month, day] = String(period).slice(0, 10).split('-').map(Number);
  if (!year || !month) return String(period);
  if (grain === 'year') return `${year}년`;
  if (grain === 'month') return `${year}년 ${month}월`;
  return `${year}년 ${month}월 ${day}일${grain === 'week' ? ' 시작 주' : ''}`;
}

function trendMarker(shape, x, y, color) {
  const stroke = 'stroke="#fffdf8" stroke-width="1.5"';
  if (shape === 'square') return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${color}" ${stroke}/>`;
  if (shape === 'triangle') return `<path d="M ${x} ${y - 5} L ${x + 5} ${y + 4} L ${x - 5} ${y + 4} Z" fill="${color}" ${stroke}/>`;
  return `<circle cx="${x}" cy="${y}" r="4" fill="${color}" ${stroke}/>`;
}

function renderTrendChart(data) {
  const chart = byId('trend-chart');
  const table = byId('trend-table');
  const buckets = data?.buckets ?? [];
  if (!buckets.length) {
    chart.innerHTML = '<p class="empty-admin">표시할 활동 기록이 없습니다.</p>';
    chart.setAttribute('aria-label', '표시할 활동 기록이 없습니다.');
    table.innerHTML = '';
    return;
  }
  const series = [
    { key: 'new_users', label: '신규 가입', color: '#2563EB', marker: 'circle' },
    { key: 'review_submissions', label: '검토 요청', color: '#D99A00', marker: 'square' },
    { key: 'moderations', label: '처리 완료', color: '#DC2626', marker: 'triangle' },
  ];
  const width = 720, height = 250, left = 44, right = 14, top = 16, bottom = 35;
  const values = buckets.flatMap((bucket) => series.map(({ key }) => Number(bucket[key]) || 0));
  const max = Math.max(1, ...values);
  const ticks = trendTicks(max);
  const chartMax = ticks.at(-1) || 1;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const x = (i) => left + (buckets.length === 1 ? plotWidth / 2 : i * plotWidth / (buckets.length - 1));
  const y = (value) => top + plotHeight - (value / chartMax) * plotHeight;
  const grid = [...ticks].reverse().map((value, i) => {
    const pos = top + i * plotHeight / (ticks.length - 1);
    return `<line x1="${left}" y1="${pos}" x2="${width - right}" y2="${pos}" stroke="#d9dfd3"/><text x="${left - 8}" y="${pos + 4}" text-anchor="end">${value}</text>`;
  }).join('');
  const lines = series.map(({ key, color, marker }) => {
    const points = buckets.map((bucket, index) => `${x(index)},${y(Number(bucket[key]) || 0)}`).join(' ');
    const markers = buckets.map((bucket, index) => trendMarker(marker, x(index), y(Number(bucket[key]) || 0), color)).join('');
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3"/>${markers}`;
  }).join('');
  const labelIndexes = new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1]);
  const xLabels = [...labelIndexes].map((index) => {
    const bucket = buckets[index];
    const summary = `${fullTrendPeriod(bucket.period, data.grain)} · ${series.map(({ key, label }) => `${label}: ${Number(bucket[key]) || 0}`).join(' · ')}`;
    return `<text class="trend-date-hit" x="${x(index)}" y="${height - 8}" text-anchor="middle" tabindex="0" role="img" data-trend-index="${index}" aria-label="${escapeHtml(summary)}">${escapeHtml(formatTrendPeriod(bucket.period, data.grain))}</text>`;
  }).join('');
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="신규 가입, 검토 요청, 처리 완료의 기간별 추이">${grid}${lines}${xLabels}</svg><div class="trend-tooltip" role="tooltip" hidden></div><div class="trend-legend">${series.map(({ label, color, marker }) => `<span><svg viewBox="0 0 28 14" aria-hidden="true"><line x1="1" y1="7" x2="27" y2="7" stroke="${color}" stroke-width="3"/>${trendMarker(marker, 14, 7, color)}</svg>${label}</span>`).join('')}</div>`;
  const svg = chart.querySelector('svg');
  const tooltip = chart.querySelector('.trend-tooltip');
  let touchTimer;
  function showTrendTooltip(index, clientX, clientY) {
    const bucket = buckets[index];
    if (!bucket) return;
    tooltip.textContent = `${fullTrendPeriod(bucket.period, data.grain)}\n${series.map(({ key, label }) => `${label}: ${Number(bucket[key]) || 0}`).join('\n')}`;
    tooltip.hidden = false;
    const chartBounds = chart.getBoundingClientRect();
    const left = Math.max(8, Math.min(clientX - chartBounds.left + 12, chartBounds.width - tooltip.offsetWidth - 8));
    const preferredTop = clientY - chartBounds.top + 14;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${preferredTop + tooltip.offsetHeight > chartBounds.height ? Math.max(8, clientY - chartBounds.top - tooltip.offsetHeight - 12) : preferredTop}px`;
  }
  function hideTrendTooltip() { tooltip.hidden = true; }
  svg.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const bounds = svg.getBoundingClientRect();
    const viewX = (event.clientX - bounds.left) * width / bounds.width;
    if (viewX < left || viewX > width - right) return hideTrendTooltip();
    const index = buckets.length === 1 ? 0 : Math.round((viewX - left) / plotWidth * (buckets.length - 1));
    showTrendTooltip(index, event.clientX, event.clientY);
  });
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    const bounds = svg.getBoundingClientRect();
    const viewX = (event.clientX - bounds.left) * width / bounds.width;
    if (viewX < left || viewX > width - right) return hideTrendTooltip();
    const index = buckets.length === 1 ? 0 : Math.round((viewX - left) / plotWidth * (buckets.length - 1));
    showTrendTooltip(index, event.clientX, event.clientY);
    clearTimeout(touchTimer);
    touchTimer = setTimeout(hideTrendTooltip, 4500);
  });
  svg.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') hideTrendTooltip(); });
  svg.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-trend-index]');
    if (!target) return;
    const bounds = target.getBoundingClientRect();
    showTrendTooltip(Number(target.dataset.trendIndex), bounds.left + bounds.width / 2, bounds.top);
  });
  svg.addEventListener('focusout', (event) => {
    if (!event.relatedTarget?.closest?.('[data-trend-index]')) hideTrendTooltip();
  });
  chart.setAttribute('aria-label', '신규 가입, 검토 요청, 처리 완료의 기간별 추이');
  table.innerHTML = `<table><caption class="sr-only">운영 활동 시계열 데이터</caption><thead><tr><th scope="col">기간</th><th scope="col">신규 가입</th><th scope="col">검토 요청</th><th scope="col">처리 완료</th></tr></thead><tbody>${buckets.map((bucket) => `<tr><th scope="row">${escapeHtml(formatTrendPeriod(bucket.period, data.grain))}</th>${series.map(({ key }) => `<td>${Number(bucket[key]) || 0}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

async function loadTrend() {
  const grain = byId('trend-grain').value;
  const { from, to } = getTrendRange(grain);
  byId('trend-chart').innerHTML = '<p class="empty-admin">추이를 불러오는 중이에요…</p>';
  const { data, error } = await db.rpc('operator_dashboard_timeseries', { p_grain: grain, p_from: from, p_to: to });
  if (error) {
    byId('trend-chart').innerHTML = '<p class="empty-admin">추이를 불러오지 못했어요. 새로고침 후 다시 확인해 주세요.</p>';
    byId('trend-table').innerHTML = '';
    return status(`운영 추이를 불러오지 못했어요: ${error.message}`);
  }
  renderTrendChart(data);
}

let userPage = 1;
let kitchenPage = 1;
let userRows = [];
let kitchenRows = [];
let catalogPage = 1;
let catalogRows = [];
const splitTags = (value) => value.split(',').map((item) => item.trim()).filter(Boolean);
const pageControl = (type, page, total, pageSize) => {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  return `<button class="secondary-button" type="button" data-${type}-page="${Math.max(1, page - 1)}" ${page <= 1 ? 'disabled' : ''}>이전</button><span>${page} / ${lastPage}</span><button class="secondary-button" type="button" data-${type}-page="${Math.min(lastPage, page + 1)}" ${page >= lastPage ? 'disabled' : ''}>다음</button>`;
};

function renderUsers(data) {
  userRows = data.items ?? [];
  byId('users-total').textContent = `${data.total ?? 0}명`;
  const providerLabel = { google: 'Google', kakao: '카카오', email: '이메일' };
  byId('user-list').innerHTML = userRows.map((user) => {
    const providers = (user.providers ?? [user.provider]).map((provider) => providerLabel[provider] || provider).join(' · ');
    return `<tr><td data-label="계정">${escapeHtml(user.email)}</td><td data-label="로그인 방식">${escapeHtml(providers || '이메일')}</td><td data-label="닉네임">${escapeHtml(user.display_name || '닉네임 없음')}</td><td data-label="키친">${escapeHtml(user.kitchen || '없음')}</td><td data-label="최근 앱 접속">${escapeHtml(appVisitText(user.last_seen_at))}</td><td data-label="가입일">${escapeHtml(dateText(user.created_at))}</td><td data-label="상세"><button class="secondary-button" data-user-open="${escapeHtml(user.id)}" type="button">보기</button></td></tr>`;
  }).join('') || '<tr><td colspan="7">검색 결과가 없습니다.</td></tr>';
  byId('users-pagination').innerHTML = pageControl('user', userPage, Number(data.total) || 0, 25);
  document.querySelectorAll('[data-user-open]').forEach((button) => button.addEventListener('click', () => openUserDetail(button.dataset.userOpen)));
  document.querySelectorAll('[data-user-page]').forEach((button) => button.addEventListener('click', () => { userPage = Number(button.dataset.userPage); loadUsers(); }));
}

async function loadUsers() {
  if (byId('page-users').hidden) return;
  status('사용자 목록을 불러오는 중이에요…');
  const { data, error } = await db.rpc('operator_list_users', { p_query: byId('users-search').value.trim() || null, p_provider: byId('users-provider').value, p_page: userPage, p_page_size: 25 });
  if (error) return status(`사용자 목록을 불러오지 못했어요: ${error.message}`);
  renderUsers(data ?? { total: 0, items: [] });
  status('사용자 목록을 업데이트했습니다.');
}

/* USER_ACTIVITY_RENDERER_START */
function renderUserActivityMarkup(item) {
  const entities = { inventory: '재료', shopping: '장보기' };
  const operations = { created: '추가', updated: '수정', deleted: '삭제' };
  const fields = {
    name: '이름', quantity_state: '수량 기록 방식', quantity: '수량', unit: '단위', location: '보관 위치',
    date_kind: '표시 날짜 종류', label_date: '표시 날짜', opened_at: '개봉 날짜',
    confirmed: '확인 상태', checked: '장보기 완료',
  };
  const valueText = (value, field) => {
    if (value === null || value === undefined || value === '') return '없음';
    if (typeof value === 'boolean') return value ? '예' : '아니요';
    if (field === 'quantity_state' && ['exact', 'present', 'low'].includes(value)) return { exact: '정확한 수량', present: '있음', low: '조금 남음' }[value];
    return typeof value === 'number' ? new Intl.NumberFormat('ko-KR').format(value) : String(value);
  };
  const details = item.details && typeof item.details === 'object' ? item.details : {};
  let detailMarkup = '';
  if (['inventory', 'shopping'].includes(details.entity) && ['created', 'updated', 'deleted'].includes(details.operation)) {
    const changes = Array.isArray(details.changes)
      ? details.changes.filter((change) => change && typeof change === 'object').slice(0, 8)
      : [];
    const changeRows = changes.map((change) => {
      const field = fields[change.field] || String(change.field || '변경 항목');
      return `<li><span class="user-activity-field">${escapeHtml(field)}</span><span class="user-activity-values"><del>${escapeHtml(valueText(change.before, change.field))}</del><span aria-hidden="true">→</span><ins>${escapeHtml(valueText(change.after, change.field))}</ins></span></li>`;
    }).join('');
    const itemName = escapeHtml(details.item_name || '항목');
    detailMarkup = `<details class="user-activity-details"><summary><span>${entities[details.entity]} · ${operations[details.operation]}</span><strong>${itemName}</strong><small>${changes.length}개 변경</small></summary>${changeRows ? `<ul class="user-activity-changes">${changeRows}</ul>` : '<p class="user-activity-no-changes">변경 필드가 없습니다.</p>'}</details>`;
  }
  return `<li class="user-activity-event"><div class="user-activity-head"><strong>${escapeHtml(item.action)}</strong><time>${escapeHtml(dateText(item.at))}</time></div>${detailMarkup}</li>`;
}
/* USER_ACTIVITY_RENDERER_END */

function userDetailMarkup(user, preview) {
  const number = (value) => new Intl.NumberFormat('ko-KR').format(Number(value) || 0);
  const providers = (user.providers ?? [user.provider]).map((provider) => ({ google: 'Google', kakao: '카카오', email: '이메일' }[provider] || provider)).join(' · ');
  const kitchenRoles = { owner: '소유자', editor: '편집자', viewer: '조회자' };
  const kitchens = (user.kitchens ?? []).map((kitchen) => {
    const inventoryId = `user-kitchen-inventory-${kitchen.id}`;
    return `<article class="user-profile-kitchen"><div><strong>${escapeHtml(kitchen.name)}</strong><span>${escapeHtml(kitchenRoles[kitchen.role] ?? kitchen.role)}${kitchen.archived_at ? ' · 보관됨' : ' · 사용 중'}</span></div><p>멤버 ${number(kitchen.member_count)}명 · 재료 ${number(kitchen.inventory_count)}개 · 장보기 미완료 ${number(kitchen.shopping_open)}개</p><button class="secondary-button" data-user-inventory="${escapeHtml(kitchen.id)}" aria-controls="${escapeHtml(inventoryId)}" aria-expanded="true" type="button">재료 목록 접기</button><div id="${escapeHtml(inventoryId)}" data-inventory-content aria-live="polite"></div></article>`;
  }).join('') || '<p class="empty-admin">연결된 키친이 없습니다.</p>';
  const community = user.community ?? {};
  const communityItems = [
    ['유저 레시피', community.recipes], ['공개 레시피', community.published_recipes], ['작성 후기', community.reviews],
    ['받은 후기', community.reviews_received], ['받은 좋아요', community.likes_received], ['받은 신고', community.reports_received],
    ['작성한 신고', community.reports_filed], ['저장한 한끼유저 레시피', community.saved_community_recipes],
    ['저장한 알뜰한끼 레시피', community.saved_official_recipes], ['좋아요한 알뜰한끼 레시피', community.liked_official_recipes],
    ['팔로잉', community.following], ['팔로워', community.followers],
  ].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${number(value)}</strong></div>`).join('');
  const activity = (user.activity ?? []).slice(0, 50).map(renderUserActivityMarkup).join('') || '<li class="user-profile-empty-row">현재 기록된 활동이 없습니다.</li>';
  const consent = user.analytics_consent ?? {};
  const searchEvents = (user.search_events ?? []).slice(0, 100).map((item) => `<li><strong>${escapeHtml(item.ingredient_name)}</strong><span>${escapeHtml(({ inventory: '재료', recipe_catalog: '레시피 검색', recipe_suggestions: '재료 추천', shopping_list: '장보기', recipe_detail: '레시피 상세' })[item.surface] || item.surface)}</span><time>${escapeHtml(dateText(item.at))}</time></li>`).join('') || '<li class="user-profile-empty-row">동의하지 않았거나 최근 90일 검색 기록이 없습니다.</li>';
  const topIngredients = (user.search_counts?.top_ingredients ?? []).map((item) => `<span>${escapeHtml(item.ingredient_name)} <b>${number(item.count)}</b></span>`).join('') || '<span>집계할 검색이 없습니다.</span>';
  const savedRecipes = (user.saved_recipes ?? []).map((item) => `<li><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.kind)}</span><time>${escapeHtml(dateText(item.at))}</time></li>`).join('') || '<li class="user-profile-empty-row">저장한 레시피가 없습니다.</li>';
  const acceptedPolicies = (user.policy_acceptances ?? []).map((item) => `<li><strong>${escapeHtml(item.kind === 'terms' ? '이용약관' : '개인정보처리방침')}</strong><span>${escapeHtml(item.version)}</span><time>${escapeHtml(dateText(item.accepted_at))}</time></li>`).join('') || '<li class="user-profile-empty-row">확인된 동의 기록이 없습니다.</li>';
  const push = user.push ?? {};
  const locked = preview.is_self || preview.is_operator;
  const action = locked ? '<p class="empty-admin">본인과 운영자 계정은 이용 제한 대상에서 제외됩니다.</p>' : `<button class="${user.is_banned ? 'secondary-button' : 'danger-button'}" data-user-ban="${escapeHtml(user.id)}" data-banned="${user.is_banned ? 'true' : 'false'}" type="button">${user.is_banned ? '이용 제한 해제' : '이용 제한'}</button>`;
  const stats = [
    ['키친', (user.kitchens ?? []).length], ['커뮤니티 레시피', community.recipes],
    ['최근 90일 재료 검색', user.search_counts?.total], ['표시된 활동 기록', (user.activity ?? []).slice(0, 50).length],
  ].map(([label, value]) => `<article><span>${escapeHtml(label)}</span><strong>${number(value)}</strong></article>`).join('');
  const platforms = (push.platforms ?? []).map((item) => item === 'ios' ? 'iOS' : item === 'android' ? 'Android' : item).join(' · ') || '등록된 기기 없음';
  return `<div class="user-profile-heading"><div><p class="eyebrow">ACCOUNT PROFILE</p><h2 id="user-profile-title" tabindex="-1">${escapeHtml(user.display_name || '닉네임 없음')}</h2><p>${escapeHtml(user.email)} · ${escapeHtml(providers)}</p></div><button class="secondary-button" data-user-close type="button">닫기</button></div>
    <div id="user-profile-summary" class="user-profile-summary"><div><span>${user.is_banned ? '이용 제한 중' : '계정 상태'}</span><strong>${user.is_banned ? `제한 · ${escapeHtml(dateText(user.banned_until))}` : '이용 가능'}</strong><dl class="user-profile-times">${[
      ['가입일', dateText(user.created_at)],
      ['최근 앱 접속', appVisitText(user.last_seen_at)],
      ['최근 인증 로그인', appVisitText(user.last_sign_in_at)],
      ['최근 기록된 활동', appVisitText(user.activity?.[0]?.at)],
    ].map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl></div><div class="user-profile-metrics">${stats}</div></div>
    <nav class="user-profile-nav" aria-label="사용자 상세 섹션">${[['user-profile-kitchens','키친'],['user-profile-community','커뮤니티'],['user-profile-privacy','동의·알림'],['user-profile-searches','재료 검색'],['user-profile-activity','활동'],['user-profile-actions','계정 조치']].map(([id,label])=>`<a href="#${id}">${label}</a>`).join('')}</nav>
    <div class="user-profile-grid">
      <section id="user-profile-kitchens" class="user-profile-card"><p class="eyebrow">HOUSEHOLD</p><h3>이 사용자가 속한 키친</h3><div class="user-profile-kitchens">${kitchens}</div><p class="user-profile-note">키친의 재료 목록은 멤버가 함께 사용하는 보관함입니다. 펼치면 재료별 등록자와 최근 변경자도 확인할 수 있으며, 조회 기록은 감사 로그에 남습니다.</p></section>
      <section id="user-profile-community" class="user-profile-card"><p class="eyebrow">COMMUNITY</p><h3>레시피와 참여</h3><div class="user-profile-community-metrics">${communityItems}</div><h4>최근 저장한 레시피</h4><ul class="user-profile-list">${savedRecipes}</ul></section>
      <section id="user-profile-privacy" class="user-profile-card"><p class="eyebrow">PREFERENCES</p><h3>동의와 알림</h3><div class="user-profile-consent"><strong>${consent.enabled ? '계정별 재료 검색 기록 동의' : '계정별 재료 검색 기록 미동의'}</strong><span>개인정보 버전 ${escapeHtml(consent.policy_version || '기록 없음')}</span><small>동의 ${escapeHtml(dateText(consent.consented_at))} · 철회 ${escapeHtml(dateText(consent.revoked_at))}</small></div><dl><div><dt>푸시 알림</dt><dd>${push.enabled ? '켜짐' : '꺼짐'}</dd></div><div><dt>활성 기기</dt><dd>${number(push.active_devices)}대 · ${escapeHtml(platforms)}</dd></div><div><dt>알림 종류</dt><dd>${[['expiry','기한'],['recipes','요리'],['kitchen','키친'],['shopping','장보기']].filter(([key])=>push[key]).map(([,label])=>label).join(' · ') || '선택 없음'}</dd></div></dl><h4>최근 약관 동의</h4><ul class="user-profile-list">${acceptedPolicies}</ul><p class="user-profile-note">기기 푸시 토큰과 원문 입력은 운영 화면에 노출하지 않습니다.</p></section>
      <section id="user-profile-searches" class="user-profile-card user-profile-search-card"><p class="eyebrow">INGREDIENT INTENT · LAST 90 DAYS</p><h3>검색한 재료</h3><p class="user-profile-note">사용자가 별도 동의한 경우에만 표준 재료와 검색 화면을 표시합니다. 자유 입력 원문과 수량은 저장하지 않습니다.</p><div class="user-profile-top-ingredients">${topIngredients}</div><ul class="user-profile-list user-profile-search-list">${searchEvents}</ul></section>
      <section id="user-profile-activity" class="user-profile-card"><p class="eyebrow">RECENT ACTIVITY</p><h3>최근 90일 활동 · 최대 50건</h3><ul class="user-activity-list">${activity}</ul><p class="user-profile-note">재료·장보기는 항목 이름과 허용된 필드의 변경 전·후를 표시합니다. 바코드, 레시피·후기·신고 본문과 사진은 상세 로그에 넣지 않으며 90일 후 정리합니다.</p></section>
      <section id="user-profile-actions" class="user-profile-card user-profile-actions"><p class="eyebrow">ACCOUNT ACTIONS</p><h3>계정 조치와 탈퇴 영향</h3><p>${escapeHtml(preview.instruction || '계정 탈퇴는 앱에서 진행해야 합니다.')}</p><p>소유 키친 ${number(preview.owned_kitchens)}개 · 레시피 ${number(preview.community_recipes)}개 · 사진 ${number(preview.community_photos)}개</p>${action}</section>
    </div>`;
}

async function openUserDetail(id) {
  const panel = byId('users-detail');
  panel.classList.add('user-profile-detail');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '사용자 상세 프로필');
  panel.hidden = false;
  panel.innerHTML = '<p class="empty-admin">계정 상세를 불러오는 중이에요…</p>';
  const [{ data: user, error }, { data: preview, error: previewError }] = await Promise.all([
    db.rpc('operator_get_user_detail', { p_user_id: id }),
    db.rpc('operator_user_delete_preview', { p_user_id: id }),
  ]);
  if (error || previewError) {
    panel.innerHTML = `<p class="empty-admin">계정 상세를 불러오지 못했어요: ${escapeHtml((error || previewError).message)}</p><button class="secondary-button" data-user-close type="button">닫기</button>`;
  } else panel.innerHTML = userDetailMarkup(user, preview);
  panel.querySelector('[data-user-close]')?.addEventListener('click', () => { panel.hidden = true; panel.removeAttribute('aria-modal'); });
  bindInventoryButtons(panel);
  panel.querySelector('h2')?.focus();
  panel.onkeydown = (event) => {
    if (event.key === 'Escape') { panel.hidden = true; panel.removeAttribute('aria-modal'); }
  };
  panel.querySelector('[data-user-ban]')?.addEventListener('click', () => changeUserBan(id, panel.querySelector('[data-user-ban]').dataset.banned === 'true'));
}

async function changeUserBan(id, currentlyBanned) {
  const request = await requestReason(currentlyBanned ? '이용 제한 해제' : '사용자 이용 제한', currentlyBanned ? '이용 제한 해제 사유를 기록합니다.' : '계정을 일시 제한합니다. 본인과 다른 운영자 계정은 제한할 수 없습니다.', null, currentlyBanned ? null : 720);
  if (!request) return;
  status('계정 상태를 변경하는 중이에요…');
  const { data, error } = await db.functions.invoke('operator-auth-admin', { body: { action: currentlyBanned ? 'unban' : 'ban', target_user_id: id, reason: request.reason, ...(currentlyBanned ? {} : { duration_hours: request.durationHours }) } });
  if (error || data?.error) return status(`계정 상태를 변경하지 못했어요: ${data?.error || error.message}`);
  await Promise.all([openUserDetail(id), loadUsers()]);
  status(currentlyBanned ? '이용 제한을 해제했습니다.' : '사용자 이용을 제한했습니다.');
}

function kitchenRow(kitchen) {
  const owner = kitchen.owner_display_name || '닉네임 없음';
  const ownerEmail = kitchen.owner_email_masked ? ` · ${kitchen.owner_email_masked}` : '';
  return `<button class="admin-record-row" type="button" data-kitchen-open="${escapeHtml(kitchen.id)}"><span><strong>${escapeHtml(kitchen.name)}</strong><small>소유자 · ${escapeHtml(owner)}${escapeHtml(ownerEmail)}</small><small>${kitchen.member_count}명 · 활성 초대 ${kitchen.active_invites}개 · ${escapeHtml(dateText(kitchen.created_at))}</small></span><span class="record-status">${kitchen.archived_at ? '보관됨' : '사용 중'}</span></button>`;
}

function renderKitchens(data) {
  kitchenRows = data.items ?? [];
  byId('kitchens-total').textContent = `${data.total ?? 0}개`;
  byId('kitchens-list').innerHTML = kitchenRows.length ? kitchenRows.map(kitchenRow).join('') : '<p class="empty-admin">검색 결과가 없습니다.</p>';
  byId('kitchens-pagination').innerHTML = pageControl('kitchen', kitchenPage, Number(data.total) || 0, 25);
  document.querySelectorAll('[data-kitchen-open]').forEach((button) => button.addEventListener('click', () => openKitchenDetail(button.dataset.kitchenOpen)));
  document.querySelectorAll('[data-kitchen-page]').forEach((button) => button.addEventListener('click', () => { kitchenPage = Number(button.dataset.kitchenPage); loadKitchens(); }));
}

async function loadSavingsSummary(target, kitchenId = null) {
  const { data, error } = await db.rpc('operator_kitchen_savings', { p_kitchen: kitchenId });
  if (!target?.isConnected) return;
  if (error || !data) {
    target.textContent = '절약 기록을 불러오지 못했어요.';
    return;
  }
  const number = (value) => Number(value ?? 0).toLocaleString('ko-KR');
  const kitchens = kitchenId ? '' : `기록 키친 ${number(data.kitchens)}개 · `;
  target.textContent = `${kitchens}완료 ${number(data.completed)}건 (구매가 기록 ${number(data.priced)}건) · 이번 달 약 ${number(data.month_won)}원 · 누적 약 ${number(data.total_won)}원 (추정)`;
  if (kitchenId && Number.isInteger(data.growth_weeks)) {
    target.textContent += ` · 누적 완료 ${number(data.growth_weeks)}주 · 최근 8주 중 ${number(data.active_weeks)}주`;
  }
}

async function loadKitchens() {
  if (byId('page-kitchens').hidden) return;
  status('키친 목록을 불러오는 중이에요…');
  void loadSavingsSummary(byId('kitchens-savings'));
  const { data, error } = await db.rpc('operator_list_kitchens', { p_query: byId('kitchens-search').value.trim() || null, p_page: kitchenPage, p_page_size: 25 });
  if (error) return status(`키친 목록을 불러오지 못했어요: ${error.message}`);
  renderKitchens(data ?? { total: 0, items: [] });
  status('키친 목록을 업데이트했습니다.');
}

function bindInventoryButtons(panel) {
  panel.querySelectorAll('[data-user-inventory]').forEach((button) => {
    const content = button.nextElementSibling;
    loadKitchenInventory(content, button.dataset.userInventory, 1, undefined, true);
    button.addEventListener('click', () => {
      content.hidden = !content.hidden;
      button.setAttribute('aria-expanded', String(!content.hidden));
      button.textContent = content.hidden ? '이 키친 재료 보기' : '재료 목록 접기';
      if (!content.hidden) loadKitchenInventory(content, button.dataset.userInventory, 1, undefined, true);
    });
  });
}

/* KITCHEN_INVENTORY_RENDERER_START */
const kitchenEventLabels = {
  created: '추가', used: '사용', discarded: '폐기', opened: '개봉',
  quantity_changed: '수량 변경', metadata_changed: '정보 수정', deleted: '삭제',
};

const kitchenDateKinds = {
  consume_by: '소비기한', sell_by: '유통기한', best_before: '품질유지기한',
  manufactured: '제조일', unknown: '날짜 미확인',
};

function kitchenQuantity(item) {
  if (item.quantity_state === 'present') return '있어요';
  if (item.quantity_state === 'low') return '조금 남음';
  return item.quantity == null ? '' : [item.quantity, item.unit].filter((value) => value != null).join(' ');
}

function kitchenLabelDate(item) {
  if (!item.label_date) return kitchenDateKinds[item.date_kind] ?? '';
  return [kitchenDateKinds[item.date_kind], item.label_date].filter(Boolean).join(' ') +
    (item.date_verified ? '' : ' · 확인 필요');
}

function kitchenInventoryMarkup(data, showActors = false, linkLots = showActors) {
  const items = (data.items ?? []).map((item) => `<tr><th scope="row">${linkLots ?
    `<button class="kitchen-item-link" type="button" data-kitchen-lot="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button>` :
    escapeHtml(item.name)}</th><td>${escapeHtml(item.location)}</td><td>${escapeHtml(kitchenQuantity(item))}</td><td>${escapeHtml(kitchenLabelDate(item) || '—')}</td>
    ${showActors ? `<td>${escapeHtml(item.created_by_name || '기록 없음')}</td><td><strong>${escapeHtml(item.last_actor_name || '기록 없음')}</strong><small>${item.last_event_type ? escapeHtml(kitchenEventLabels[item.last_event_type] ?? '상태 변경') + ' · ' : ''}${escapeHtml(dateText(item.last_event_at || item.updated_at))}</small></td>` :
    `<td>${escapeHtml(dateText(item.updated_at))}</td>`}</tr>`).join('');
  return `<p>현재 보관 재료 ${escapeHtml(data.total ?? 0)}개 · 읽기 전용 · 조회 기록이 남습니다.</p>${items ? `<div class="inventory-readonly-table"><table><thead><tr><th>재료</th><th>보관</th><th>수량·상태</th><th>표시 날짜</th>${showActors ? '<th>등록자</th><th>최근 변경</th>' : '<th>최근 수정</th>'}</tr></thead><tbody>${items}</tbody></table></div>` : '<p class="empty-admin">현재 보관 중인 재료가 없습니다.</p>'}`;
}

function kitchenActivityMarkup(items) {
  if (!items.length) return '<p class="empty-admin">조건에 맞는 재료 변경 기록이 없습니다.</p>';
  const fields = [
    ['이름', (state) => state.name],
    ['수량·상태', kitchenQuantity],
    ['보관 위치', (state) => state.location],
    ['표시 날짜', kitchenLabelDate],
    ['개봉', (state) => state.opened_at ? dateText(state.opened_at) : ''],
  ];
  return `<ol class="kitchen-activity-list">${items.map((item) => {
    const before = item.before_state;
    const after = item.after_state;
    const changes = fields.flatMap(([label, format]) => {
      const from = before ? format(before) : '';
      const to = after ? format(after) : '';
      if ((!from && !to) || from === to) return [];
      const value = before && after ? `${from || '미입력'} → ${to || '미입력'}` : to || from;
      return [`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`];
    });
    if (!changes.length && Number(item.delta)) {
      changes.push(`<div><dt>수량 변화</dt><dd>${item.delta > 0 ? '+' : ''}${escapeHtml(item.delta)} ${escapeHtml(item.unit)}</dd></div>`);
    }
    const description = changes.length ? `<dl>${changes.join('')}</dl>` : '<p>저장된 세부 변경값이 없습니다.</p>';
    return `<li><div class="kitchen-event-heading"><time datetime="${escapeHtml(item.created_at)}">${escapeHtml(dateText(item.created_at))}</time><strong>${escapeHtml(item.actor_name || '작업자 기록 없음')}</strong><span class="kitchen-event-label">${escapeHtml(kitchenEventLabels[item.event_type] ?? '상태 변경')}</span></div><h4>${escapeHtml(item.name || '재료명 기록 없음')}</h4>${description}</li>`;
  }).join('')}</ol>`;
}
/* KITCHEN_INVENTORY_RENDERER_END */

async function loadKitchenInventory(content, id, page = 1, onOpenActivity, showActors = Boolean(onOpenActivity)) {
  content.innerHTML = '<p role="status">보관 재료를 불러오는 중이에요…</p>';
  const { data, error } = await db.rpc('operator_list_kitchen_inventory', { p_kitchen_id: id, p_page: page, p_page_size: 50 });
  if (!content.isConnected) return;
  if (error) { content.innerHTML = '<p role="alert">보관 재료를 불러오지 못했어요. 다시 열어주세요.</p>'; return; }
  content.innerHTML = kitchenInventoryMarkup(data, showActors, Boolean(onOpenActivity));
  content.querySelectorAll('[data-kitchen-lot]').forEach((button) => {
    button.onclick = () => onOpenActivity(button.dataset.kitchenLot, button.textContent);
  });
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  if (pages > 1) {
    content.insertAdjacentHTML('beforeend', `<div class="admin-pagination"><button class="secondary-button" data-inventory-prev ${page <= 1 ? 'disabled' : ''}>이전</button><span>${page} / ${pages}</span><button class="secondary-button" data-inventory-next ${page >= pages ? 'disabled' : ''}>다음</button></div>`);
    content.querySelector('[data-inventory-prev]').onclick = () => loadKitchenInventory(content, id, page - 1, onOpenActivity, showActors);
    content.querySelector('[data-inventory-next]').onclick = () => loadKitchenInventory(content, id, page + 1, onOpenActivity, showActors);
  }
}

function kitchenDetailMarkup(kitchen) {
  const roles = { owner: '소유자', editor: '편집자', viewer: '조회자' };
  const owner = kitchen.owner_display_name || '닉네임 없음';
  const ownerEmail = kitchen.owner_email_masked ? ` · ${kitchen.owner_email_masked}` : '';
  const members = (kitchen.members ?? []).map((member) => `<li><strong>${escapeHtml(member.display_name || '닉네임 없음')}</strong> · ${escapeHtml(roles[member.role] ?? member.role)} · 가입 ${escapeHtml(dateText(member.joined_at))}${member.role !== 'owner' ? `<label class="inline-control">권한 <select data-member-role="${escapeHtml(member.user_id)}"><option value="editor" ${member.role === 'editor' ? 'selected' : ''}>편집자</option><option value="viewer" ${member.role === 'viewer' ? 'selected' : ''}>조회자</option></select></label><button class="secondary-button" data-role-save="${escapeHtml(member.user_id)}" type="button">권한 저장</button>` : ' · 소유자 보호'}</li>`).join('');
  const invites = (kitchen.invites ?? []).map((invite) => `<li>${escapeHtml(roles[invite.role] ?? invite.role)} · ${invite.accepted_at ? '수락됨' : invite.revoked_at ? '취소됨' : new Date(invite.expires_at) < new Date() ? '만료됨' : '대기 중'} · 만료 ${escapeHtml(dateText(invite.expires_at))}${!invite.accepted_at && !invite.revoked_at && new Date(invite.expires_at) > new Date() ? `<button class="secondary-button" data-invite-revoke="${escapeHtml(invite.id)}" type="button">초대 취소</button>` : ''}</li>`).join('') || '<li>초대 기록이 없습니다.</li>';
  const archive = kitchen.archived_at ? `<button class="button" data-kitchen-restore="${escapeHtml(kitchen.id)}" type="button">키친 복구</button>` : `<button class="danger-button" data-kitchen-archive="${escapeHtml(kitchen.id)}" data-kitchen-name="${escapeHtml(kitchen.name)}" type="button">키친 보관</button>`;
  const actors = (kitchen.members ?? []).map((member) => `<option value="${escapeHtml(member.user_id)}">${escapeHtml(member.display_name || '닉네임 없음')}</option>`).join('');
  return `<header class="kitchen-detail-heading">
    <button class="detail-close secondary-button" data-kitchen-close type="button">닫기</button>
    <p class="eyebrow">${kitchen.archived_at ? '보관된 키친' : '키친 상세'}</p>
    <h2>${escapeHtml(kitchen.name)}</h2>
    <p><strong>소유자</strong> · ${escapeHtml(owner)}${escapeHtml(ownerEmail)}</p>
    <p>멤버 ${kitchen.members?.length ?? 0}명 · 미완료 장보기 ${escapeHtml(kitchen.shopping_open)}건 · 개설 ${escapeHtml(dateText(kitchen.created_at))}</p>
    ${kitchen.archive_reason ? `<p>보관 사유 ${escapeHtml(kitchen.archive_reason)}</p>` : ''}
  </header>
  <nav class="kitchen-detail-nav" aria-label="키친 상세 메뉴">
    <button type="button" data-kitchen-view="inventory" aria-controls="kitchen-current-inventory" aria-pressed="true">보관 재료</button>
    <button type="button" data-kitchen-view="activity" aria-controls="kitchen-inventory-activity" aria-pressed="false">재료 변경 이력</button>
    <button type="button" data-kitchen-view="members" aria-controls="kitchen-members-detail" aria-pressed="false">멤버·초대</button>
  </nav>
  <section id="kitchen-current-inventory" data-kitchen-section="inventory">
    <h3>보관 재료</h3><p>재료 이름을 누르면 해당 재료의 변경 이력을 볼 수 있어요.</p><div data-kitchen-inventory></div>
  </section>
  <section id="kitchen-inventory-activity" data-kitchen-section="activity" hidden>
    <h3>재료 변경 이력</h3>
    <p>최근 90일 동안의 등록, 사용, 폐기와 수량·보관 정보 변경을 최근 순으로 봅니다.</p>
    <div class="module-toolbar kitchen-activity-filters">
      <label>작업자 <select data-kitchen-actor><option value="">전체 작업자</option>${actors}</select></label>
      <button class="secondary-button" type="button" data-kitchen-clear-lot hidden></button>
    </div>
    <div data-kitchen-events aria-live="polite"></div>
  </section>
  <section id="kitchen-members-detail" data-kitchen-section="members" hidden>
    <h3>멤버</h3><ul class="ops-member-list">${members || '<li>멤버가 없습니다.</li>'}</ul>
    <h3>초대 기록</h3><ul>${invites}</ul>
    <h3>절약 기록</h3><p data-kitchen-savings aria-live="polite"></p>${archive}
  </section>`;

}

function bindKitchenViews(panel, id, initialView) {
  const activity = panel.querySelector('[data-kitchen-events]');
  const actor = panel.querySelector('[data-kitchen-actor]');
  const clearLot = panel.querySelector('[data-kitchen-clear-lot]');
  let lot = null;
  let requestNumber = 0;
  let loadedInventory = false;
  let loadedActivity = false;
  let loadedMembers = false;

  async function loadActivity(page = 1) {
    const request = ++requestNumber;
    activity.innerHTML = '<p role="status">변경 이력을 불러오는 중이에요…</p>';
    const { data, error } = await db.rpc('operator_list_kitchen_inventory_activity', {
      p_kitchen_id: id, p_actor_id: actor.value || null, p_lot_id: lot, p_page: page,
    });
    if (!activity.isConnected || request !== requestNumber) return;
    if (error || !data) {
      activity.innerHTML = '<p role="alert">재료 변경 이력을 불러오지 못했어요.</p><button class="secondary-button" type="button">다시 시도</button>';
      activity.querySelector('button').onclick = () => loadActivity(page);
      return;
    }
    activity.innerHTML = kitchenActivityMarkup(data.items ?? []);
    if (page > 1 || data.has_next) {
      activity.insertAdjacentHTML('beforeend', `<div class="admin-pagination"><button class="secondary-button" type="button" data-event-prev ${page <= 1 ? 'disabled' : ''}>이전</button><span>${page} 페이지</span><button class="secondary-button" type="button" data-event-next ${data.has_next ? '' : 'disabled'}>다음</button></div>`);
      activity.querySelector('[data-event-prev]').onclick = () => loadActivity(page - 1);
      activity.querySelector('[data-event-next]').onclick = () => loadActivity(page + 1);
    }
  }

  function selectView(view) {
    panel.querySelectorAll('[data-kitchen-view]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.kitchenView === view));
    });
    panel.querySelectorAll('[data-kitchen-section]').forEach((section) => {
      section.hidden = section.dataset.kitchenSection !== view;
    });
    panel.scrollTop = 0;
    if (view === 'inventory' && !loadedInventory) {
      loadedInventory = true;
      void loadKitchenInventory(panel.querySelector('[data-kitchen-inventory]'), id, 1, openLotActivity);
    }
    if (view === 'activity' && !loadedActivity) {
      loadedActivity = true;
      void loadActivity();
    }
    if (view === 'members' && !loadedMembers) {
      loadedMembers = true;
      void loadSavingsSummary(panel.querySelector('[data-kitchen-savings]'), id);
    }
  }

  panel.querySelectorAll('[data-kitchen-view]').forEach((button) => {
    button.onclick = () => {
      if (button.dataset.kitchenView === 'activity' && lot) {
        lot = null;
        clearLot.hidden = true;
        void loadActivity();
      }
      selectView(button.dataset.kitchenView);
    };
  });
  actor.onchange = () => loadActivity();
  clearLot.onclick = () => {
    lot = null;
    clearLot.hidden = true;
    void loadActivity();
  };
  function openLotActivity(lotId, name) {
    lot = lotId;
    actor.value = '';
    clearLot.textContent = `${name} 필터 해제 ×`;
    clearLot.hidden = false;
    loadedActivity = true;
    selectView('activity');
    panel.querySelector('[data-kitchen-view="activity"]').focus();
    void loadActivity();
  }

  selectView(initialView);
}

async function openKitchenDetail(id, initialView = 'inventory') {
  const panel = byId('kitchens-detail');
  panel.hidden = false;
  panel.innerHTML = '<button class="detail-close secondary-button" data-kitchen-close type="button">닫기</button><p class="empty-admin">키친 상세를 불러오는 중이에요…</p>';
  const pending = panel.querySelector('[data-kitchen-close]');
  pending.onclick = () => { panel.hidden = true; };
  const { data, error } = await db.rpc('operator_get_kitchen_detail', { p_kitchen_id: id });
  if (!pending.isConnected || panel.hidden) return;
  if (error) panel.innerHTML = `<p class="empty-admin">키친 상세를 불러오지 못했어요: ${escapeHtml(error.message)}</p><button class="secondary-button" data-kitchen-close type="button">닫기</button>`;
  else {
    panel.innerHTML = kitchenDetailMarkup(data);
    bindKitchenViews(panel, id, initialView);
  }
  panel.scrollTop = 0;
  const closeButton = panel.querySelector('[data-kitchen-close]');
  closeButton.focus();
  closeButton.onclick = () => {
    panel.hidden = true;
    panel.replaceChildren();
    document.querySelector(`[data-kitchen-open="${CSS.escape(id)}"]`)?.focus();
  };
  panel.querySelectorAll('[data-invite-revoke]').forEach((button) => button.addEventListener('click', async () => {
    const request = await requestReason('초대 취소', '아직 수락되지 않은 키친 초대 링크를 취소합니다.');
    if (!request) return;
    const result = await db.rpc('operator_revoke_invite', { p_invite_id: button.dataset.inviteRevoke, p_reason: request.reason });
    if (result.error) return status(`초대를 취소하지 못했어요: ${result.error.message}`);
    await Promise.all([closeButton.isConnected && openKitchenDetail(id, 'members'), loadKitchens()]);
    status('초대를 취소했습니다.');
  }));
  panel.querySelectorAll('[data-role-save]').forEach((button) => button.addEventListener('click', async () => {
    const role = panel.querySelector(`[data-member-role="${button.dataset.roleSave}"]`).value;
    const request = await requestReason('키친 권한 변경', '편집자 또는 조회자로 바꿉니다. 운영 사유를 입력해 주세요.');
    if (!request) return;
    const result = await db.rpc('operator_set_kitchen_member_role', { p_kitchen_id: id, p_user_id: button.dataset.roleSave, p_role: role, p_reason: request.reason });
    if (result.error) return status(`권한을 변경하지 못했어요: ${result.error.message}`);
    if (closeButton.isConnected) await openKitchenDetail(id, 'members');
    status('멤버 권한을 변경했습니다.');
  }));
  panel.querySelector('[data-kitchen-archive]')?.addEventListener('click', async (event) => {
    const { reason, confirmation } = await requestReason('키친 보관', '멤버의 키친 접근을 중지합니다. 되돌릴 수 있습니다. 키친 이름과 사유를 입력해 주세요.', event.currentTarget.dataset.kitchenName) ?? {};
    if (!reason) return;
    const result = await db.rpc('operator_archive_kitchen', { p_kitchen_id: id, p_reason: reason, p_confirmation: confirmation });
    if (result.error) return status(`키친을 보관하지 못했어요: ${result.error.message}`);
    await Promise.all([closeButton.isConnected && openKitchenDetail(id, 'members'), loadKitchens()]);
    status('키친을 보관했습니다.');
  });
  panel.querySelector('[data-kitchen-restore]')?.addEventListener('click', async () => {
    const request = await requestReason('키친 복구', '복구하면 멤버가 다시 키친에 접근할 수 있습니다. 사유를 입력해 주세요.');
    if (!request) return;
    const result = await db.rpc('operator_restore_kitchen', { p_kitchen_id: id, p_reason: request.reason });
    if (result.error) return status(`키친을 복구하지 못했어요: ${result.error.message}`);
    await Promise.all([closeButton.isConnected && openKitchenDetail(id, 'members'), loadKitchens()]);
    status('키친을 복구했습니다.');
  });
}

function catalogRow(item) {
  const detail = item.detail ?? {};
  const kind = { ingredient: '표준 식재료', source: '식약처 원문 재료명', product: '바코드 상품', recipe: detail.published ? '공개 레시피' : '비공개 레시피' }[item.kind];
  const sourceStatus = { candidate: '검토 후보', linked: '연결 완료', approved: '검토 승인' }[detail.review_status] || '상태 확인 필요';
  const description = item.kind === 'ingredient' ? `${detail.category} · 재고 ${detail.inventory_refs} · 레시피 ${detail.recipe_refs}`
    : item.kind === 'source' ? `${sourceStatus} · 언급 ${Number(detail.mention_count || 0).toLocaleString('ko-KR')}회 · ${detail.ingredient_id ? `표준 재료 연결 ${detail.ingredient_name || detail.ingredient_id}` : '표준 재료 미연결'}`
      : item.kind === 'product' ? `바코드 ${item.id} · ${detail.ingredient_id || '미연결'}`
        : `${detail.minutes}분 · ${detail.servings}인분 · 재료 ${detail.ingredient_rows?.length ?? 0}개`;
  return `<button class="admin-record-row" type="button" data-catalog-open="${escapeHtml(item.id)}"><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(kind)} · ${escapeHtml(description)}</small></span><span class="record-status">편집</span></button>`;
}

function ingredientOptions(ingredients, selected) {
  return `<option value="">연결하지 않음</option>${ingredients.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === selected ? 'selected' : ''}>${escapeHtml(item.name)} · ${escapeHtml(item.id)}</option>`).join('')}`;
}

function recipeIngredientRow(ingredients, row = {}) {
  return `<div class="catalog-ingredient-row" data-recipe-row><label>식재료<select data-row-ingredient required>${ingredientOptions(ingredients, row.ingredient_id)}</select></label><label>양<input data-row-quantity type="number" min="0.01" step="0.01" value="${escapeHtml(row.quantity ?? '')}" required></label><label>단위<select data-row-unit>${['g','ml','개'].map((unit) => `<option value="${unit}" ${unit === row.unit ? 'selected' : ''}>${unit}</option>`).join('')}</select></label><button class="secondary-button" data-recipe-remove type="button" aria-label="재료 행 삭제">삭제</button></div>`;
}

function catalogDetailMarkup(kind, id, detail = {}, isNew = false, ingredients = []) {
  const input = (label, name, value = '', type = 'text', required = true) => `<label>${label}<input data-field="${name}" type="${type}" value="${escapeHtml(value)}" ${required ? 'required' : ''}></label>`;
  const area = (label, name, value = '', rows = 3, required = false) => `<label>${label}<textarea data-field="${name}" rows="${rows}" ${required ? 'required' : ''}>${escapeHtml(value)}</textarea></label>`;
  let form = '';
  if (kind === 'ingredient') {
    form = `${input('식재료 ID', 'id', id, 'text', true)}${input('표시 이름', 'name', detail.name)}${input('분류', 'category', detail.category)}${input('별칭 · 쉼표로 구분', 'aliases', (detail.aliases ?? []).join(', '), 'text', false)}${input('알레르기 유발 정보 · 쉼표로 구분', 'allergens', (detail.allergens ?? []).join(', '), 'text', false)}<p>재고 ${detail.inventory_refs ?? 0} · 레시피 ${detail.recipe_refs ?? 0} · 상품 ${detail.product_refs ?? 0} 참조</p>`;
  } else if (kind === 'source') {
    const statuses = [['candidate', '검토 후보'], ['linked', '연결 완료'], ['approved', '검토 승인']];
    form = `${input('원천', 'source', detail.source || 'COOKRCP01')}${input('원천 재료명', 'name', detail.name || (isNew ? '' : detail.name))}<label>표준 재료 연결<select data-field="ingredient_id">${ingredientOptions(ingredients, detail.ingredient_id)}</select></label><label>검토 상태<select data-field="review_status">${statuses.map(([value, label]) => `<option value="${value}" ${detail.review_status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><p>원천 언급 수 ${Number(detail.mention_count || 0).toLocaleString('ko-KR')}회</p>`;
  } else if (kind === 'product') {
    form = `${input('바코드', 'barcode', detail.barcode || id, 'text')}${input('상품명', 'name', detail.name)}<label>표준 식재료<select data-field="ingredient_id">${ingredientOptions(ingredients, detail.ingredient_id)}</select></label>${input('원천', 'source', detail.source || 'operator')}<p>재고 참조 ${detail.inventory_refs ?? 0}건</p>`;
  } else {
    const recipeValue = { id: id || '', title: detail.title || '', description: detail.description || '', minutes: detail.minutes || 20, servings: detail.servings || 2, allergens: detail.allergens || [], source: detail.source || 'operator', published: detail.published || false, image_asset: detail.image_asset || '', steps: detail.steps || [] };
    const stepText = (recipeValue.steps ?? []).map((step) => String(step)).join('\n');
    const ingredientRows = detail.ingredient_rows?.length ? detail.ingredient_rows : [{}];
    form = `${input('레시피 ID', 'id', recipeValue.id)}${input('이름', 'title', recipeValue.title)}${area('설명', 'description', recipeValue.description, 3, true)}<div class="catalog-field-row">${input('조리 시간 (분)', 'minutes', recipeValue.minutes, 'number')}${input('인분', 'servings', recipeValue.servings, 'number')}</div>${input('출처', 'source', recipeValue.source)}${input('이미지 경로', 'image_asset', recipeValue.image_asset, 'text', false)}${input('알레르기 정보 · 쉼표로 구분', 'allergens', recipeValue.allergens.join(', '), 'text', false)}<label class="catalog-check"><input data-field="published" type="checkbox" ${recipeValue.published ? 'checked' : ''}>앱에서 공개</label>${area('조리 단계 · 한 줄에 한 단계', 'steps_text', stepText, 7, true)}<fieldset class="catalog-recipe-ingredients"><legend>재료 목록</legend><div data-recipe-ingredients>${ingredientRows.map((row) => recipeIngredientRow(ingredients, row)).join('')}</div><button class="secondary-button" data-recipe-add type="button">재료 추가</button></fieldset>`;
  }
  const refs = kind === 'ingredient' ? (detail.inventory_refs || 0) + (detail.recipe_refs || 0) + (detail.product_refs || 0) : 0;
  return `<button class="detail-close secondary-button" data-catalog-close type="button">닫기</button><p class="eyebrow">${isNew ? '새 항목' : '상세 편집'}</p><h2>${escapeHtml(({ingredient:'표준 식재료',source:'원천 재료명',product:'상품 바코드',recipe:'공식 레시피'})[kind])}</h2><form class="catalog-edit-form" data-catalog-form data-kind="${kind}" data-new="${isNew}">${form}<div class="review-actions"><button class="button" type="submit">저장</button>${kind === 'ingredient' && !isNew ? `<label class="merge-target-label">병합 대상<select data-merge-target>${ingredientOptions(ingredients.filter((item) => item.id !== id), '')}</select></label><button class="secondary-button" data-catalog-merge="${escapeHtml(id)}" type="button">병합</button>${refs === 0 ? `<button class="danger-button" data-catalog-remove="${escapeHtml(id)}" type="button">미사용 재료 삭제</button>` : ''}` : ''}${kind === 'product' && !isNew && !(detail.inventory_refs > 0) ? `<button class="danger-button" data-product-remove="${escapeHtml(id)}" type="button">미사용 상품 삭제</button>` : ''}</div></form>`;
}

async function renderCatalogDetail(item = null, kind = byId('catalog-kind').value) {
  const panel = byId('catalog-detail');
  panel.hidden = false;
  panel.innerHTML = '<p class="empty-admin">상세 편집을 준비하는 중이에요…</p>';
  const [{ data: ingredientData, error }] = await Promise.all([db.rpc('operator_list_catalog', { p_kind: 'ingredient', p_query: null, p_page: 1, p_page_size: 100 })]);
  if (error) return status(`식재료 선택 항목을 불러오지 못했어요: ${error.message}`);
  const ingredients = ingredientData?.items ?? [];
  const detail = item?.detail ?? {};
  panel.innerHTML = catalogDetailMarkup(kind, item?.id || '', detail, !item, ingredients);
  panel.querySelector('[data-catalog-close]').addEventListener('click', () => { panel.hidden = true; });
  panel.querySelector('[data-catalog-form]').addEventListener('submit', (event) => saveCatalog(event, kind, item));
  panel.querySelector('[data-recipe-add]')?.addEventListener('click', () => {
    const list = panel.querySelector('[data-recipe-ingredients]');
    list.insertAdjacentHTML('beforeend', recipeIngredientRow(ingredients));
    bindRecipeRemove(list.lastElementChild);
  });
  panel.querySelectorAll('[data-recipe-remove]').forEach(bindRecipeRemove);
  panel.querySelector('[data-catalog-merge]')?.addEventListener('click', () => mergeCatalogIngredient(item.id, panel.querySelector('[data-merge-target]').value));
  panel.querySelector('[data-catalog-remove]')?.addEventListener('click', () => removeUnusedIngredient(item.id));
  panel.querySelector('[data-product-remove]')?.addEventListener('click', () => removeUnusedProduct(item.id));
}

function bindRecipeRemove(buttonOrRow) {
  const button = buttonOrRow.matches?.('[data-recipe-remove]') ? buttonOrRow : buttonOrRow.querySelector('[data-recipe-remove]');
  button?.addEventListener('click', () => {
    const list = button.closest('[data-recipe-ingredients]');
    if (list.children.length > 1) button.closest('[data-recipe-row]').remove();
  });
}

function catalogValues(panel) {
  return Object.fromEntries([...panel.querySelectorAll('[data-field]')].map((field) => [field.dataset.field, field.type === 'checkbox' ? field.checked : field.value.trim()]));
}

async function saveCatalog(event, kind, original) {
  event.preventDefault();
  const form = event.currentTarget;
  const value = catalogValues(form);
  let rpc, args;
  if (kind === 'ingredient') {
    rpc = 'operator_save_ingredient';
    args = { p_id: value.id, p_name: value.name, p_category: value.category, p_aliases: splitTags(value.aliases), p_allergens: splitTags(value.allergens), p_reason: null };
  } else if (kind === 'source') {
    rpc = 'operator_link_source_ingredient';
    args = { p_source: value.source, p_name: value.name, p_ingredient_id: value.ingredient_id || null, p_review_status: value.review_status, p_reason: null };
  } else if (kind === 'product') {
    rpc = 'operator_save_product';
    args = { p_barcode: value.barcode, p_name: value.name, p_ingredient_id: value.ingredient_id || null, p_source: value.source, p_reason: null };
  } else {
    rpc = 'operator_save_official_recipe';
    const steps = value.steps_text.split('\n').map((step) => step.trim()).filter(Boolean);
    const ingredients = [...form.querySelectorAll('[data-recipe-row]')].map((row) => ({ ingredient_id: row.querySelector('[data-row-ingredient]').value, quantity: Number(row.querySelector('[data-row-quantity]').value), unit: row.querySelector('[data-row-unit]').value }));
    if (!steps.length || ingredients.some((row) => !row.ingredient_id || row.quantity <= 0)) return status('조리 단계를 입력하고 각 재료의 식재료·양을 지정해 주세요.');
    args = { p_recipe: { id: value.id, title: value.title, description: value.description, minutes: Number(value.minutes), servings: Number(value.servings), steps, allergens: splitTags(value.allergens), source: value.source, published: value.published, image_asset: value.image_asset }, p_ingredient_rows: ingredients, p_reason: null };
  }
  const request = await requestReason('카탈로그 변경 사유', '변경 사유를 입력해야 저장할 수 있습니다.');
  if (!request) return;
  args.p_reason = request.reason;
  status('카탈로그 변경을 저장하는 중이에요…');
  const { data, error } = await db.rpc(rpc, args);
  if (error) return status(`저장하지 못했어요: ${error.message}`);
  if (kind === 'source') byId('catalog-search').value = value.name;
  else if (kind === 'product') byId('catalog-search').value = value.name;
  else byId('catalog-search').value = value.name || value.title || value.id;
  catalogPage = 1;
  await loadCatalog();
  const id = kind === 'source' ? `${value.source}:${value.name}` : kind === 'product' ? value.barcode : value.id;
  const saved = catalogRows.find((row) => row.id === id || row.id === data?.id);
  if (saved && (kind !== 'source' || !original)) await renderCatalogDetail(saved);
  status('카탈로그 변경을 저장했습니다.');
}

async function loadCatalog() {
  if (byId('page-catalog').hidden) return;
  status('카탈로그를 불러오는 중이에요…');
  const kind = byId('catalog-kind').value;
  const pageSize = Number(byId('catalog-page-size').value) || 25;
  const { data, error } = await db.rpc('operator_list_catalog', { p_kind: kind, p_query: byId('catalog-search').value.trim() || null, p_page: catalogPage, p_page_size: pageSize });
  if (error) return status(`카탈로그를 불러오지 못했어요: ${error.message}`);
  catalogRows = data?.items ?? [];
  byId('catalog-total').textContent = `${data?.total ?? 0}개`;
  byId('catalog-list').innerHTML = catalogRows.length ? catalogRows.map(catalogRow).join('') : '<p class="empty-admin">검색 결과가 없습니다.</p>';
  const total = Number(data?.total) || 0;
  const first = total ? (catalogPage - 1) * pageSize + 1 : 0;
  const last = Math.min(catalogPage * pageSize, total);
  byId('catalog-range').textContent = `${first.toLocaleString('ko-KR')}–${last.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')}개 · 전체 검색 결과`;
  byId('catalog-pagination').innerHTML = pageControl('catalog', catalogPage, total, pageSize);
  document.querySelectorAll('[data-catalog-open]').forEach((button) => button.addEventListener('click', () => {
    const item = catalogRows.find((row) => row.id === button.dataset.catalogOpen);
    if (item) renderCatalogDetail(item, kind);
  }));
  document.querySelectorAll('[data-catalog-page]').forEach((button) => button.addEventListener('click', () => { catalogPage = Number(button.dataset.catalogPage); loadCatalog(); }));
  status('카탈로그를 업데이트했습니다.');
}

async function mergeCatalogIngredient(sourceId, targetId) {
  if (!targetId) return status('병합할 식재료를 선택해 주세요.');
  const request = await requestReason('식재료 병합', '참조를 선택한 재료로 이동합니다. 한 레시피에 두 재료가 함께 있으면 서버가 병합을 거부합니다.');
  if (!request) return;
  const { error } = await db.rpc('operator_merge_ingredients', { p_source_id: sourceId, p_target_id: targetId, p_reason: request.reason });
  if (error) return status(`병합하지 못했어요: ${error.message}`);
  byId('catalog-search').value = '';
  byId('catalog-detail').hidden = true;
  await loadCatalog();
  status('식재료 참조를 병합했습니다.');
}

async function removeUnusedIngredient(id) {
  const request = await requestReason('미사용 식재료 삭제', '참조되지 않는 식재료만 영구 삭제됩니다. 삭제 사유를 입력해 주세요.');
  if (!request) return;
  const { error } = await db.rpc('operator_remove_unused_ingredient', { p_ingredient_id: id, p_reason: request.reason });
  if (error) return status(`식재료를 삭제하지 못했어요: ${error.message}`);
  byId('catalog-detail').hidden = true;
  await loadCatalog();
  status('미사용 식재료를 삭제했습니다.');
}

async function removeUnusedProduct(barcode) {
  const request = await requestReason('미사용 상품 삭제', '재고에 연결되지 않은 바코드 상품만 삭제됩니다. 사유를 입력해 주세요.');
  if (!request) return;
  const { error } = await db.rpc('operator_remove_unused_product', { p_barcode: barcode, p_reason: request.reason });
  if (error) return status(`상품을 삭제하지 못했어요: ${error.message}`);
  byId('catalog-detail').hidden = true;
  await loadCatalog();
  status('미사용 상품을 삭제했습니다.');
}

let pushPage = 1;
let pushTemplates = [];
let pushRecipients = [];
let pushRecipientTotal = 0;
let pushRecipientPage = 1;
const selectedPushRecipients = new Map();
const pushCampaignCategories = {
  expiry: { label: '식재료 날짜 알림', destination: '재료 탭', title: '먼저 확인할 재료가 있어요', body: '표시 날짜가 가까운 재료를 재료 보관함에서 확인해보세요.' },
  recipes: { label: '보유 재료 요리 추천', destination: '레시피 탭', title: '오늘 만들 수 있는 요리가 있어요', body: '지금 보관 중인 재료로 만들 수 있는 요리를 확인해보세요.' },
  shopping: { label: '장보기 목록 알림', destination: '장보기 탭', title: '장볼 재료를 확인해볼까요?', body: '남아 있는 장보기 목록을 확인하고 필요한 것부터 챙겨보세요.' },
  kitchen: { label: '오늘의 키친 소식', destination: '마이페이지의 키친', title: '키친에 새 소식이 있어요', body: '함께 쓰는 키친의 변경 내용을 확인해보세요.' },
  operator: { label: '직접 알림', destination: '오늘 탭', title: '새로운 안내가 도착했어요', body: '알뜰한끼에서 확인하고 필요한 내용을 살펴보세요.' },
};
const pushVariableDefinitions = {
  savings: [
    { token: '{savings_won}', label: '지난주 추정 절약액', description: '지난주 월요일부터 일요일까지 키친에서 기록한 추정 절약액이에요.' },
  ],
  digest: [
    { token: '{summary}', label: '전체 요약', description: '임박 재료, 만들 수 있는 요리, 남은 장보기 항목을 한 문장으로 묶어요.' },
    { token: '{expiry_items}', label: '임박 재료', description: '재료명과 남은 날짜를 최대 3개까지 표시해요.' },
    { token: '{recipe_titles}', label: '추천 요리', description: '보유 재료로 만들 수 있는 요리명을 최대 3개까지 표시해요.' },
    { token: '{shopping_items}', label: '장보기 목록', description: '아직 체크하지 않은 장보기 재료를 최대 3개까지 표시해요.' },
  ],
  kitchen: [
    { token: '{event_count}', label: '새 소식 수', description: '키친에 도착한 새 소식 개수예요.' },
  ],
};
const pushVariableExamples = {
  '{savings_won}': '2,400',
  '{summary}': '날짜가 가까운 재료: 계란 (3일 남음) · 만들 수 있는 요리: 감자전, 달걀국 · 장보기: 우유, 양파',
  '{expiry_items}': '계란 (3일 남음), 소고기 (오늘), 후추 (1일 남음)',
  '{recipe_titles}': '감자전, 달걀국, 두부조림',
  '{shopping_items}': '우유, 양파, 당근',
  '{event_count}': '2',
};

function renderPushVariableHelp(category) {
  const variables = pushVariableDefinitions[category] ?? [];
  byId('push-variable-buttons').innerHTML = variables.map(({ token, label }) => `<button class="push-variable-chip" type="button" data-push-variable="${token}" title="${escapeHtml(token)} 삽입">${escapeHtml(label)} <code>${escapeHtml(token)}</code></button>`).join('');
  byId('push-template-guide').textContent = variables.map(({ token, description }) => `${token}: ${description}\n치환 예시: ${token} → ${pushVariableExamples[token]}`).join('\n\n')
    + '\n\n변수는 내용에서만 치환되고, 해당 데이터가 없으면 빈 문자열이 됩니다. 최종 내용은 180자까지만 전송됩니다.';
  document.querySelectorAll('[data-push-variable]').forEach((button) => button.addEventListener('click', () => insertPushVariable(button.dataset.pushVariable)));
}

function insertPushVariable(token) {
  const body = byId('push-template-body');
  const start = body.selectionStart ?? body.value.length;
  const end = body.selectionEnd ?? start;
  const next = `${body.value.slice(0, start)}${token}${body.value.slice(end)}`;
  if (next.length > Number(body.maxLength)) return status('변수를 넣으면 문구 입력 한도 180자를 넘어요.');
  body.value = next;
  body.focus();
  body.setSelectionRange(start + token.length, start + token.length);
  updatePushTemplatePreview();
}

function updatePushTemplatePreview() {
  const category = byId('push-template-category').value;
  const variables = pushVariableDefinitions[category] ?? [];
  const supported = new Set(variables.map(({ token }) => token));
  const body = byId('push-template-body').value;
  const unknown = [...body.matchAll(/\{[^{}]+\}/g)].map(([token]) => token).filter((token) => !supported.has(token));
  const expanded = variables.reduce((text, { token }) => text.replaceAll(token, pushVariableExamples[token]), body).trim();
  const clipped = expanded.slice(0, 180);
  byId('push-template-preview').textContent = clipped || '본문에 문구를 입력하면 치환 예시가 여기에 표시돼요.';
  byId('push-template-count').textContent = `${expanded.length}/180자${expanded.length > 180 ? ' · 실제 발송에서는 180자까지만 전송돼요.' : ''}${unknown.length ? ` · 지원하지 않는 변수 ${unknown.join(', ')}는 치환되지 않습니다.` : ''}`;
}

function renderPushCampaignCategory(category, fillCopy = false) {
  const selectedCategory = pushCampaignCategories[category] ? category : 'operator';
  const preset = pushCampaignCategories[selectedCategory];
  byId('push-campaign-destination').textContent = `알림을 누르면 ${preset.destination}으로 이동해요.`;
  if (fillCopy) {
    byId('push-campaign-title').value = preset.title;
    byId('push-campaign-body').value = preset.body;
  }
}

function renderPushTemplate(category) {
  const template = pushTemplates.find((item) => item.category === category);
  if (!template) return;
  byId('push-template-category').value = category;
  byId('push-template-title').value = template.title;
  byId('push-template-body').value = template.body;
  byId('push-template-enabled').checked = template.enabled;
  renderPushVariableHelp(category);
  updatePushTemplatePreview();
}

async function loadPushOperations() {
  if (byId('page-push').hidden) return;
  status('알림 운영 정보를 불러오는 중이에요…');
  const [templateResult, listResult] = await Promise.all([
    db.rpc('operator_list_push_templates'),
    db.rpc('operator_list_push_operations', { p_query: byId('push-history-search').value.trim() || null, p_page: pushPage, p_page_size: 25 }),
  ]);
  if (templateResult.error || listResult.error) return status(`알림 정보를 불러오지 못했어요: ${(templateResult.error || listResult.error).message}`);
  pushTemplates = templateResult.data ?? [];
  byId('push-templates').innerHTML = pushTemplates.map((item) => `<button class="admin-record-row" type="button" data-push-template="${escapeHtml(item.category)}"><span><strong>${escapeHtml(item.title)}</strong><small>${item.enabled ? '사용 중' : '중지됨'} · ${escapeHtml(item.category === 'savings' ? '주간 알뜰 기록' : item.category === 'digest' ? '오늘의 키친 소식' : '키친 이벤트')}</small></span><span class="record-status">편집</span></button>`).join('') || '<p class="empty-admin">저장된 문구가 없습니다.</p>';
  document.querySelectorAll('[data-push-template]').forEach((button) => button.addEventListener('click', () => renderPushTemplate(button.dataset.pushTemplate)));
  if (!pushTemplates.some((item) => item.category === byId('push-template-category').value)) renderPushTemplate(pushTemplates[0]?.category);
  const data = listResult.data ?? { total: 0, items: [] };
  byId('push-total').textContent = `${data.total ?? 0}건`;
  byId('push-operations').innerHTML = (data.items ?? []).map((item) => `<article class="admin-record-row"><span><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.kind === 'campaign' ? '예약 발송' : '발송 기록')} · ${escapeHtml(item.recipient || '수신자 정보 없음')} · ${escapeHtml(dateText(item.created_at))}${item.kind === 'campaign' ? ` · 대상 ${Number(item.recipient_count ?? 0).toLocaleString('ko-KR')}명` : ''}${item.sent_count ? ` · ${item.sent_count}대 전송` : ''}${item.last_error_code ? ` · ${escapeHtml(item.last_error_code)}` : ''}</small></span><span class="record-status">${escapeHtml(item.status)} ${item.kind === 'campaign' && item.status === 'scheduled' ? `<button class="secondary-button" data-push-cancel="${escapeHtml(item.id)}" type="button">예약 취소</button>` : ''}</span></article>`).join('') || '<p class="empty-admin">예약 또는 발송 기록이 없습니다.</p>';
  byId('push-pagination').innerHTML = pageControl('push', pushPage, Number(data.total) || 0, 25);
  document.querySelectorAll('[data-push-page]').forEach((button) => button.addEventListener('click', () => { pushPage = Number(button.dataset.pushPage); loadPushOperations(); }));
  document.querySelectorAll('[data-push-cancel]').forEach((button) => button.addEventListener('click', () => cancelPushCampaign(button.dataset.pushCancel)));
  status('알림 운영 정보를 업데이트했습니다.');
}

function renderPushRecipients(data) {
  pushRecipients = data?.items ?? [];
  pushRecipientTotal = Number(data?.total ?? pushRecipientTotal);
  byId('push-recipient-results').innerHTML = pushRecipients.map((user) => `<label class="push-recipient"><input type="checkbox" data-push-user="${escapeHtml(user.id)}" ${selectedPushRecipients.has(user.id) ? 'checked' : ''}><span><strong>${escapeHtml(user.display_name || '닉네임 없음')}</strong><small>${escapeHtml(user.email)} · 활성 기기 ${user.device_count}대</small></span></label>`).join('') || '<p class="empty-admin">수신 동의와 활성 기기가 모두 있는 계정을 찾지 못했어요.</p>';
  byId('push-recipient-count').textContent = `${selectedPushRecipients.size}명 선택됨 · 현재 검색 결과 ${pushRecipientTotal.toLocaleString('ko-KR')}명`;
  byId('push-recipient-pagination').innerHTML = pageControl('push-recipient', pushRecipientPage, pushRecipientTotal, 50);
  document.querySelectorAll('[data-push-user]').forEach((input) => input.addEventListener('change', () => {
    const user = pushRecipients.find((row) => row.id === input.dataset.pushUser);
    if (input.checked && user) selectedPushRecipients.set(user.id, user);
    else selectedPushRecipients.delete(input.dataset.pushUser);
    renderPushRecipients(data);
    renderSelectedPushRecipients();
    byId('push-preview-result').textContent = '대상·기기 수 확인을 눌러 발송 가능 대상을 다시 확인해 주세요.';
  }));
  document.querySelectorAll('[data-push-recipient-page]').forEach((button) => button.addEventListener('click', () => {
    pushRecipientPage = Number(button.dataset.pushRecipientPage);
    searchPushRecipients();
  }));
}

function renderSelectedPushRecipients() {
  const all = byId('target-mode-all').checked;
  byId('push-selected-list').hidden = all || selectedPushRecipients.size === 0;
  byId('push-selected-list').innerHTML = all ? '' : [...selectedPushRecipients.values()].map((user) => `<span class="push-selected-chip">${escapeHtml(user.display_name || user.email)} <button type="button" data-push-remove="${escapeHtml(user.id)}" aria-label="${escapeHtml(user.display_name || user.email)} 선택 해제">×</button></span>`).join('');
  document.querySelectorAll('[data-push-remove]').forEach((button) => button.addEventListener('click', () => {
    selectedPushRecipients.delete(button.dataset.pushRemove);
    renderSelectedPushRecipients();
    searchPushRecipients();
  }));
}

function updatePushAudienceControls() {
  const selectSpecific = byId('target-mode-selected').checked;
  byId('push-recipient-picker').hidden = !selectSpecific;
  renderSelectedPushRecipients();
  byId('push-preview-result').textContent = '예약 전에 받는 사람 수와 휴대폰 수를 확인해요.';
}

function setPushScheduleMinutes(minutes) {
  const scheduledAt = new Date(Date.now() + minutes * 60 * 1000);
  scheduledAt.setMinutes(scheduledAt.getMinutes() - scheduledAt.getTimezoneOffset());
  byId('push-scheduled-at').value = scheduledAt.toISOString().slice(0, 16);
}

async function searchPushRecipients() {
  const { data, error } = await db.rpc('operator_list_push_recipients', { p_query: byId('push-recipient-search').value.trim() || null, p_page: pushRecipientPage, p_page_size: 50 });
  if (error) return status(`수신자를 찾지 못했어요: ${error.message}`);
  renderPushRecipients(data);
  renderSelectedPushRecipients();
}

function pushAudience() {
  return { p_target_user_ids: [...selectedPushRecipients.keys()], p_all_enabled: byId('target-mode-all').checked };
}

async function previewPushRecipient() {
  const audience = pushAudience();
  if (!audience.p_all_enabled && !audience.p_target_user_ids.length) return status('1단계에서 알림 받을 사용자를 선택해 주세요.');
  const { data, error } = await db.rpc('operator_preview_push_audience', audience);
  if (error) return status(`수신 조건을 확인하지 못했어요: ${error.message}`);
  byId('push-preview-result').textContent = data.can_send ? `받을 사람 ${Number(data.recipient_count).toLocaleString('ko-KR')}명 · 휴대폰 ${Number(data.device_count).toLocaleString('ko-KR')}대예요.` : '선택한 사용자 중 알림을 받을 수 있는 사람이 없어요. 수신 동의와 활성 기기를 확인해 주세요.';
}

async function savePushTemplate(event) {
  event.preventDefault();
  const request = await requestReason('알림 문구 저장', '다음 발송부터 사용할 문구와 사유를 기록합니다.');
  if (!request) return;
  const { error } = await db.rpc('operator_save_push_template', {
    p_category: byId('push-template-category').value, p_title: byId('push-template-title').value.trim(),
    p_body: byId('push-template-body').value.trim(), p_enabled: byId('push-template-enabled').checked, p_reason: request.reason,
  });
  if (error) return status(`문구를 저장하지 못했어요: ${error.message}`);
  await loadPushOperations();
  status('알림 문구를 저장했습니다.');
}

async function schedulePushCampaign() {
  const audience = pushAudience();
  const category = byId('push-campaign-category').value;
  const purpose = pushCampaignCategories[category];
  const scheduledAt = new Date(byId('push-scheduled-at').value);
  const title = byId('push-campaign-title').value.trim();
  const body = byId('push-campaign-body').value.trim();
  if (!audience.p_all_enabled && !audience.p_target_user_ids.length) return status('1단계에서 알림 받을 사용자를 골라주세요.');
  if (!purpose) return status('알림 종류를 다시 선택해 주세요.');
  if (!title || !body) return status('2단계에서 알림 제목과 내용을 모두 적어주세요.');
  if (!byId('push-scheduled-at').value || Number.isNaN(scheduledAt.getTime())) return status('3단계에서 보낼 날짜와 시간을 정해주세요.');
  if (scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) return status('예약 시간은 지금부터 5분 뒤로 정해주세요.');
  const { data: preview, error: previewError } = await db.rpc('operator_preview_push_audience', audience);
  if (previewError || !preview?.can_send) return status(previewError ? `수신 상태를 확인하지 못했어요: ${previewError.message}` : '수신 동의와 활성 기기가 있는 대상이 없습니다.');
  const audienceName = audience.p_all_enabled ? '모든 알림 동의 사용자' : `선택한 사용자 ${preview.recipient_count}명`;
  const request = await requestReason('푸시 예약 발송', `아래 내용으로 예약할까요?\n\n목적: ${purpose.label}\n알림을 누르면 ${purpose.destination}으로 이동합니다.\n제목: ${title}\n내용: ${body}\n받는 사람: ${audienceName} 중 ${preview.recipient_count}명\n휴대폰: ${preview.device_count}대\n보낼 시각: ${dateText(scheduledAt.toISOString())}\n\n발송 직전에도 알림 수신 설정을 확인합니다.`, null, null, '운영자 수동 알림 예약');
  if (!request) return;
  const { error } = await db.rpc('operator_create_push_campaign', {
    p_title: title, p_body: body, p_category: category,
    ...audience, p_scheduled_at: scheduledAt.toISOString(), p_reason: request.reason,
  });
  if (error) return status(`예약하지 못했어요: ${error.message}`);
  selectedPushRecipients.clear();
  renderSelectedPushRecipients();
  await loadPushOperations();
  status(`${preview.recipient_count}명에게 보낼 알림을 예약했어요.`);
}

async function testPushToSelf() {
  const category = byId('push-campaign-category').value;
  const title = byId('push-campaign-title').value.trim();
  const body = byId('push-campaign-body').value.trim();
  if (!title || !body) return status('테스트할 제목과 내용을 입력해 주세요.');
  const request = await requestReason('내 기기에 테스트 발송', `${pushCampaignCategories[category]?.label ?? '직접 알림'} 종류로 현재 로그인한 운영자 본인의 활성 기기에만 테스트 푸시를 보냅니다.`);
  if (!request) return;
  const { data, error } = await db.functions.invoke('operator-push-admin', { body: { action: 'test', category, title, body } });
  if (error || data?.error) return status(`테스트 발송에 실패했어요: ${data?.error || error.message}`);
  await loadPushOperations();
  status(`내 기기에 테스트를 보냈어요. 성공 ${data.sent}대 · 실패 ${data.failed}대`);
}

async function cancelPushCampaign(id) {
  const request = await requestReason('알림 예약 취소', '아직 전송 대기 중인 예약을 취소합니다.');
  if (!request) return;
  const { error } = await db.rpc('operator_cancel_push_campaign', { p_campaign_id: id, p_reason: request.reason });
  if (error) return status(`예약을 취소하지 못했어요: ${error.message}`);
  await loadPushOperations();
  status('알림 예약을 취소했습니다.');
}

let communityPage = 1;
let communityItems = [];

function setCommunityStatuses(load = true) {
  const kind = byId('community-kind').value;
  byId('community-rating-filter-wrap').hidden = kind !== 'review';
  byId('community-rating-filter').value = '';
  const values = kind === 'recipe'
    ? [['','모든 상태'],['pending','검토 대기'],['published','공개'],['hidden','숨김'],['rejected','반려'],['draft','초안']]
    : kind === 'review' ? [['','모든 상태'],['published','공개'],['hidden','숨김']]
      : [['','모든 상태'],['open','미처리'],['resolved','처리 완료']];
  const select = byId('community-status');
  select.innerHTML = values.map(([value,label]) => `<option value="${value}">${label}</option>`).join('');
  if (kind === 'recipe') select.value = 'pending';
  else select.value = kind === 'report' ? 'open' : 'published';
  communityPage = 1;
  if (load) loadCommunity();
}

function statusBadge(value) {
  const states = {
    pending: ['pending', '◷', '검토 대기'], published: ['published', '✓', '공개'], hidden: ['hidden', '—', '숨김'],
    rejected: ['rejected', '×', '반려'], draft: ['draft', '·', '초안'], open: ['pending', '!', '미처리'],
    resolved: ['resolved', '✓', '처리 완료'],
  };
  const [state, marker, label] = states[value] ?? ['draft', '·', value];
  return `<span class="status-badge status--${state}" aria-label="상태: ${escapeHtml(label)}"><span aria-hidden="true">${marker}</span>${escapeHtml(label)}</span>`;
}

function statusText(value) {
  return ({ draft: '초안', pending: '검토 대기', published: '공개', hidden: '숨김', rejected: '반려', open: '미처리', resolved: '처리 완료' })[value] || value;
}

function providerText(value) {
  const labels = { google: 'Google', kakao: '카카오', email: '일반 이메일' };
  const providers = Array.isArray(value) ? value : value ? [value] : [];
  return providers.map((provider) => labels[provider] || provider).join(' · ') || '로그인 정보 없음';
}

function communityStatusOptions(item) {
  if (item.kind === 'recipe') {
    if (item.status === 'pending') return [['publish', '승인·공개'], ['reject', '반려']];
    if (item.status === 'published') return [['hide', '숨김']];
    if (item.status === 'hidden') return [['restore', '공개 복구']];
    if (item.status === 'rejected') return [['pending', '검토 대기로 이동']];
  }
  if (item.kind === 'review') return item.status === 'published' ? [['hide', '후기 숨김']] : item.status === 'hidden' ? [['restore', '후기 복구']] : [];
  if (item.kind === 'report' && item.status === 'open') return [['content_hidden', '신고 콘텐츠 숨김'], ['dismissed', '신고 기각']];
  return [];
}

function ratingStars(value) {
  const rating = Math.max(0, Math.min(5, Number(value) || 0));
  return `<span class="rating-stars" aria-label="별점 ${rating}점"><span aria-hidden="true">${'★'.repeat(rating)}<span class="rating-stars-empty">${'☆'.repeat(5 - rating)}</span></span><b>${rating}/5</b></span>`;
}

function communityRow(item) {
  const title = item.kind === 'report' ? item.title || item.reason : item.title || item.recipe_title || '제목 없음';
  const author = item.kind === 'report' ? `신고자 ${item.reporter ?? '계정 정보 없음'} · 대상 작성자 ${item.author ?? '계정 정보 없음'}` : item.author ?? '한끼유저';
  const email = item.kind === 'report' ? `${item.reporter_email ?? '이메일 없음'} · 대상 ${item.author_email ?? '이메일 없음'}` : item.author_email ?? '이메일 없음';
  const providers = item.kind === 'report' ? `${providerText(item.reporter_providers)} · 대상 ${providerText(item.author_providers)}` : providerText(item.author_providers);
  const detail = item.kind === 'recipe' ? `${item.minutes}분 · ${item.servings}인분 · 좋아요 ${item.like_count ?? 0} · 후기 ${item.review_count ?? 0} · ${item.average_rating == null ? '별점 없음' : `평균 ★${Number(item.average_rating).toFixed(1)}`} · ${dateText(item.submitted_at || item.created_at)}`
    : item.kind === 'review' ? `${dateText(item.created_at)} · ${ratingStars(item.rating)}` : `${item.recipe_id ? '레시피 신고' : '후기 신고'} · ${dateText(item.created_at)}`;
  const excerpt = item.kind === 'recipe' ? item.summary : item.kind === 'review' ? item.body_preview : item.reason;
  const actions = communityStatusOptions(item);
  const menu = actions.length ? `<div class="community-status-menu" data-community-status-menu="${escapeHtml(item.id)}" hidden>${actions.map(([action, label]) => `<button type="button" data-community-status-action="${escapeHtml(action)}" data-community-id="${escapeHtml(item.id)}">${escapeHtml(label)}</button>`).join('')}</div>` : '';
  return `<article class="admin-record-row community-row"><button class="community-row-main" type="button" data-community-open="${escapeHtml(item.id)}"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(author)} · ${escapeHtml(email)} · ${escapeHtml(providers)} · ${escapeHtml(detail)}</small>${excerpt ? `<span class="community-excerpt">${escapeHtml(excerpt)}</span>` : ''}</button><div class="community-row-actions"><button class="community-status-control" type="button" data-community-status="${escapeHtml(item.id)}" aria-expanded="false" ${actions.length ? '' : 'disabled'}>${statusBadge(item.status)}<span class="sr-only">상태 관리</span></button>${menu}</div></article>`;
}

function renderCommunityPage(data) {
  communityItems = data.items ?? [];
  byId('community-total').textContent = `${data.total ?? 0}건`;
  byId('community-list').innerHTML = communityItems.length ? communityItems.map(communityRow).join('') : '<p class="empty-admin">조건에 맞는 항목이 없습니다.</p>';
  const lastPage = Math.max(1, Math.ceil((data.total ?? 0) / (data.page_size || 25)));
  byId('community-pagination').innerHTML = `<button class="secondary-button" type="button" data-community-page="${Math.max(1, communityPage - 1)}" ${communityPage <= 1 ? 'disabled' : ''}>이전</button><span>${communityPage} / ${lastPage}</span><button class="secondary-button" type="button" data-community-page="${Math.min(lastPage, communityPage + 1)}" ${communityPage >= lastPage ? 'disabled' : ''}>다음</button>`;
  document.querySelectorAll('[data-community-open]').forEach((button) => button.addEventListener('click', () => {
    const selected = communityItems.find((item) => item.id === button.dataset.communityOpen);
    if (selected) openCommunityDetail(selected);
  }));
  document.querySelectorAll('[data-community-page]').forEach((button) => button.addEventListener('click', () => {
    communityPage = Number(button.dataset.communityPage);
    loadCommunity();
  }));
  document.querySelectorAll('[data-community-status]').forEach((button) => button.addEventListener('click', () => {
    const menu = document.querySelector(`[data-community-status-menu="${button.dataset.communityStatus}"]`);
    const opening = menu?.hidden;
    document.querySelectorAll('[data-community-status-menu]').forEach((item) => { item.hidden = true; });
    document.querySelectorAll('[data-community-status]').forEach((item) => item.setAttribute('aria-expanded', 'false'));
    if (menu && opening) {
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    }
  }));
  document.querySelectorAll('[data-community-status-action]').forEach((button) => button.addEventListener('click', () => {
    const item = communityItems.find((row) => row.id === button.dataset.communityId);
    if (item) moderateCommunityStatus(item, button.dataset.communityStatusAction);
  }));
}

async function loadCommunity() {
  if (byId('page-community').hidden) return;
  status('커뮤니티 항목을 불러오는 중이에요…');
  const { data, error } = await db.rpc('operator_list_community_items', {
    p_kind: byId('community-kind').value,
    p_status: byId('community-status').value || null,
    p_query: byId('community-search').value.trim() || null,
    p_page: communityPage,
    p_page_size: 25,
    p_rating: byId('community-kind').value === 'review' && byId('community-rating-filter').value ? Number(byId('community-rating-filter').value) : null,
  });
  if (error) return status(`커뮤니티 목록을 불러오지 못했어요: ${error.message}`);
  renderCommunityPage(data ?? { total: 0, items: [] });
  status('커뮤니티 목록을 업데이트했습니다.');
}

function actionButtons(item) {
  if (item.kind === 'recipe') {
    if (item.status === 'pending') return '<button class="button" data-community-action="publish">승인</button><button class="danger-button" data-community-action="reject">반려</button>';
    if (item.status === 'published') return '<button class="danger-button" data-community-action="hide">숨김</button>';
    if (item.status === 'hidden') return '<button class="button" data-community-action="restore">복구</button>';
    if (item.status === 'rejected') return '<button class="button" data-community-action="pending">검토 대기로 이동</button>';
  }
  if (item.kind === 'review' && item.status === 'published') return '<button class="danger-button" data-community-action="hide">후기 숨김</button>';
  if (item.kind === 'review' && item.status === 'hidden') return '<button class="button" data-community-action="restore">후기 복구</button>';
  if (item.kind === 'report' && item.status === 'open') return '<button class="danger-button" data-community-action="content_hidden">콘텐츠 숨김 처리</button><button class="secondary-button" data-community-action="dismissed">신고 기각</button>';
  return '';
}

function communityDetailMarkup(item) {
  const title = item.kind === 'report' ? '신고 상세' : item.kind === 'review' ? '후기 상세' : '레시피 상세';
  const userLink = (id, text) => id ? `<button class="community-user-link" data-community-user="${escapeHtml(id)}" type="button">${escapeHtml(text)}</button>` : escapeHtml(text);
  const identity = item.kind === 'report'
    ? `<p class="community-author-detail">신고자 ${userLink(item.reporter_user_id, item.reporter || '계정 정보 없음')} · ${escapeHtml(item.reporter_email || '이메일 없음')} · ${escapeHtml(providerText(item.reporter_providers))}</p><p class="community-author-detail">대상 작성자 ${userLink(item.author_user_id, item.author || '계정 정보 없음')} · ${escapeHtml(item.author_email || '이메일 없음')} · ${escapeHtml(providerText(item.author_providers))}</p>`
    : `<p class="community-author-detail">작성자 ${userLink(item.author_user_id, item.author || '한끼유저')} · ${escapeHtml(item.author_email || '이메일 없음')} · ${escapeHtml(providerText(item.author_providers))}</p>`;
  let content = '';
  if (item.kind === 'recipe') {
    const ingredients = (item.ingredients ?? []).map((row) => `<li>${escapeHtml(row.name)} <span>${escapeHtml(row.amount)}</span></li>`).join('');
    const steps = (item.steps ?? []).map((step, index) => `<li>${escapeHtml(step.text)}${step.photo_path ? `<img class="admin-recipe-photo" data-storage-path="${escapeHtml(step.photo_path)}" alt="${index + 1}단계 사진">` : ''}</li>`).join('');
    content = `<p>${escapeHtml(item.summary)}</p><p class="community-engagement">좋아요 ${escapeHtml(item.like_count ?? 0)} · 후기 ${escapeHtml(item.review_count ?? 0)} · ${item.average_rating == null ? '평가 없음' : `평균 별점 ${escapeHtml(Number(item.average_rating).toFixed(1))}/5`}</p>${item.cover_path ? `<img class="admin-recipe-photo" data-storage-path="${escapeHtml(item.cover_path)}" alt="레시피 대표 사진">` : '<p class="empty-admin">사진 없이 등록된 레시피입니다.</p>'}<h3>재료</h3><ul>${ingredients}</ul><h3>조리 단계</h3><ol>${steps}</ol>`;
  } else if (item.kind === 'review') {
    content = `<p>레시피: ${escapeHtml(item.recipe_title)}</p><p>${ratingStars(item.rating)}</p><blockquote>${escapeHtml(item.body)}</blockquote>`;
  } else {
    content = `<p>신고 사유</p><blockquote>${escapeHtml(item.reason)}</blockquote><p>대상: ${escapeHtml(item.recipe_title || '후기')}</p>${item.review_body ? `<blockquote>${escapeHtml(item.review_body)}</blockquote>` : ''}${item.cover_path ? `<img class="admin-recipe-photo" data-storage-path="${escapeHtml(item.cover_path)}" alt="신고된 레시피 사진">` : ''}${item.steps?.length ? `<ol>${item.steps.map((step,index) => `<li>${escapeHtml(step.text)}${step.photo_path ? `<img class="admin-recipe-photo" data-storage-path="${escapeHtml(step.photo_path)}" alt="${index + 1}단계 사진">` : ''}</li>`).join('')}</ol>` : ''}<p>등록 ${escapeHtml(dateText(item.created_at))}</p>${item.resolution ? `<p>처리: ${escapeHtml(item.resolution)} · ${escapeHtml(item.resolution_note)}</p>` : ''}`;
  }
  return `<button class="detail-close secondary-button" type="button" data-community-close>닫기</button><p class="eyebrow">${escapeHtml(statusText(item.status))}</p><h2>${escapeHtml(item.title || item.reason || item.recipe_title || title)}</h2><p class="detail-kind">${title}</p>${identity}<p class="detail-kind">등록 ${escapeHtml(dateText(item.created_at || item.submitted_at))}</p>${content}<div class="review-actions detail-actions">${actionButtons(item)}</div>`;
}

async function openCommunityDetail(summary) {
  const detail = byId('community-detail');
  detail.innerHTML = '<p class="empty-admin">상세 내용을 불러오는 중이에요…</p>';
  detail.hidden = false;
  const { data, error } = await db.rpc('operator_get_community_item', { p_kind: summary.kind, p_item_id: summary.id });
  if (error) {
    detail.innerHTML = `<p class="empty-admin">상세 내용을 불러오지 못했어요: ${escapeHtml(error.message)}</p><button class="secondary-button" data-community-close type="button">닫기</button>`;
    detail.querySelector('[data-community-close]').addEventListener('click', () => { detail.hidden = true; });
    return;
  }
  const item = data;
  detail.innerHTML = communityDetailMarkup(item);
  detail.querySelector('[data-community-close]').addEventListener('click', () => { detail.hidden = true; });
  detail.querySelectorAll('[data-community-user]').forEach((button) => button.addEventListener('click', () => {
    detail.hidden = true;
    navigateAdminPage('users');
    openUserDetail(button.dataset.communityUser);
  }));
  detail.querySelectorAll('[data-storage-path]').forEach(async (image) => {
    const { data, error } = await db.storage.from('community-recipe-photos').createSignedUrl(image.dataset.storagePath, 900);
    if (error) image.replaceWith(document.createTextNode('사진을 불러오지 못했어요.'));
    else image.src = data.signedUrl;
  });
  detail.querySelectorAll('[data-community-action]').forEach((button) => button.addEventListener('click', () => moderateCommunityStatus(item, button.dataset.communityAction)));
}

async function moderateCommunityStatus(item, action) {
  const label = { publish: '레시피 승인', reject: '레시피 반려', pending: '검토 대기로 이동', hide: '콘텐츠 숨김', restore: '콘텐츠 복구', content_hidden: '신고 콘텐츠 숨김', dismissed: '신고 기각' }[action];
  const nextStatus = { publish: '공개', reject: '반려', pending: '검토 대기', hide: '숨김', restore: '공개', content_hidden: '신고 콘텐츠 숨김', dismissed: '신고 기각' }[action];
  const subject = item.title || item.recipe_title || item.reason || (item.kind === 'review' ? '후기' : '콘텐츠');
  const author = item.author ? `${item.author}${item.author_email ? ` · ${item.author_email}` : ''} · ${providerText(item.author_providers)}` : '계정 정보 없음';
  const reporter = item.reporter ? `${item.reporter}${item.reporter_email ? ` · ${item.reporter_email}` : ''} · ${providerText(item.reporter_providers)}` : '';
  const confirmation = item.kind === 'report' ? `신고자: ${reporter || '계정 정보 없음'}\n대상 작성자: ${author}` : `작성자: ${author}`;
  const request = await requestReason(label, `${subject}\n${confirmation}\n현재 상태: ${statusText(item.status)} → 변경 상태: ${nextStatus}\n정말 변경할까요? 운영 기록에 남길 사유를 입력해 주세요.`);
  if (!request) return;
  const { reason } = request;
  status('변경을 저장하는 중이에요…');
  let result;
  if (item.kind === 'recipe') {
    const decision = action === 'publish' || action === 'restore' ? 'published' : action === 'reject' ? 'rejected' : action === 'pending' ? 'pending' : 'hidden';
    result = await db.rpc('operator_moderate_community_recipe', { p_recipe_id: item.id, p_decision: decision, p_reason: reason });
  } else if (item.kind === 'review') {
    result = await db.rpc('operator_moderate_community_review', { p_review_id: item.id, p_action: action, p_reason: reason });
  } else {
    result = await db.rpc('operator_resolve_community_report', { p_report_id: item.id, p_outcome: action, p_reason: reason });
  }
  if (result.error) return status(`저장하지 못했어요: ${result.error.message}`);
  byId('community-detail').hidden = true;
  await Promise.all([loadCommunity(), loadDashboard()]);
  status(`${label} 처리를 완료했습니다.`);
}

async function loadDashboard() {
  const refresh = byId('ops-refresh-state');
  refresh.textContent = '집계를 불러오는 중입니다.';
  status('운영 데이터를 불러오는 중이에요…');
  const [recipesResult, reportsResult, snapshotResult] = await Promise.all([
    db.rpc('operator_list_community_items', { p_kind: 'recipe', p_status: 'pending', p_page: 1, p_page_size: 5 }),
    db.rpc('operator_list_community_items', { p_kind: 'report', p_status: 'open', p_page: 1, p_page_size: 5 }),
    db.rpc('operator_dashboard_snapshot'),
  ]);
  const error = recipesResult.error || reportsResult.error || snapshotResult.error;
  if (error) {
    refresh.textContent = refresh.dataset.loadedAt
      ? `갱신 실패 · 마지막 확인 ${refresh.dataset.loadedAt} (한국 시간)`
      : '집계를 불러오지 못했습니다.';
    return status(`데이터를 불러오지 못했어요: ${error.message}`);
  }
  const pendingPage = recipesResult.data ?? { total: 0, items: [] };
  const reportPage = reportsResult.data ?? { total: 0, items: [] };
  const pending = pendingPage.items ?? [];
  const reports = reportPage.items ?? [];
  const snapshot = snapshotResult.data ?? {};
  renderSnapshot(snapshot);
  byId('pending-count').textContent = pendingPage.total;
  byId('report-count').textContent = reportPage.total;
  byId('published-count').textContent = snapshot.community?.published ?? '–';
  byId('pending-label').textContent = `${pending.length} / 전체 ${pendingPage.total}건`;
  byId('report-label').textContent = `${reports.length} / 전체 ${reportPage.total}건`;
  byId('pending-list').innerHTML = pending.length ? pending.map(recipeCard).join('') : '<p class="empty-admin">검토할 레시피가 없습니다.</p>';
  byId('report-list').innerHTML = reports.length ? reports.map(reportCard).join('') : '<p class="empty-admin">처리할 신고가 없습니다.</p>';
  document.querySelectorAll('[data-recipe]').forEach((button) => button.addEventListener('click', () => moderate(button.dataset.recipe, button.dataset.decision)));
  document.querySelectorAll('[data-report]').forEach((button) => button.addEventListener('click', () => resolveReport(button.dataset.report, button.dataset.hide === 'true')));
  refresh.dataset.loadedAt = opsTime.format(new Date());
  refresh.textContent = `마지막 확인 ${refresh.dataset.loadedAt} (한국 시간)`;
  status('운영 요약을 업데이트했습니다.');
  await loadTrend();
}

function renderAffiliateTable(target, rows, columns, empty, error, onCellDetail = null) {
  target.onclick = null;
  if (error) {
    target.innerHTML = `<p class="empty-admin">집계를 불러오지 못했어요: ${escapeHtml(error.message)}</p>`;
    return;
  }
  if (!rows.length) {
    target.innerHTML = `<p class="empty-admin">${empty}</p>`;
    return;
  }
  target.innerHTML = `<table><thead><tr>${columns.map(([label]) => `<th scope="col">${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${rows.map((row, rowIndex) => `<tr>${columns.map(([, value, detailKind], columnIndex) => `<td>${detailKind && onCellDetail ? `<button type="button" class="affiliate-detail-button" data-affiliate-row-index="${rowIndex}" data-affiliate-detail-column="${columnIndex}" aria-label="${escapeHtml(value(row))} ${escapeHtml(typeof detailKind === 'function' ? detailKind(row) : '상세')} 보기">${escapeHtml(value(row))}</button>` : escapeHtml(value(row))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  if (onCellDetail) target.onclick = (event) => {
    const button = event.target.closest('[data-affiliate-row-index]');
    if (!button) return;
    const row = rows[Number(button.dataset.affiliateRowIndex)];
    const column = columns[Number(button.dataset.affiliateDetailColumn)];
    if (row && column?.[2]) onCellDetail(row, typeof column[2] === 'function' ? column[2](row) : column[2]);
  };
}

let affiliateDailyRows = [];
let affiliateDateRange = { from: '', to: '' };
let affiliateTermPage = 1;
const affiliateTermPageSize = 50;

function renderAffiliateMetricDetails(title, rows, valueLabel = '외부 열기') {
  const dialog = byId('metric-dialog');
  byId('metric-title').textContent = title;
  if (rows.length === 1 && rows[0].error) {
    byId('metric-total').textContent = '상세 내역을 불러오지 못했어요.';
    byId('metric-items').innerHTML = `<p class="empty-admin">${escapeHtml(rows[0].error)}</p>`;
    byId('metric-pagination').innerHTML = '';
    if (!dialog.open) dialog.showModal();
    return;
  }
  byId('metric-total').textContent = `${rows.reduce((sum, row) => sum + Number(row.count || 0), 0).toLocaleString('ko-KR')}건 · 날짜·화면별 익명 합계 (개별 이용자 내역 없음)`;
  byId('metric-items').innerHTML = rows.map((row) => `<article><strong>${escapeHtml(row.label)}</strong><span>${escapeHtml(valueLabel)} ${Number(row.count || 0).toLocaleString('ko-KR')}건${row.detail ? ` · ${escapeHtml(row.detail)}` : ''}</span>${row.entryDate ? `<button type="button" class="secondary-button" data-affiliate-entry-date="${escapeHtml(row.entryDate)}" data-affiliate-entry-source="${escapeHtml(row.entrySource || '')}">계정별 기록 보기</button>` : ''}</article>`).join('') || '<p class="empty-admin">표시할 상세 집계가 없습니다.</p>';
  byId('metric-pagination').innerHTML = '';
  if (!dialog.open) dialog.showModal();
}

const affiliateEntrySourceLabels = {
  home_shopping: '홈 장보기', shopping_list: '재료 장보기',
  recipe_detail: '레시피 상세', coupang_fresh: '쿠팡프레시 배너',
};

async function openAffiliateEntryDetail(eventDate, source = null, page = 1) {
  const sourceText = source ? affiliateEntrySourceLabels[source] || source : '전체 화면';
  const title = `${eventDate} · ${sourceText} 계정별 외부 열기`;
  const dialog = byId('metric-dialog');
  byId('metric-title').textContent = title;
  byId('metric-total').textContent = '동의한 계정별 기록을 불러오는 중이에요…';
  byId('metric-items').innerHTML = '';
  byId('metric-pagination').innerHTML = '';
  if (!dialog.open) dialog.showModal();
  const { data, error } = await db.rpc('operator_affiliate_entry_detail', {
    p_event_date: eventDate, p_source: source || null, p_page: page,
  });
  if (error) {
    byId('metric-total').textContent = '상세 내역을 불러오지 못했어요.';
    byId('metric-items').innerHTML = `<p class="empty-admin">${escapeHtml(error.message)}</p>`;
    return;
  }
  const payload = data || {};
  const total = Number(payload.total_clicks || 0);
  const identified = Number(payload.identified_count || 0);
  const anonymous = Number(payload.anonymous_count || 0);
  byId('metric-total').textContent = `외부 열기 ${total.toLocaleString('ko-KR')}건 · 동의 계정 ${identified.toLocaleString('ko-KR')}건 · 익명/미연결 ${anonymous.toLocaleString('ko-KR')}건`;
  const items = payload.items || [];
  byId('metric-items').innerHTML = items.map((item) => {
    const time = item.opened_at ? new Intl.DateTimeFormat('ko-KR', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul',
    }).format(new Date(item.opened_at)) : '시간 미상';
    const who = item.display_name || item.email || '이름 미설정';
    const ingredient = item.ingredient_name || '표준 재료 미연결';
    const sourceLabel = affiliateEntrySourceLabels[item.source] || item.source || '화면 미상';
    return `<article><strong>${escapeHtml(who)}</strong><span>${escapeHtml(ingredient)} · ${escapeHtml(sourceLabel)} · ${escapeHtml(time)}</span><small>${escapeHtml(item.email || '')}</small></article>`;
  }).join('') || '<p class="empty-admin">동의한 계정별 기록이 없습니다. 계정별 화면·재료 기록은 새 앱 업데이트 후 설정 동의를 켠 이동부터 수집합니다. 이전 날짜는 익명 집계만 있으며 소급 생성되지 않습니다. 쿠팡 화면에서 직접 입력한 검색어는 앱이 읽지 않습니다.</p>';
  const pageSize = Number(payload.page_size || 25);
  byId('metric-pagination').innerHTML = identified > pageSize
    ? pageControl('affiliate-entry', page, identified, pageSize)
    : '';
  document.querySelectorAll('[data-affiliate-entry-page]').forEach((button) => button.addEventListener('click', () => {
    openAffiliateEntryDetail(eventDate, source, Number(button.dataset.affiliateEntryPage));
  }));
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-affiliate-entry-date]');
  if (button) openAffiliateEntryDetail(button.dataset.affiliateEntryDate, button.dataset.affiliateEntrySource || null);
});

async function openAffiliateMetricDetail(kind, row = null) {
  const sourceLabels = affiliateEntrySourceLabels;
  const sourceText = (source) => sourceLabels[source] || source;
  const filtered = kind.startsWith('source_')
    ? affiliateDailyRows.filter((item) => item.source === row.sourceKey)
    : kind.startsWith('date_')
      ? affiliateDailyRows.filter((item) => item.event_date === row.date)
      : affiliateDailyRows;
  const metric = kind.endsWith('_known') || kind === 'summary_known' ? 'known'
    : kind.endsWith('_unmapped') || kind === 'summary_unmapped' ? 'unmapped' : 'total';
  if (kind === 'date_total') return openAffiliateEntryDetail(row.date);
  if (kind === 'ingredient') {
    const title = `${row.ingredient_name} · 날짜별 외부 열기`;
    byId('metric-title').textContent = title;
    byId('metric-total').textContent = '상세 집계를 불러오는 중이에요…';
    byId('metric-items').innerHTML = '';
    byId('metric-pagination').innerHTML = '';
    const dialog = byId('metric-dialog');
    if (!dialog.open) dialog.showModal();
    const { data, error } = await db.rpc('operator_affiliate_ingredient_daily', {
      p_from: affiliateDateRange.from, p_to: affiliateDateRange.to, p_ingredient_id: row.ingredient_id,
    });
    if (error) return renderAffiliateMetricDetails(title, [{ error: error.message }]);
    return renderAffiliateMetricDetails(title, (data ?? []).map((item) => ({
      label: `${item.event_date} · ${sourceText(item.source)}`, count: item.click_count,
    })));
  }
  if (kind === 'term') {
    const title = `“${row.search_term}” · 날짜별 외부 열기`;
    byId('metric-title').textContent = title;
    byId('metric-total').textContent = '상세 집계를 불러오는 중이에요…';
    byId('metric-items').innerHTML = '';
    byId('metric-pagination').innerHTML = '';
    const dialog = byId('metric-dialog');
    if (!dialog.open) dialog.showModal();
    const { data, error } = await db.rpc('operator_affiliate_search_term_daily', {
      p_from: affiliateDateRange.from, p_to: affiliateDateRange.to,
      p_search_term: row.search_term, p_source: row.source,
    });
    if (error) return renderAffiliateMetricDetails(title, [{ error: error.message }]);
    return renderAffiliateMetricDetails(title, (data ?? []).map((item) => ({
      label: `${item.event_date} · ${sourceText(item.source)}`, count: item.click_count,
    })));
  }
  const labels = { total: '외부 열기', known: '재료 코드 확인', unmapped: '재료 코드 미확인' };
  const items = filtered.map((item) => ({
    label: `${item.event_date} · ${sourceText(item.source)}`,
    count: metric === 'known' ? item.ingredient_click_count : metric === 'unmapped' ? item.unmapped_click_count : item.click_count,
    detail: `외부 열기 ${Number(item.click_count).toLocaleString('ko-KR')}건 · 확인 ${Number(item.ingredient_click_count).toLocaleString('ko-KR')}건 · 미확인 ${Number(item.unmapped_click_count).toLocaleString('ko-KR')}건`,
    entryDate: metric === 'total' ? item.event_date : null,
    entrySource: metric === 'total' ? item.source : null,
  })).filter((item) => metric === 'total' || item.count > 0);
  const title = kind.startsWith('source_') ? `${row.source} · ${labels[metric]} 날짜별 내역`
    : kind.startsWith('date_') ? `${row.date} · 진입 화면별 내역`
      : `${labels[metric]} · 날짜별 내역`;
  renderAffiliateMetricDetails(title, items, labels[metric]);
}

function setAffiliateRefreshState(state, message) {
  const target = byId('affiliate-last-refresh');
  target.dataset.state = state;
  target.textContent = message;
}

function renderAffiliateSearchTerms(data, error) {
  const rows = data?.items ?? [];
  const total = Number(data?.total) || 0;
  const page = Number(data?.page) || affiliateTermPage;
  const target = byId('affiliate-terms');
  renderAffiliateTable(
    target,
    rows,
    [
      ['검색어', (row) => row.search_term, 'term'],
      ['표준 재료 연결', (row) => row.match_status === 'matched' ? `연결 · ${row.ingredient_name}` : row.match_status === 'ambiguous' ? '확인 필요 · 이름 중복' : '미연결'],
      ['진입 화면', (row) => (affiliateEntrySourceLabels[row.source] || row.source)],
      ['외부 열기', (row) => Number(row.click_count || 0).toLocaleString('ko-KR'), 'term'],
    ],
    '최근 30일 앱에서 쿠팡으로 전달한 검색어가 없습니다.',
    error,
    (row, kind) => openAffiliateMetricDetail(kind, row),
  );
  const pageCount = Math.max(1, Math.ceil(total / affiliateTermPageSize));
  byId('affiliate-terms-total').textContent = error
    ? '검색어 집계를 불러오지 못했습니다.'
    : `${total.toLocaleString('ko-KR')}개 검색어·화면 조합 · ${page}/${pageCount} 페이지`;
  byId('affiliate-terms-pagination').innerHTML = error
    ? ''
    : pageControl('affiliate-term', page, total, affiliateTermPageSize);
  document.querySelectorAll('[data-affiliate-term-page]').forEach((button) => button.addEventListener('click', () => {
    affiliateTermPage = Number(button.dataset.affiliateTermPage);
    loadAffiliateSearchTerms();
  }));
}

async function loadAffiliateSearchTerms() {
  const { data, error } = await db.rpc('operator_list_affiliate_search_terms', {
    p_from: affiliateDateRange.from,
    p_to: affiliateDateRange.to,
    p_page: affiliateTermPage,
    p_page_size: affiliateTermPageSize,
  });
  renderAffiliateSearchTerms(data, error);
  if (error) status(`쿠팡 검색어를 불러오지 못했어요: ${error.message}`);
}

function renderAffiliateManagement(dailyRows, ingredientRows, termRows, dailyError, ingredientError, termError) {
  affiliateDailyRows = dailyRows;
  const total = dailyRows.reduce((sum, row) => sum + Number(row.click_count || 0), 0);
  const known = dailyRows.reduce((sum, row) => sum + Number(row.ingredient_click_count || 0), 0);
  const unmapped = dailyRows.reduce((sum, row) => sum + Number(row.unmapped_click_count || 0), 0);
  byId('affiliate-total').textContent = dailyError ? '–' : total.toLocaleString('ko-KR');
  byId('affiliate-known').textContent = dailyError ? '–' : known.toLocaleString('ko-KR');
  byId('affiliate-unmapped').textContent = dailyError ? '–' : unmapped.toLocaleString('ko-KR');

  const sourceLabels = affiliateEntrySourceLabels;
  const sources = new Map();
  const dates = new Map();
  for (const row of dailyRows) {
    const source = sources.get(row.source) || { total: 0, known: 0, unmapped: 0 };
    source.total += Number(row.click_count || 0);
    source.known += Number(row.ingredient_click_count || 0);
    source.unmapped += Number(row.unmapped_click_count || 0);
    sources.set(row.source, source);
    const date = dates.get(row.event_date) || { total: 0, known: 0, unmapped: 0 };
    date.total += Number(row.click_count || 0);
    date.known += Number(row.ingredient_click_count || 0);
    date.unmapped += Number(row.unmapped_click_count || 0);
    dates.set(row.event_date, date);
  }
  const format = (value) => Number(value).toLocaleString('ko-KR');
  renderAffiliateTable(
    byId('affiliate-sources'),
    [...sources].map(([source, count]) => ({ source: sourceLabels[source] || source, sourceKey: source, ...count })),
    [['진입 화면', (row) => row.source], ['외부 열기', (row) => format(row.total), 'source_total'], ['재료 확인', (row) => format(row.known), 'source_known'], ['미확인', (row) => format(row.unmapped), 'source_unmapped']],
    '최근 30일 외부 브라우저 열기 기록이 없습니다.',
    dailyError,
    (row, kind) => openAffiliateMetricDetail(kind, row),
  );
  renderAffiliateTable(
    byId('affiliate-daily'),
    [...dates].sort(([a], [b]) => b.localeCompare(a)).map(([date, count]) => ({ date, ...count })),
    [['날짜', (row) => row.date], ['외부 열기', (row) => format(row.total), 'date_total'], ['재료 확인', (row) => format(row.known), 'date_known'], ['미확인', (row) => format(row.unmapped), 'date_unmapped']],
    '최근 30일 외부 브라우저 열기 기록이 없습니다.',
    dailyError,
    (row, kind) => openAffiliateMetricDetail(kind, row),
  );
  renderAffiliateTable(
    byId('affiliate-top'),
    ingredientRows,
    [['표준 재료', (row) => row.ingredient_name], ['외부 열기', (row) => format(row.click_count), 'ingredient']],
    '재료 코드가 확인된 기록이 아직 없습니다.',
    ingredientError,
    (row, kind) => openAffiliateMetricDetail(kind, row),
  );
  renderAffiliateSearchTerms(termRows, termError);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-affiliate-summary]');
  if (button) openAffiliateMetricDetail(`summary_${button.dataset.affiliateSummary}`);
});

async function loadAffiliateManagement() {
  status('쿠팡 제휴 집계를 불러오는 중이에요…');
  const refresh = byId('affiliate-last-refresh');
  const previousSuccess = refresh.dataset.lastSuccess || '';
  setAffiliateRefreshState(
    'loading',
    previousSuccess ? `조회 중 · 마지막 성공 조회: ${previousSuccess}` : '조회 중 · 성공 조회 기록 없음',
  );
  const today = new Date();
  const from = new Date(today);
  from.setDate(from.getDate() - 29);
  const isoDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  affiliateDateRange = { from: isoDate(from), to: isoDate(today) };
  affiliateTermPage = 1;
  try {
    const [dailyResult, ingredientResult, termResult] = await Promise.all([
      db.rpc('operator_affiliate_search_daily', { p_from: affiliateDateRange.from, p_to: affiliateDateRange.to }),
      db.rpc('operator_top_affiliate_ingredients', { p_from: affiliateDateRange.from, p_to: affiliateDateRange.to, p_limit: 20 }),
      db.rpc('operator_list_affiliate_search_terms', {
        p_from: affiliateDateRange.from, p_to: affiliateDateRange.to,
        p_page: affiliateTermPage, p_page_size: affiliateTermPageSize,
      }),
    ]);
    renderAffiliateManagement(
      dailyResult.data ?? [],
      ingredientResult.data ?? [],
      termResult.data ?? [],
      dailyResult.error,
      ingredientResult.error,
      termResult.error,
    );
    const errors = [dailyResult.error, ingredientResult.error, termResult.error].filter(Boolean);
    if (errors.length) {
      const failure = errors.length === 3 ? '조회 실패' : '일부 조회 실패';
      const lastSuccess = previousSuccess ? `마지막 성공 조회: ${previousSuccess}` : '성공 조회 기록 없음';
      setAffiliateRefreshState('error', `${failure} · ${lastSuccess}`);
      status(`쿠팡 제휴 집계를 일부 불러오지 못했어요: ${errors.map((error) => error.message).join(' · ')}`);
      return;
    }
    const timestamp = new Intl.DateTimeFormat('ko-KR', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
    }).format(new Date());
    refresh.dataset.lastSuccess = timestamp;
    setAffiliateRefreshState('success', `마지막 조회: ${timestamp}`);
    status('최근 30일 쿠팡 제휴 집계를 업데이트했습니다.');
  } catch (error) {
    const message = error?.message || String(error);
    const lastSuccess = previousSuccess ? `마지막 성공 조회: ${previousSuccess}` : '성공 조회 기록 없음';
    setAffiliateRefreshState('error', `조회 실패 · ${lastSuccess}`);
    renderAffiliateManagement([], [], { items: [], total: 0 }, { message }, { message }, { message });
    status(`쿠팡 제휴 집계를 불러오지 못했어요: ${message}`);
  }
}

byId('affiliate-refresh').addEventListener('click', loadAffiliateManagement);

function renderLifecycleManagement(rows, error) {
  const target = byId('lifecycle-daily');
  if (error) {
    byId('lifecycle-withdrawals').textContent = '–';
    byId('lifecycle-invalid-tokens').textContent = '–';
    target.innerHTML = `<p class="empty-admin">집계를 불러오지 못했어요: ${escapeHtml(error.message)}</p>`;
    return;
  }
  const totals = rows.reduce((result, row) => {
    result[row.event_type] = (result[row.event_type] || 0) + Number(row.event_count || 0);
    return result;
  }, {});
  const format = (value) => Number(value || 0).toLocaleString('ko-KR');
  byId('lifecycle-withdrawals').textContent = format(totals.account_withdrawal);
  byId('lifecycle-invalid-tokens').textContent = format(totals.invalid_fcm_token);
  renderAffiliateTable(
    target,
    rows,
    [
      ['날짜', (row) => row.event_date],
      ['구분', (row) => row.event_type === 'account_withdrawal' ? '확정 탈퇴' : '무효 FCM 토큰 · 삭제 추정'],
      ['플랫폼', (row) => ({ android: 'Android', ios: 'iOS', unknown: '미기록' }[row.platform] || row.platform)],
      ['건수', (row) => format(row.event_count)],
    ],
    '최근 30일 기록이 없습니다.',
    null,
  );
}

async function loadLifecycleManagement() {
  status('탈퇴·앱 이탈 집계를 불러오는 중이에요…');
  const today = new Date();
  const from = new Date(today);
  from.setDate(from.getDate() - 29);
  const isoDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const { data, error } = await db.rpc('operator_app_lifecycle_daily', {
    p_from: isoDate(from),
    p_to: isoDate(today),
  });
  renderLifecycleManagement(data ?? [], error);
  status(error ? `탈퇴·앱 이탈 집계를 불러오지 못했어요: ${error.message}` : '최근 30일 탈퇴·앱 이탈 집계를 업데이트했습니다.');
}

byId('lifecycle-refresh').addEventListener('click', loadLifecycleManagement);

let policyRows = [];
let operatorRows = [];
let operatorCandidates = [];
let auditPage = 1;
let operatorUserId = null;

async function loadPolicies() {
  if (byId('page-policies').hidden) return;
  status('정책 문서를 불러오는 중이에요…');
  const { data, error } = await db.rpc('operator_list_policies');
  if (error) return status(`정책 문서를 불러오지 못했어요: ${error.message}`);
  policyRows = data ?? [];
  byId('policy-list').innerHTML = policyRows.map((policy, index) => `<button class="admin-record-row" type="button" data-policy-index="${index}"><span><strong>${policy.kind === 'privacy' ? '개인정보처리방침' : '이용약관'} · ${escapeHtml(policy.version)}</strong><small>${policy.published_at ? `게시 ${escapeHtml(dateText(policy.published_at))}` : '초안 · 미게시'} · ${policy.body.length}자</small></span><span class="record-status">${policy.published_at ? '게시본' : '편집'}</span></button>`).join('') || '<p class="empty-admin">정책 문서가 없습니다. 새 초안을 만들어 주세요.</p>';
  document.querySelectorAll('[data-policy-index]').forEach((button) => button.addEventListener('click', () => renderPolicyDetail(policyRows[Number(button.dataset.policyIndex)])));
  status('정책 문서를 업데이트했습니다.');
}

function renderPolicyDetail(policy = null) {
  const panel = byId('policy-detail');
  const published = Boolean(policy?.published_at);
  panel.hidden = false;
  panel.innerHTML = `<button class="detail-close secondary-button" data-policy-close type="button">닫기</button><p class="eyebrow">${published ? '게시된 문서 · 읽기 전용' : policy ? '정책 초안' : '새 정책 초안'}</p><h2>${published ? '게시 정책' : '정책 문서 편집'}</h2><form id="policy-form" class="catalog-edit-form"><label>문서 종류 <select id="policy-kind" ${policy ? 'disabled' : ''}><option value="terms" ${policy?.kind !== 'privacy' ? 'selected' : ''}>이용약관</option><option value="privacy" ${policy?.kind === 'privacy' ? 'selected' : ''}>개인정보처리방침</option></select></label><label>버전 <input id="policy-version" maxlength="40" required value="${escapeHtml(policy?.version ?? '')}" ${policy || published ? 'readonly' : ''} placeholder="예: 2026-10"></label><label>내용 <textarea id="policy-body" rows="18" maxlength="50000" required ${published ? 'readonly' : ''}>${escapeHtml(policy?.body ?? '')}</textarea></label><p>${published ? `게시일 ${escapeHtml(dateText(policy.published_at))} · 게시된 문서는 변경하거나 삭제할 수 없습니다.` : '저장된 초안은 이용자에게 공개되지 않습니다.'}</p><div class="review-actions">${published ? '' : `<button class="button" type="submit">초안 저장</button>${policy ? `<button class="secondary-button" data-policy-publish type="button">게시</button><button class="danger-button" data-policy-delete type="button">초안 삭제</button>` : ''}`}</div></form>`;
  panel.querySelector('[data-policy-close]').addEventListener('click', () => { panel.hidden = true; });
  panel.querySelector('#policy-form').addEventListener('submit', savePolicyDraft);
  panel.querySelector('[data-policy-publish]')?.addEventListener('click', publishPolicyDraft);
  panel.querySelector('[data-policy-delete]')?.addEventListener('click', deletePolicyDraft);
  if (!published) panel.querySelector('#policy-kind').disabled = Boolean(policy);
}

async function savePolicyDraft(event) {
  event.preventDefault();
  const kind = byId('policy-kind').value;
  const version = byId('policy-version').value.trim();
  const body = byId('policy-body').value.trim();
  if (!version || !body) return status('문서 종류·버전·내용을 입력해 주세요.');
  const request = await requestReason('정책 초안 저장', '초안을 저장합니다. 게시 전까지는 사용자에게 노출되지 않습니다.');
  if (!request) return;
  const { error } = await db.rpc('operator_save_policy_draft', { p_kind: kind, p_version: version, p_body: body, p_reason: request.reason });
  if (error) return status(`정책 초안을 저장하지 못했어요: ${error.message}`);
  await loadPolicies();
  status('정책 초안을 저장했습니다.');
}

async function publishPolicyDraft() {
  const kind = byId('policy-kind').value;
  const version = byId('policy-version').value;
  const request = await requestReason('정책 게시', `${kind === 'privacy' ? '개인정보처리방침' : '이용약관'} ${version}을 게시합니다. 게시본은 변경하거나 삭제할 수 없습니다.`);
  if (!request) return;
  const { error } = await db.rpc('operator_publish_policy', { p_kind: kind, p_version: version, p_reason: request.reason });
  if (error) return status(`정책을 게시하지 못했어요: ${error.message}`);
  byId('policy-detail').hidden = true;
  await loadPolicies();
  status('정책을 게시했습니다.');
}

async function deletePolicyDraft() {
  const kind = byId('policy-kind').value;
  const version = byId('policy-version').value;
  const request = await requestReason('정책 초안 삭제', `미게시 초안 ${version}을 삭제합니다.`);
  if (!request) return;
  const { error } = await db.rpc('operator_delete_policy_draft', { p_kind: kind, p_version: version, p_reason: request.reason });
  if (error) return status(`정책 초안을 삭제하지 못했어요: ${error.message}`);
  byId('policy-detail').hidden = true;
  await loadPolicies();
  status('정책 초안을 삭제했습니다.');
}

function renderOperators() {
  byId('moderator-list').innerHTML = operatorRows.map((operator) => `<article class="compact-row"><span><strong>${escapeHtml(operator.display_name || operator.email)}</strong><small>${escapeHtml(operator.email)} · ${escapeHtml(providerText(operator.providers))} · 등록 ${escapeHtml(dateText(operator.added_at))}${operator.last_action ? ` · 최근 작업 ${escapeHtml(dateText(operator.last_action))}` : ''}</small></span><button class="danger-button" data-moderator-remove="${escapeHtml(operator.id)}" type="button" ${operator.id === operatorUserId ? 'disabled title="현재 로그인 계정은 여기서 해제할 수 없습니다."' : ''}>권한 해제</button></article>`).join('') || '<p class="empty-admin">등록된 운영자가 없습니다.</p>';
  document.querySelectorAll('[data-moderator-remove]').forEach((button) => button.addEventListener('click', () => changeModerator(button.dataset.moderatorRemove, false)));
}

async function searchOperatorCandidates() {
  const query = byId('operator-search').value.trim();
  status('Google 계정을 찾는 중이에요…');
  const { data, error } = await db.rpc('operator_list_google_accounts', { p_query: query || null, p_page: 1, p_page_size: 50 });
  if (error) return status(`Google 계정을 찾지 못했어요: ${error.message}`);
  operatorCandidates = data?.items ?? [];
  byId('operator-candidate').innerHTML = `<option value="">계정을 선택하세요${data?.total > operatorCandidates.length ? ` · ${operatorCandidates.length}개 표시` : ''}</option>${operatorCandidates.map((account) => `<option value="${escapeHtml(account.id)}" ${account.is_moderator ? 'disabled' : ''}>${escapeHtml(account.display_name || account.email)} · ${escapeHtml(account.email)}${account.is_moderator ? ' · 운영자' : ''}</option>`).join('')}`;
  byId('operator-add').disabled = true;
  status(`${data?.total ?? 0}개의 Google 계정을 찾았습니다.`);
}

async function changeModerator(id, enabled) {
  const account = operatorCandidates.find((item) => item.id === id) ?? operatorRows.find((item) => item.id === id);
  const request = await requestReason(enabled ? '운영자 권한 부여' : '운영자 권한 해제', `${account?.email ?? '선택한 계정'}의 운영 권한을 ${enabled ? '부여' : '해제'}합니다. Google 로그인을 다시 검증합니다.`);
  if (!request) return;
  const { error } = await db.rpc('operator_change_moderator', { p_user_id: id, p_enabled: enabled, p_reason: request.reason });
  if (error) return status(`운영자 권한을 변경하지 못했어요: ${error.message}`);
  await Promise.all([loadOperators(), searchOperatorCandidates()]);
  status(enabled ? '운영자 권한을 부여했습니다.' : '운영자 권한을 해제했습니다.');
}

function renderAudit(data) {
  const rows = data?.items ?? [];
  byId('moderation-log').innerHTML = rows.map((item) => `<article class="audit-row"><strong>${escapeHtml(item.action)}</strong><span>${escapeHtml(item.actor || '탈퇴한 운영자')} · ${escapeHtml(item.target_type)} · ${escapeHtml(dateText(item.created_at))}</span><p>${escapeHtml(item.reason || '사유 없음')} · 대상 ${escapeHtml(item.target_id || '-')}</p>${item.summary && Object.keys(item.summary).length ? `<details><summary>기록 상세</summary><pre>${escapeHtml(JSON.stringify(item.summary, null, 2))}</pre></details>` : ''}</article>`).join('') || '<p class="empty-admin">감사 기록이 없습니다.</p>';
  byId('audit-pagination').innerHTML = pageControl('audit', auditPage, Number(data?.total) || 0, 25);
  document.querySelectorAll('[data-audit-page]').forEach((button) => button.addEventListener('click', () => { auditPage = Number(button.dataset.auditPage); loadAudit(); }));
}

async function loadAudit() {
  const { data, error } = await db.rpc('operator_list_audit', { p_query: byId('audit-search').value.trim() || null, p_action: byId('audit-action').value || null, p_page: auditPage, p_page_size: 25 });
  if (error) return status(`감사 기록을 불러오지 못했어요: ${error.message}`);
  renderAudit(data);
}

async function loadOperators() {
  if (byId('page-operators').hidden) return;
  status('운영 권한과 감사 기록을 불러오는 중이에요…');
  const [moderators, auditResult, health] = await Promise.all([
    db.rpc('operator_list_moderators'),
    db.rpc('operator_list_audit', { p_query: byId('audit-search').value.trim() || null, p_action: byId('audit-action').value || null, p_page: auditPage, p_page_size: 25 }),
    db.rpc('operator_health_snapshot'),
  ]);
  const error = moderators.error || auditResult.error || health.error;
  if (error) return status(`운영 정보를 불러오지 못했어요: ${error.message}`);
  operatorRows = moderators.data ?? [];
  renderOperators();
  renderAudit(auditResult.data ?? { total: 0, items: [] });
  const snapshot = health.data ?? {};
  byId('health-status').innerHTML = metricRows([
    ['데이터베이스', snapshot.database === 'ok' ? '정상 응답' : '확인 필요'],
    ['커뮤니티 사진 저장소', snapshot.community_photo_bucket === 'configured' ? '설정됨' : '없음'],
    ['프로필 사진 저장소', snapshot.profile_photo_bucket === 'configured' ? '설정됨' : '없음'],
    ['푸시 발송', snapshot.push_sender === 'not_checked' ? '실기기 테스트 필요' : snapshot.push_sender],
    ['확인 시각', dateText(snapshot.checked_at)],
  ]);
  status('운영자·감사 정보를 업데이트했습니다.');
}

async function boot() {
  const { data: { session } } = await db.auth.getSession();
  operatorUserId = session?.user?.id ?? null;
  byId('login').hidden = Boolean(session);
  byId('logout').hidden = !session;
  if (!session) return;
  await db.rpc('operator_bootstrap_google_owner');
  const { data: moderator, error } = await db.rpc('community_moderator_status');
  if (error || moderator !== true) {
    byId('denied').hidden = false;
    byId('denied-email').textContent = `${session.user.email ?? '현재 계정'}에는 운영 권한이 없습니다.`;
    return;
  }
  byId('dashboard').hidden = false;
  navigateAdminPage('home');
  await loadDashboard();
}

byId('google-login').addEventListener('click', login);
byId('refresh').addEventListener('click', loadDashboard);
byId('trend-grain').addEventListener('change', loadTrend);
byId('community-kind').addEventListener('change', setCommunityStatuses);
byId('community-status').addEventListener('change', () => { communityPage = 1; loadCommunity(); });
byId('community-rating-filter').addEventListener('change', () => { communityPage = 1; loadCommunity(); });
byId('community-search-button').addEventListener('click', () => { communityPage = 1; loadCommunity(); });
byId('community-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { communityPage = 1; loadCommunity(); } });
byId('users-search-button').addEventListener('click', () => { userPage = 1; loadUsers(); });
byId('users-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { userPage = 1; loadUsers(); } });
byId('users-provider').addEventListener('change', () => { userPage = 1; loadUsers(); });
byId('kitchens-search-button').addEventListener('click', () => { kitchenPage = 1; loadKitchens(); });
byId('kitchens-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { kitchenPage = 1; loadKitchens(); } });
byId('catalog-search-button').addEventListener('click', () => { catalogPage = 1; loadCatalog(); });
byId('catalog-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { catalogPage = 1; loadCatalog(); } });
byId('catalog-kind').addEventListener('change', () => { catalogPage = 1; byId('catalog-detail').hidden = true; loadCatalog(); });
byId('catalog-page-size').addEventListener('change', () => { catalogPage = 1; loadCatalog(); });
byId('catalog-create').addEventListener('click', () => renderCatalogDetail(null, byId('catalog-kind').value));
byId('push-refresh').addEventListener('click', loadPushOperations);
byId('push-campaign-category').addEventListener('change', () => renderPushCampaignCategory(byId('push-campaign-category').value, true));
renderPushCampaignCategory(byId('push-campaign-category').value, true);
byId('push-template-form').addEventListener('submit', savePushTemplate);
byId('push-template-category').addEventListener('change', () => renderPushTemplate(byId('push-template-category').value));
byId('push-template-body').addEventListener('input', updatePushTemplatePreview);
byId('push-recipient-search-button').addEventListener('click', () => { pushRecipientPage = 1; searchPushRecipients(); });
byId('push-recipient-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { pushRecipientPage = 1; searchPushRecipients(); } });
byId('push-recipient-select-page').addEventListener('click', () => {
  if (byId('target-mode-all').checked) return status('전체 발송은 현재 검색 페이지 선택이 필요하지 않아요.');
  const additions = pushRecipients.filter((user) => !selectedPushRecipients.has(user.id));
  if (selectedPushRecipients.size + additions.length > 500) return status('한 번에 선택할 수 있는 최대 인원은 500명입니다. 전체 수신 동의 사용자를 선택해 주세요.');
  for (const user of pushRecipients) selectedPushRecipients.set(user.id, user);
  renderPushRecipients({ items: pushRecipients, total: pushRecipientTotal });
  renderSelectedPushRecipients();
  byId('push-preview-result').textContent = '대상·기기 수 확인을 눌러 발송 가능 대상을 다시 확인해 주세요.';
});
byId('push-recipient-clear').addEventListener('click', () => { selectedPushRecipients.clear(); renderPushRecipients({ items: pushRecipients, total: pushRecipientTotal }); renderSelectedPushRecipients(); });
byId('target-mode-selected').addEventListener('change', () => { updatePushAudienceControls(); searchPushRecipients(); });
byId('target-mode-all').addEventListener('change', updatePushAudienceControls);
byId('push-preview').addEventListener('click', previewPushRecipient);
byId('push-schedule').addEventListener('click', schedulePushCampaign);
byId('push-schedule-quick').addEventListener('click', () => setPushScheduleMinutes(10));
byId('push-test').addEventListener('click', testPushToSelf);
byId('push-history-search-button').addEventListener('click', () => { pushPage = 1; loadPushOperations(); });
byId('push-history-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { pushPage = 1; loadPushOperations(); } });
byId('policy-new').addEventListener('click', () => renderPolicyDetail());
byId('operator-search-button').addEventListener('click', searchOperatorCandidates);
byId('operator-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') searchOperatorCandidates(); });
byId('operator-candidate').addEventListener('change', () => { byId('operator-add').disabled = !byId('operator-candidate').value; });
byId('operator-add').addEventListener('click', () => { if (byId('operator-candidate').value) changeModerator(byId('operator-candidate').value, true); });
byId('audit-refresh').addEventListener('click', loadOperators);
byId('audit-search-button').addEventListener('click', () => { auditPage = 1; loadAudit(); });
byId('audit-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { auditPage = 1; loadAudit(); } });
document.querySelectorAll('[data-page-refresh]').forEach((button) => button.addEventListener('click', loadCommunity));
byId('logout').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });
const earliestPushSchedule = new Date(Date.now() + 5 * 60 * 1000);
earliestPushSchedule.setMinutes(earliestPushSchedule.getMinutes() - earliestPushSchedule.getTimezoneOffset());
byId('push-scheduled-at').min = earliestPushSchedule.toISOString().slice(0, 16);
updatePushAudienceControls();
boot().catch((error) => status(`운영 화면을 열지 못했어요: ${error.message}`));

const marketingChannels = {
  threads: 'Threads', instagram: 'Instagram', naver_blog: '네이버 블로그', x: 'X',
  youtube: 'YouTube', search: '검색 노출', website: '공식 웹', community: '커뮤니티',
  store: '앱 스토어', other: '기타',
};
const marketingStates = { done: '완료 확인', scheduled: '예약 확인', needs_check: '후속 확인 필요' };
const marketingForm = byId('marketing-form');
const marketingDialog = byId('marketing-dialog');
let marketingPage = 1;
let marketingRequest = 0;
let marketingDraft = null;
let marketingSaving = false;

for (const [name, options] of [['channel', marketingChannels], ['state', marketingStates]]) {
  for (const [value, label] of Object.entries(options)) {
    byId(`marketing-${name}`).add(new Option(label, value));
    marketingForm.elements[name].add(new Option(label, value));
  }
  byId(`marketing-${name}`).onchange = () => loadMarketingWork(1);
}

function marketingSource(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function marketingRow(item) {
  const source = marketingSource(item.source_url);
  return `<tr>
    <td data-label="날짜"><time datetime="${escapeHtml(item.work_date)}">${escapeHtml(item.work_date)}</time></td>
    <td data-label="채널">${escapeHtml(marketingChannels[item.channel] ?? item.channel)}</td>
    <td data-label="상태"><span class="marketing-state" data-state="${escapeHtml(item.state)}">${escapeHtml(marketingStates[item.state] ?? item.state)}</span></td>
    <td data-label="내용"><strong>${escapeHtml(item.title)}</strong>
      ${item.notes ? `<p>${escapeHtml(item.notes)}</p>` : ''}
      ${source ? `<a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">출처 보기 <span aria-hidden="true">↗</span></a>` : ''}</td>
    <td data-label="관리"><button class="secondary-button" type="button" data-marketing-edit aria-label="${escapeHtml(item.title)} 수정">수정</button></td>
  </tr>`;
}

async function loadMarketingWork(page = marketingPage) {
  marketingPage = page;
  const request = ++marketingRequest;
  const notice = byId('marketing-status');
  const table = byId('marketing-table');
  const pagination = byId('marketing-pagination');
  notice.textContent = '마케팅 작업을 불러오는 중입니다.';
  table.hidden = true;
  pagination.hidden = true;
  const { data, error } = await db.rpc('operator_list_marketing_work', {
    p_channel: byId('marketing-channel').value || null,
    p_state: byId('marketing-state').value || null,
    p_page: page,
  });
  if (request !== marketingRequest) return;
  if (error || !data) {
    notice.textContent = '기록을 불러오지 못했습니다. 마케팅 메뉴를 다시 열어주세요.';
    return;
  }
  const items = data.items ?? [];
  if (!items.length && page > 1) {
    await loadMarketingWork(page - 1);
    return;
  }
  notice.textContent = items.length ? '' : '조건에 맞는 작업 기록이 없습니다.';
  const list = byId('marketing-work-list');
  list.innerHTML = items.map(marketingRow).join('');
  list.querySelectorAll('[data-marketing-edit]').forEach((button, index) => {
    button.onclick = () => openMarketingWork(items[index]);
  });
  table.hidden = items.length === 0;
  pagination.hidden = !(page > 1 || data.has_next);
  byId('marketing-page-number').textContent = `${page} 페이지`;
  byId('marketing-prev').disabled = page <= 1;
  byId('marketing-next').disabled = !data.has_next;
}

function openMarketingWork(item = null) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  marketingDraft = item ?? { id: crypto.randomUUID() };
  const inputs = marketingForm.elements;
  inputs.work_date.value = item?.work_date ?? today;
  inputs.channel.value = item?.channel ?? (byId('marketing-channel').value || 'threads');
  inputs.state.value = item?.state ?? 'done';
  inputs.title.value = item?.title ?? '';
  inputs.notes.value = item?.notes ?? '';
  inputs.source_url.value = item?.source_url ?? '';
  byId('marketing-dialog-title').textContent = item ? '작업 기록 수정' : '작업 기록 추가';
  byId('marketing-form-status').textContent = '';
  marketingDialog.showModal();
  inputs.work_date.focus();
}

byId('marketing-add').onclick = () => openMarketingWork();
byId('marketing-prev').onclick = () => loadMarketingWork(marketingPage - 1);
byId('marketing-next').onclick = () => loadMarketingWork(marketingPage + 1);
byId('marketing-cancel').onclick = () => marketingDialog.close();
marketingDialog.oncancel = (event) => { if (marketingSaving) event.preventDefault(); };

marketingForm.onsubmit = async (event) => {
  event.preventDefault();
  if (marketingSaving || !marketingDraft) return;
  const values = new FormData(marketingForm);
  const source = String(values.get('source_url')).trim();
  const title = String(values.get('title')).trim();
  const notice = byId('marketing-form-status');
  if (!title || (source && !marketingSource(source))) {
    notice.textContent = !title ? '작업 제목을 입력해 주세요.' : 'https://로 시작하는 링크를 입력해 주세요.';
    return;
  }

  marketingSaving = true;
  byId('marketing-save').disabled = true;
  byId('marketing-cancel').disabled = true;
  notice.textContent = '작업 기록을 저장하는 중입니다.';
  try {
    const { error } = await db.rpc('operator_save_marketing_work', {
      p_id: marketingDraft.id,
      p_expected_updated_at: marketingDraft.updated_at ?? null,
      p_work_date: values.get('work_date'),
      p_channel: values.get('channel'),
      p_state: values.get('state'),
      p_title: title,
      p_notes: values.get('notes'),
      p_source_url: source || null,
    });
    if (error?.code === '40001') {
      notice.textContent = '다른 곳에서 기록이 변경되었습니다. 목록에서 최신 기록을 다시 열어주세요.';
      void loadMarketingWork();
      return;
    }
    if (error) throw error;

    if (!marketingDraft.updated_at) {
      byId('marketing-channel').value = '';
      byId('marketing-state').value = '';
    }
    marketingDialog.close();
    void loadMarketingWork(marketingDraft.updated_at ? marketingPage : 1);
    status('마케팅 작업 기록을 저장했습니다.');
  } catch {
    notice.textContent = '저장하지 못했습니다. 입력한 날짜와 링크를 확인하고 다시 시도해 주세요.';
  } finally {
    marketingSaving = false;
    byId('marketing-save').disabled = false;
    byId('marketing-cancel').disabled = false;
  }
};
