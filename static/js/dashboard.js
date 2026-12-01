/* 엘리스랩 훈련비과정 만족도 대시보드 프론트엔드 */

const PRIMARY = "#5B4EE8";
const PRIMARY_SOFT = "rgba(91, 78, 232, 0.12)";
const charts = {};

/* ---------- 유틸 ---------- */
function $(sel) { return document.querySelector(sel); }

function showOverlay(text) {
  $("#overlay-text").textContent = text || "처리 중...";
  $("#overlay").classList.remove("hidden");
}
function hideOverlay() { $("#overlay").classList.add("hidden"); }

function toast(msg, isError) {
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function scoreColor(v) {
  if (v >= 4.5) return "#22c55e";
  if (v >= 4.0) return PRIMARY;
  if (v >= 3.0) return "#f59e0b";
  return "#e23b53";
}

// 순위 강조 색상 (금·은·동) — 항목별 평균 / 종합 만족도 순위 상위 3개 구분
// (배지 자체가 이미 금/은/동 색으로 순위를 나타내므로 별도 메달 이모지는 쓰지 않는다)
const RANK_COLORS = ["#f5a623", "#9aa3b2", "#c77b30"]; // 1위·2위·3위
const RANK_REST = "#b9b2f0"; // 4위 이하 (옅은 퍼플)
function rankColor(idx) { return idx < 3 ? RANK_COLORS[idx] : RANK_REST; }

// 리스트의 상위 N개만 노출하고 나머지는 "더보기" 버튼으로 토글한다.
function applyCollapse(listEl, visible) {
  if (!listEl) return;
  const prev = listEl.parentElement.querySelector(".show-more-btn");
  if (prev) prev.remove();

  const rows = Array.from(listEl.children).filter(
    (c) => c.classList.contains("rank-row") || c.classList.contains("item-row")
  );
  if (rows.length <= visible) return;

  const collapse = () => rows.forEach((r, i) => r.classList.toggle("row-hidden", i >= visible));
  collapse();

  const hidden = rows.length - visible;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "show-more-btn";
  btn.textContent = `더보기 (${hidden}개 더) ▾`;
  let expanded = false;
  btn.onclick = () => {
    expanded = !expanded;
    if (expanded) {
      rows.forEach((r) => r.classList.remove("row-hidden"));
      btn.textContent = "접기 ▴";
    } else {
      collapse();
      btn.textContent = `더보기 (${hidden}개 더) ▾`;
    }
  };
  listEl.insertAdjacentElement("afterend", btn);
}

// 카테고리 카드 아이콘 — KPI 카드와 같은 플랫 원형 스타일(장식용 그라데이션 없음).
// "강사 역량"/"교육 효과"는 KPI 카드와 완전히 같은 아이콘·색을 재사용해 두 섹션이 같은 의미임을 알 수 있게 한다.
const CAT_META = {
  "교육 구성": {
    colorClass: "ico-purple",
    icon: `<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="4" width="14" height="16" rx="2.5" stroke="#fff" stroke-width="1.8"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    desc: "내용 · 자료 · 환경 · 시간 · 운영",
  },
  "강사 역량": {
    colorClass: "ico-blue",
    icon: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.8" fill="#fff"/><path d="M5 20c0-3.9 3.1-6.2 7-6.2s7 2.3 7 6.2z" fill="#fff"/></svg>`,
    desc: "전문성 · 전달력 · 질문응답 · 참여",
  },
  "교육 효과": {
    colorClass: "ico-orange",
    icon: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="4.5" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="1.6" fill="#fff"/></svg>`,
    desc: "지식습득 · 목표달성 · 실무적용",
  },
};

// 점수 분포에 맞춰 차트 축 최소값을 자동 계산(미세한 차이를 강조)
function axisMin(values) {
  const valid = values.filter((v) => v > 0);
  if (!valid.length) return 0;
  const lo = Math.min(...valid);
  return Math.max(0, Math.floor((lo - 0.2) * 2) / 2);
}

/* ---------- 업로드 ---------- */
async function uploadFile(file) {
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  showOverlay("데이터를 분석하는 중...");
  try {
    const res = await fetch(`/upload?survey=${currentSurvey}`, { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "업로드 실패");
    toast(`'${data.filename}' 업로드 완료 (${data.rows}건)`);
    populateCourses(data.courses, "전체", data.course_labels);
    $("#side-filename").textContent = data.filename;
    $("#subtitle").textContent = `${data.filename} · 응답 ${data.rows}건`;
    await loadDashboard("전체");
  } catch (e) {
    toast(e.message, true);
  } finally {
    hideOverlay();
  }
}

// 설문(탭) 종류와 표시 제목. 탭별로 강좌 선택/강좌 목록/버전을 독립적으로 관리한다.
const SURVEY_TITLES = {
  training: "훈련비과정 만족도 조사",
  support: "지원비과정 만족도 조사",
};
let currentSurvey = "training";
const surveyState = {
  training: { selectedCourses: [], allCourses: [], lastVersion: -1 },
  support: { selectedCourses: [], allCourses: [], lastVersion: -1 },
};
function cur() { return surveyState[currentSurvey]; }

const REFRESH_MS = 20000;      // 20초마다 새 응답 여부 확인(현재 보고 있는 탭 기준)

function shorten(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }

// 체크박스 목록을 (재)구성한다. keep=true 면 기존 선택을 유지한다.
function populateCourses(courses, keep, labels) {
  const s = cur();
  s.allCourses = courses || [];
  s.courseLabels = labels || s.courseLabels || {};
  if (!keep) s.selectedCourses = [];
  s.selectedCourses = s.selectedCourses.filter((c) => s.allCourses.includes(c));
  const panel = $("#course-ms-panel");
  if (!panel) return;
  panel.innerHTML = "";
  panel.appendChild(makeMsOption("전체", s.selectedCourses.length === 0, true));
  s.allCourses.forEach((c) => panel.appendChild(makeMsOption(c, s.selectedCourses.includes(c), false, s.courseLabels[c] || c)));
  updateMsLabel();
}

function makeMsOption(label, checked, isAll, displayLabel = label) {
  const row = document.createElement("label");
  row.className = "ms-option";
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = checked;
  cb.value = label;
  cb.dataset.all = isAll ? "1" : "0";
  cb.addEventListener("change", () => onMsChange(isAll));
  const span = document.createElement("span");
  span.textContent = displayLabel;
  row.appendChild(cb);
  row.appendChild(span);
  return row;
}

function onMsChange(isAll) {
  const s = cur();
  const panel = $("#course-ms-panel");
  const allCb = panel.querySelector('input[data-all="1"]');
  if (isAll) {
    // "전체" 선택 → 개별 모두 해제, 전체는 항상 체크 유지
    panel.querySelectorAll('input[data-all="0"]').forEach((x) => (x.checked = false));
    if (allCb) allCb.checked = true;
    s.selectedCourses = [];
  } else {
    s.selectedCourses = Array.from(panel.querySelectorAll('input[data-all="0"]:checked')).map((x) => x.value);
    if (allCb) allCb.checked = s.selectedCourses.length === 0;
  }
  updateMsLabel();
  loadDashboard(s.selectedCourses);
}

function updateMsLabel() {
  const el = $("#course-ms-label");
  if (!el) return;
  const sc = cur().selectedCourses;
  if (!sc.length) el.textContent = "전체";
  else if (sc.length === 1) el.textContent = shorten((cur().courseLabels || {})[sc[0]] || sc[0], 26);
  else el.textContent = `${sc.length}개 강좌 선택`;
}

function initMultiselect() {
  const toggle = $("#course-ms-toggle");
  const panel = $("#course-ms-panel");
  const wrap = $("#course-ms");
  if (!toggle || !panel || !wrap) return;
  toggle.addEventListener("click", (e) => { e.stopPropagation(); panel.classList.toggle("hidden"); });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) panel.classList.add("hidden"); });
}

/* ---------- 대시보드 로드 ---------- */
// silent=true 이면 오버레이 없이 조용히 갱신한다(자동 새로고침용).
async function loadDashboard(courses, silent) {
  if (!silent) showOverlay("대시보드를 갱신하는 중...");
  const survey = currentSurvey;   // 요청 도중 탭이 바뀔 수 있어 스냅샷
  try {
    const list = (courses && courses.length) ? courses : ["전체"];
    const qs = list.map((c) => `course=${encodeURIComponent(c)}`).join("&");
    const res = await fetch(`/api/dashboard?survey=${survey}&${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "데이터 로드 실패");
    if (survey !== currentSurvey) return;  // 응답 도착 전에 다른 탭으로 전환됨 → 폐기
    if (typeof data.version === "number") surveyState[survey].lastVersion = data.version;
    $("#empty-state").classList.add("hidden");
    $("#dashboard").classList.remove("hidden");
    render(data);
  } catch (e) {
    if (!silent) toast(e.message, true);
  } finally {
    if (!silent) hideOverlay();
  }
}

/* ---------- 렌더링 ---------- */
function render(d) {
  renderKpi(d.kpi, d.selected_courses);
  renderOverview(d.overview, d.selected_courses);
  renderParticipation(d.participation);
  renderCourseTrends(d.course_trends, d.selected_courses);
  renderDistributions(d.items);
  renderCategories(d.categories);
  renderItems(d.items, d.categories);
  renderRanking(d.course_ranking, d.selected_courses);
  renderKeywords(d.keywords, d.ai_analysis);
  renderRawResponses(d.subjective_responses, d.selected_courses);
  renderNewsletter(d.newsletter);
  renderWished(d.wished_courses);
  renderWishedOther(d.wished_other);
}

// 선택한 강좌의 실제 점수·응답으로 요약하고, 원문 근거는 펼쳐서 보여준다.
function renderOverview(o, selected) {
  const card = $("#overview-card");
  const hint = $("#overview-hint");
  const body = $("#overview-body");
  if (!card || !body) return;
  if (!o || !o.highlights) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");

  body.innerHTML = "";
  o.highlights.forEach((row) => {
    const item = document.createElement("article");
    item.className = "overview-highlight";
    const label = document.createElement("span");
    label.className = "overview-label ov-" + row.tone;
    label.textContent = row.label;
    const title = document.createElement("h3");
    title.textContent = row.title;
    const description = document.createElement("p");
    description.textContent = row.description;
    item.append(label, title, description);
    body.appendChild(item);
  });

  const evidenceList = $("#overview-evidence-list");
  if (evidenceList) {
    evidenceList.innerHTML = "";
    (o.evidence || []).forEach((row) => {
      const section = document.createElement("section");
      section.className = "evidence-topic";
      const title = document.createElement("h4");
      title.textContent = `${row.topic} · ${row.count}건 / 주관식 ${o.response_count}건`;
      section.appendChild(title);
      row.examples.forEach((text) => {
        const quote = document.createElement("blockquote");
        quote.textContent = text;
        section.appendChild(quote);
      });
      evidenceList.appendChild(section);
    });
    if (!o.evidence || !o.evidence.length) {
      const empty = document.createElement("p");
      empty.className = "evidence-note";
      empty.textContent = o.response_count
        ? "집계 대상 주제의 언급이 없습니다. 강좌를 선택하면 하단에서 전체 원문을 볼 수 있습니다."
        : "내용이 있는 주관식 응답이 아직 없습니다.";
      evidenceList.appendChild(empty);
    }
  }
  const evidenceLabel = $("#overview-evidence-label");
  if (evidenceLabel) evidenceLabel.textContent = `관련 의견 근거 보기 · 주관식 ${o.response_count}건`;

  if (hint) {
    const n = Array.isArray(selected) ? selected.length : 0;
    hint.textContent = n === 1 ? `'${selected[0]}' 강좌 기준 요약입니다.`
      : n > 1 ? `선택한 강좌 ${n}개 기준 요약입니다.`
      : "전체 데이터 기준 요약입니다. 강좌를 선택하면 선택한 강좌 기준으로 바뀝니다.";
  }
}

// 강좌를 특정해서 선택했을 때만 주관식 원본 응답을 그대로 보여준다("전체"일 땐 숨김).
function renderRawResponses(responses, selected) {
  const card = $("#raw-responses-card");
  const list = $("#raw-responses-list");
  if (!card || !list) return;
  const hasFilter = Array.isArray(selected) && selected.length > 0;
  if (!hasFilter) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  list.innerHTML = "";
  if (!responses || !responses.length) {
    list.innerHTML = '<p class="card-hint">응답이 없습니다.</p>';
    return;
  }
  responses.forEach((text) => {
    const item = document.createElement("div");
    item.className = "raw-response-item";
    item.textContent = text;
    list.appendChild(item);
  });
}

function renderKpi(k, selected) {
  $("#kpi-overall").textContent = (k.overall || 0).toFixed(2);
  $("#kpi-instructor").textContent = (k.instructor || 0).toFixed(2);
  $("#kpi-effect").textContent = (k.effect || 0).toFixed(2);
  $("#kpi-respondents").textContent = k.respondents;
  const n = Array.isArray(selected) ? selected.length : 0;
  $("#kpi-courses-sub").textContent = n ? `선택한 ${n}개 강좌` : `전체 ${k.course_count}개 강좌`;
}

function metricText(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function renderParticipation(p) {
  const totals = $("#participation-totals");
  const list = $("#participation-rows");
  if (!totals || !list || !p) return;
  const source = $("#participation-source");
  if (source) {
    const issue = currentSurvey === "support" ? "EK-70" : "EK-72";
    source.textContent = `${issue} 하위 강좌`;
    source.href = `https://elicer.atlassian.net/browse/${issue}`;
  }
  totals.replaceChildren();
  list.replaceChildren();
  const rate = p.rate == null ? (p.excess || p.unlinked ? "확인 필요" : "인원 미등록") : `${p.rate.toFixed(1)}%`;
  [["응답률 · 회차 합산", rate], ["최종 참석 · 연인원", p.attendees == null ? "미등록" : `${p.attendees}명`],
    ["연결된 설문 응답", `${p.responses}건`]].forEach(([label, value]) => {
    const block = document.createElement("div");
    block.append(metricText("span", label), metricText("strong", value));
    totals.appendChild(block);
  });
  const notes = [];
  if (p.excess) notes.push(`응답 수가 참석인원보다 많은 ${p.excess}개 회차는 확인이 필요해 합산 응답률 계산을 보류했습니다.`);
  if (p.missing) notes.push(`참석인원 미등록 회차가 있어 합산 응답률을 계산하지 않았습니다.`);
  if (p.unlinked) notes.push(`설문 데이터가 연결되지 않은 ${p.unlinked}개 회차가 있어 합산 응답률 계산을 보류했습니다.`);
  $("#participation-note").textContent = notes.join(" ") || "설문 응답 수 ÷ 최종 참석인원 × 100으로 계산합니다.";
  p.rows.forEach((row) => {
    const tr = document.createElement("tr");
    tr.appendChild(metricText("td", row.date ? row.date.slice(5).replace("-", "/") : "날짜 미확인"));
    const nameCell = document.createElement("td");
    const name = metricText(row.source ? "a" : "span", row.name);
    if (row.source) { name.href = row.source; name.target = "_blank"; name.rel = "noopener noreferrer"; }
    nameCell.appendChild(name);
    tr.append(nameCell, metricText("td", row.attendees == null ? "미등록" : `${row.attendees}명`),
      metricText("td", row.responses == null ? "미연결" : `${row.responses}건`));
    tr.appendChild(metricText("td", row.rate == null ? (row.status === "excess" ? "확인 필요" : row.status === "unlinked" ? "미연결" : "미등록") : `${row.rate.toFixed(1)}%`,
      row.status === "excess" ? "metric-check" : ""));
    tr.appendChild(metricText("td", row.score == null ? (row.status === "unlinked" ? "미연결" : "평가 없음") : `${row.score.toFixed(2)}점`));
    list.appendChild(tr);
  });
}

function renderCourseTrends(series, selected) {
  const select = $("#trend-course");
  if (!select) return;
  const keep = select.value;
  select.replaceChildren();
  (series || []).forEach((s) => {
    const opt = metricText("option", s.name);
    opt.value = s.name;
    select.appendChild(opt);
  });
  select.disabled = !series || !series.length;
  $("#trend-chart-box").classList.toggle("hidden", select.disabled);
  if (select.disabled) {
    select.appendChild(metricText("option", "비교할 회차 없음"));
    $("#trend-note").textContent = "날짜를 확인할 수 있는 같은 과정의 설문이 2회차 이상 모이면 추이를 표시합니다.";
    if (charts["trend-chart"]) { charts["trend-chart"].destroy(); delete charts["trend-chart"]; }
    return;
  }
  if (series.some((s) => s.name === keep)) select.value = keep;
  const draw = () => {
    const s = series.find((s) => s.name === select.value);
    $("#trend-note").textContent = `${selected && selected.length ? "선택한 강좌와 같은 과정의 전체 이력" : "같은 과정의 전체 이력"} · ${s.points.length}회차 · 단계가 다른 과정은 별도 비교합니다.`;
    drawChart("trend-chart", {
      type: "line",
      data: { labels: s.points.map((p) => p.date.slice(5).replace("-", "/")),
        datasets: [{ label: "평균 만족도", data: s.points.map((p) => p.score), borderColor: PRIMARY,
          backgroundColor: PRIMARY, tension: 0, pointRadius: 5, borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false,
        scales: { y: { min: 1, max: 5, ticks: { stepSize: 1 } }, x: { grid: { display: false } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: {
          title: (items) => s.points[items[0].dataIndex].course,
          label: (item) => `${item.parsed.y.toFixed(2)}점 · 응답 ${s.points[item.dataIndex].responses}건`,
        } } } },
    });
  };
  select.onchange = draw;
  draw();
}

function renderDistributions(items) {
  const list = $("#distribution-rows");
  if (!list) return;
  list.replaceChildren();
  (items || []).forEach((item) => {
    const d = item.distribution;
    if (!d) return;
    const row = document.createElement("div");
    row.className = "distribution-row";
    const track = document.createElement("div");
    track.className = "distribution-track";
    const labels = [];
    [["low", "1~2점"], ["neutral", "3점"], ["high", "4~5점"]].forEach(([key, label]) => {
      const pct = d.total ? d[key] / d.total * 100 : 0;
      labels.push(`${label} ${d[key]}건(${pct.toFixed(1)}%)`);
      if (!d[key]) return;
      const segment = metricText("span", pct >= 12 ? `${Math.round(pct)}%` : "", "dist-" + key);
      segment.style.width = `${pct}%`;
      track.appendChild(segment);
    });
    if (!d.total) track.appendChild(metricText("span", "응답 없음", "distribution-empty"));
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", labels.join(" · "));
    track.title = labels.join(" · ");
    row.append(metricText("span", item.name), track, metricText("span", `${d.total}건`, "distribution-count"),
      metricText("small", labels.join(" · "), "distribution-breakdown"));
    list.appendChild(row);
  });
}

function renderCategories(cats) {
  const grid = $("#category-grid");
  grid.innerHTML = "";
  cats.forEach((c) => {
    const pct = Math.max(0, Math.min(100, (c.score / 5) * 100));
    const m = CAT_META[c.name] || { colorClass: "ico-purple", icon: "", desc: "" };
    const el = document.createElement("div");
    el.className = "cat-card";
    el.innerHTML = `
      <div class="cat-icon ${m.colorClass}">${m.icon}</div>
      <div class="cat-name">${c.name}</div>
      <div class="cat-score">${c.score.toFixed(2)}<small> /5</small></div>
      <div class="cat-desc">${m.desc}</div>
      <div class="progress"><span style="width:${pct}%"></span></div>`;
    grid.appendChild(el);
  });
}

function renderItems(items, categories) {
  // 점수순 정렬(내림차순)
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const labels = sorted.map((i) => i.name);
  const scores = sorted.map((i) => i.score);
  const lo = axisMin(scores);

  // 막대 차트 (가로) — 상위 3개 금·은·동, 나머지 옅은 퍼플
  drawChart("bar-chart", {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "평균 점수",
        data: scores,
        backgroundColor: scores.map((_, idx) => rankColor(idx)),
        borderRadius: 6,
        maxBarThickness: 26,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { title: (t) => sorted[t[0].dataIndex].name } },
      },
      scales: {
        x: { min: lo, max: 5, ticks: { stepSize: 0.5 }, grid: { color: "#f3f4f6" } },
        y: { ticks: { font: { size: 12 } }, grid: { display: false } },
      },
    },
  });

  // 레이더 — 전체 항목(12개)을 축으로
  const radarItems = [...items]; // 원래 항목 순서 유지(축 안정)
  const radarLabels = radarItems.map((i) => i.name);
  const radarScores = radarItems.map((i) => i.score);
  const rValid = radarScores.filter((v) => v > 0);
  const rLo = rValid.length ? Math.max(0, Math.floor((Math.min(...rValid) - 0.1) * 4) / 4) : 0;
  drawChart("radar-chart", {
    type: "radar",
    data: {
      labels: radarLabels,
      datasets: [{
        label: "항목별 평균",
        data: radarScores,
        backgroundColor: "rgba(91, 78, 232, 0.15)",
        borderColor: PRIMARY,
        borderWidth: 2,
        pointBackgroundColor: PRIMARY,
        pointRadius: 4,
        pointHoverRadius: 6,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed.r.toFixed(2)}` } },
      },
      scales: {
        r: {
          min: rLo, max: 5,
          ticks: { stepSize: 0.25, font: { size: 10 }, backdropColor: "transparent" },
          pointLabels: {
            font: { size: 10, weight: "600" },
            callback: (label) => (label.length > 11 ? label.slice(0, 10) + "…" : label),
          },
        },
      },
    },
  });

  // 최고 / 최저 항목 하이라이트
  const hi = sorted[0], low = sorted[sorted.length - 1];
  $("#highlight-row").innerHTML = `
    <div class="highlight best">
      <div><div class="h-label">가장 높은 항목</div><div class="h-name">${hi.name}</div></div>
      <span class="h-score">${hi.score.toFixed(2)}</span>
    </div>
    <div class="highlight worst">
      <div><div class="h-label">개선이 필요한 항목</div><div class="h-name">${low.name}</div></div>
      <span class="h-score">${low.score.toFixed(2)}</span>
    </div>`;

  // 상세 리스트 (점수순) — 상위 3개 메달 강조
  const list = $("#item-list");
  list.innerHTML = "";
  sorted.forEach((i, idx) => {
    const pct = Math.max(2, Math.min(100, (i.score / 5) * 100));
    const catTag = i.category ? i.category.split(" ").pop() : "";
    const isTop = idx < 3;
    const barColor = isTop ? RANK_COLORS[idx] : RANK_REST;
    const scoreCol = isTop ? RANK_COLORS[idx] : "var(--text)";
    const row = document.createElement("div");
    row.className = "item-row" + (isTop ? ` top${idx + 1}` : "");
    row.innerHTML = `
      <div class="item-code">${catTag}</div>
      <div>
        <div class="item-label">${i.name}</div>
        <div class="item-cat">${i.category || ""}</div>
      </div>
      <div class="item-bar"><span style="width:${pct}%;background:${barColor}"></span></div>
      <div class="item-score" style="color:${scoreCol}">${i.score.toFixed(2)}</div>`;
    list.appendChild(row);
  });

  applyCollapse(list, 3); // 상위 3개만 노출, 나머지는 더보기
}

function renderRanking(rows, selected) {
  const list = $("#ranking-list");
  list.innerHTML = "";
  if (!rows.length) { list.innerHTML = '<p class="card-hint">데이터가 없습니다.</p>'; return; }
  rows.forEach((r, idx) => {
    const pct = Math.max(0, Math.min(100, (r.score / 5) * 100));
    const row = document.createElement("div");
    row.className = "rank-row" + (idx < 3 ? ` top${idx + 1}` : "");
    if (Array.isArray(selected) && selected.includes(r.course)) row.style.background = "var(--primary-soft)";
    row.innerHTML = `
      <div class="rank-num">${idx + 1}</div>
      <div>
        <div class="rank-name">${r.course}</div>
        <div class="rank-meta">응답 ${r.count}명</div>
      </div>
      <div class="rank-bar"><span style="width:${pct}%"></span></div>
      <div class="rank-score">${r.score.toFixed(2)}</div>`;
    list.appendChild(row);
  });

  applyCollapse(list, 3); // 상위 3개만 노출, 나머지는 더보기
}

const POS_PALETTE = ["#5B4EE8", "#7d70ff", "#4a3fd0", "#9b8fff", "#6f63f0", "#b3a9ff"];
const NEG_PALETTE = ["#ea580c", "#f59e0b", "#fb923c", "#d97706", "#fdba74", "#f97316"];

// 키워드 데이터를 {word, count} 형태로 정규화 (AI는 keyword, 규칙기반은 word)
function normKw(items) {
  return (items || []).map((x) => ({
    word: x.word || x.keyword || "",
    count: x.count || 1,
  })).filter((x) => x.word);
}

function renderKeywords(keywords, ai) {
  const summary = $("#ai-summary");
  const aiValid = ai && !ai.error &&
    ((ai.positive && ai.positive.length) || (ai.negative && ai.negative.length));

  let pos, neg, summaryText;
  if (aiValid) {
    pos = normKw(ai.positive); neg = normKw(ai.negative);
    summaryText = ai.summary || "";
  } else {
    pos = normKw(keywords && keywords.positive); neg = normKw(keywords && keywords.negative);
    summaryText = "";
  }

  if (summaryText) {
    summary.style.display = "flex";
    summary.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = summaryText;
    summary.appendChild(p);
  } else {
    summary.style.display = "none";
  }

  renderTagcloud($("#kw-positive"), pos, "pos");
  renderTagcloud($("#kw-negative"), neg, "neg");
}

function renderTagcloud(el, items, kind) {
  el.innerHTML = "";
  if (!items || !items.length) {
    el.innerHTML = '<p class="card-hint">추출된 키워드가 없습니다.</p>';
    return;
  }
  const counts = items.map((i) => i.count || 1);
  const max = Math.max(...counts), min = Math.min(...counts);
  const palette = kind === "pos" ? POS_PALETTE : NEG_PALETTE;
  items.forEach((it, i) => {
    const ratio = max === min ? 0.6 : (it.count - min) / (max - min);
    const size = 15 + ratio * 25; // 15 ~ 40px (빈도 비례)
    const span = document.createElement("span");
    span.className = "tag";
    span.textContent = it.word;
    span.style.fontSize = size.toFixed(0) + "px";
    span.style.color = palette[i % palette.length];
    span.style.opacity = (0.6 + ratio * 0.4).toFixed(2);
    span.title = `${it.word} · ${it.count}회`;
    el.appendChild(span);
  });
}

function renderNewsletter(n) {
  const yes = n["네"] || 0;
  const no = n["아니오"] || 0;
  const total = yes + no;
  const pctYes = total ? ((yes / total) * 100).toFixed(1) : "0.0";
  const pctNo = total ? ((no / total) * 100).toFixed(1) : "0.0";

  $("#news-stats").innerHTML = `
    <div class="news-stat agree">
      <div class="ns-label">수신 동의</div>
      <div class="ns-value">${yes}명</div>
      <div class="ns-sub">${pctYes}%</div>
    </div>
    <div class="news-stat disagree">
      <div class="ns-label">수신 거부</div>
      <div class="ns-value">${no}명</div>
      <div class="ns-sub">${pctNo}%</div>
    </div>
    <div class="news-stat total">
      <div class="ns-label">전체 응답</div>
      <div class="ns-value">${total}명</div>
      <div class="ns-sub">동의율 ${pctYes}%</div>
    </div>`;

  drawChart("news-chart", {
    type: "doughnut",
    data: {
      labels: ["수신 동의", "수신 거부"],
      datasets: [{
        data: [yes, no],
        backgroundColor: [PRIMARY, "#e3e1f5"],
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: "65%",
      plugins: {
        legend: { position: "bottom" },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const t = yes + no || 1;
              const pct = ((ctx.parsed / t) * 100).toFixed(1);
              return ` ${ctx.label}: ${ctx.parsed}명 (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

function renderWished(rows) {
  const list = $("#wished-list");
  list.innerHTML = "";
  if (!rows.length) { list.innerHTML = '<p class="card-hint">응답이 없습니다.</p>'; return; }
  const max = Math.max(...rows.map((r) => r.count));
  rows.forEach((r, idx) => {
    const pct = Math.max(6, (r.count / max) * 100);
    const row = document.createElement("div");
    row.className = "rank-row" + (idx < 3 ? ` top${idx + 1}` : "");
    row.innerHTML = `
      <div class="rank-num">${idx + 1}</div>
      <div><div class="rank-name">${r.course}</div></div>
      <div class="rank-bar"><span style="width:${pct}%"></span></div>
      <div class="rank-score">${r.count}</div>`;
    list.appendChild(row);
  });

  applyCollapse(list, 3);
}

// 희망 과정 자유입력(기타) 의견 목록 — 자유 텍스트라 textContent 로 안전하게 렌더
function renderWishedOther(rows) {
  const box = $("#wished-other-list");
  if (!box) return;
  box.innerHTML = "";
  if (!rows || !rows.length) {
    box.innerHTML = '<p class="card-hint">직접입력 의견이 없습니다.</p>';
    return;
  }
  rows.forEach((r) => {
    const item = document.createElement("div");
    item.className = "other-item";
    const txt = document.createElement("span");
    txt.className = "other-text";
    txt.textContent = r.text;
    item.appendChild(txt);
    if (r.count > 1) {
      const cnt = document.createElement("span");
      cnt.className = "other-count";
      cnt.textContent = "×" + r.count;
      item.appendChild(cnt);
    }
    box.appendChild(item);
  });
}

function drawChart(id, config) {
  const ctx = document.getElementById(id);
  if (!ctx) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(ctx, config);
}

/* ---------- 탭(설문) 전환 ---------- */
function switchSurvey(survey) {
  if (survey === currentSurvey || !surveyState[survey]) return;
  currentSurvey = survey;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.survey === survey));
  document.body.classList.toggle("theme-support", survey === "support"); // 사이드바 활성색도 탭 색과 맞춤
  $("#page-title").textContent = SURVEY_TITLES[survey];
  $("#dashboard").classList.add("hidden");
  $("#empty-state").classList.remove("hidden");
  $("#subtitle").textContent = "데이터를 불러오는 중…";
  $("#side-filename").textContent = "데이터 없음";
  loadStatusAndDashboard();
}

// /api/status 조회 후 데이터가 있으면 대시보드까지 로드(초기 로드/탭 전환 공용).
function loadStatusAndDashboard() {
  const survey = currentSurvey;
  fetch(`/api/status?survey=${survey}`)
    .then((r) => r.json())
    .then((s) => {
      if (survey !== currentSurvey) return;
      if (s.has_data) {
        applyStatus(s);
        loadDashboard(surveyState[survey].selectedCourses);
      }
    })
    .catch(() => {});
}

/* ---------- 이벤트 ---------- */
function init() {
  // 업로드 UI 제거(자동 모드). 파일 입력이 있으면만 바인딩(하위호환).
  const fi = $("#file-input");
  if (fi) fi.addEventListener("change", (e) => uploadFile(e.target.files[0]));
  const fi2 = $("#file-input-2");
  if (fi2) fi2.addEventListener("change", (e) => uploadFile(e.target.files[0]));

  // 사이드바 활성 표시
  document.querySelectorAll(".nav-item").forEach((a) => {
    a.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((x) => x.classList.remove("active"));
      a.classList.add("active");
    });
  });

  // 설문 탭(훈련비과정 / 지원비과정)
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.addEventListener("click", () => switchSurvey(b.dataset.survey));
  });

  initMultiselect();

  // 이미 수집된 데이터가 있으면 바로 로드
  loadStatusAndDashboard();

  // 자동 새로고침: 주기적으로 현재 탭의 status 를 확인해 version 이 바뀌면 조용히 다시 로드
  setInterval(checkForUpdates, REFRESH_MS);
}

// status 응답으로 강좌 목록/부제목을 갱신한다(기존 선택 유지).
function applyStatus(s) {
  populateCourses(s.courses, true, s.course_labels);
  $("#side-filename").textContent = s.filename;
  $("#subtitle").textContent = `${s.filename} · 응답 ${s.rows}건`;
}

// 새 응답 감지 시 화면을 조용히(오버레이 없이) 갱신한다(현재 보고 있는 탭 기준).
async function checkForUpdates() {
  const survey = currentSurvey;
  try {
    const s = await (await fetch(`/api/status?survey=${survey}`)).json();
    if (survey !== currentSurvey) return;
    if (!s.has_data) return;
    if (s.version === surveyState[survey].lastVersion) return;   // 변경 없음
    applyStatus(s);
    await loadDashboard(surveyState[survey].selectedCourses, true); // silent
    toast(`새 응답 반영됨 (총 ${s.rows}건)`);
  } catch (e) {
    /* 네트워크 일시 오류는 무시 */
  }
}

document.addEventListener("DOMContentLoaded", init);
