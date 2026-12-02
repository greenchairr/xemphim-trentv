import {
  API_SOURCES,
  GENRES,
  COUNTRIES,
  YEARS,
  QUICK_SEARCH_KEYWORDS,
} from "./sources.js";
import { fetchMovies, searchMovies, fetchMovieDetail } from "./api.js";
import {
  loadSavedSource,
  saveSource,
  loadWatchHistory,
  getMovieProgress,
  clearWatchHistory,
  loadSearchHistory,
  addSearchHistory,
} from "./storage.js";
import {
  normalizeTvKey,
  focusElement,
  moveSpatialFocus,
  getFocusableElements,
  pushFocus,
  popFocus,
  isPointerLockedByKeyboard,
  toggleFullscreenSafe,
  syncFullscreenButtons,
} from "./tv-nav.js";
import { TvPlayer } from "./player.js";

const state = {
  sourceId: loadSavedSource(),
  view: "catalog", // catalog | search | continue | source
  page: 1,
  filters: {
    type: "all",
    genre: "",
    country: "",
    year: "",
  },
  currentDetail: null,
  activeServerIdx: 0,
  spotlightTimer: null,
};

const shellEl = document.getElementById("app");
const sidebarEl = document.getElementById("sidebar");
const mainEl = document.getElementById("main-content");
const player = new TvPlayer();

function updateSourceBadges() {
  const src = API_SOURCES[state.sourceId] || API_SOURCES.kkphim;
  document.getElementById("active-source-badge").textContent = src.name;
  document.getElementById("search-source-badge").textContent = src.name;
}

function setSidebarCollapsed(collapsed) {
  shellEl.classList.toggle("sidebar-collapsed", collapsed);
}

function updateFilterTriggerLabels() {
  const genreObj = GENRES.find((g) => g.slug === state.filters.genre);
  const countryObj = COUNTRIES.find((c) => c.slug === state.filters.country);

  const genreBtn = document.getElementById("btn-filter-genre");
  const countryBtn = document.getElementById("btn-filter-country");
  const yearBtn = document.getElementById("btn-filter-year");

  document.getElementById("label-filter-genre").textContent = genreObj ? genreObj.name : "Tất cả";
  document.getElementById("label-filter-country").textContent = countryObj ? countryObj.name : "Tất cả";
  document.getElementById("label-filter-year").textContent = state.filters.year ? state.filters.year : "Tất cả";

  genreBtn.classList.toggle("has-value", Boolean(genreObj));
  countryBtn.classList.toggle("has-value", Boolean(countryObj));
  yearBtn.classList.toggle("has-value", Boolean(state.filters.year));
}

function updateSpotlight(movie) {
  clearTimeout(state.spotlightTimer);
  state.spotlightTimer = setTimeout(() => {
    const titleEl = document.getElementById("spotlight-title");
    const originEl = document.getElementById("spotlight-origin");
    const metaEl = document.getElementById("spotlight-meta");

    if (!movie) {
      titleEl.textContent = "Chọn một bộ phim để xem chi tiết";
      originEl.textContent = "";
      metaEl.textContent = "Dùng D-Pad hoặc con trỏ ảo để chọn phim, bấm OK để mở";
      return;
    }

    titleEl.textContent = movie.name;
    originEl.textContent = movie.originName && movie.originName !== movie.name ? `(${movie.originName})` : "";

    const parts = [
      movie.year ? `Năm ${movie.year}` : "",
      movie.quality || "",
      movie.lang || "",
      movie.episodeCurrent || "",
      ...(movie.categories || []),
    ].filter(Boolean);

    metaEl.textContent = parts.length > 0 ? parts.join(" • ") : "Bấm OK để xem thông tin chi tiết & chọn tập";
  }, 120);
}

function renderSkeletonGrid(container, count = 10) {
  container.innerHTML = "";
  for (let i = 0; i < count; i += 1) {
    const sk = document.createElement("div");
    sk.className = "skeleton-card";
    sk.innerHTML = `
      <div class="skeleton-poster"></div>
      <div class="skeleton-lines">
        <div class="skeleton-line"></div>
        <div class="skeleton-line short"></div>
      </div>
    `;
    container.appendChild(sk);
  }
}

function switchView(viewName, focusContent = true) {
  state.view = viewName;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${viewName}`).classList.add("active");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.nav === viewName);
  });

  if (viewName === "catalog") {
    loadCatalog(focusContent);
  } else if (viewName === "continue") {
    renderContinueView(focusContent);
  } else if (viewName === "source") {
    renderSourceView(focusContent);
  } else if (viewName === "search") {
    renderSearchHelpers();
    if (focusContent) {
      setSidebarCollapsed(true);
      focusElement(document.getElementById("search-input"));
    }
  }
}

function renderMovieGrid(container, movies, enableSpotlight = false) {
  container.innerHTML = "";
  if (!movies || movies.length === 0) {
    container.innerHTML = `<p class="hint-text">Không tìm thấy phim phù hợp với điều kiện hiện tại.</p>`;
    if (enableSpotlight) updateSpotlight(null);
    return;
  }

  movies.forEach((movie) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "tv-focusable movie-card";
    const badgeText = movie.episodeCurrent || movie.quality || "";

    card.innerHTML = `
      <div class="movie-poster-wrap">
        <img class="movie-poster" src="${movie.posterUrl}" alt="${movie.name}" loading="lazy" />
        ${badgeText ? `<span class="card-badge-top">${badgeText}</span>` : ""}
      </div>
      <div class="movie-info">
        <div class="movie-title">${movie.name}</div>
        <div class="movie-sub">
          <span>${movie.year || "Mới"}</span>
          <span>${movie.lang || movie.quality || ""}</span>
        </div>
      </div>
    `;

    if (enableSpotlight) {
      card.addEventListener("focus", () => updateSpotlight(movie));
    }
    card.addEventListener("click", () => openMovieDetail(movie.slug));
    container.appendChild(card);
  });

  if (enableSpotlight && movies[0]) {
    updateSpotlight(movies[0]);
  }
}

function syncPageIndicators() {
  document.getElementById("page-indicator-top").textContent = `Trang ${state.page}`;
  document.getElementById("page-indicator-bottom").textContent = `Trang ${state.page}`;
}

async function loadCatalog(focusFirstCard = true) {
  updateSourceBadges();
  updateFilterTriggerLabels();
  syncPageIndicators();

  const grid = document.getElementById("movie-grid");
  const banner = document.getElementById("status-banner");
  banner.classList.add("hidden");
  renderSkeletonGrid(grid, 10);

  try {
    const { items, usedFallback, resolvedSourceId } = await fetchMovies(state.sourceId, state.page, state.filters);
    if (usedFallback && API_SOURCES[resolvedSourceId]) {
      banner.classList.remove("hidden", "error");
      banner.textContent = `Nguồn đang chọn tạm lỗi/chậm, đã tự chuyển sang ${API_SOURCES[resolvedSourceId].name}.`;
    }
    renderMovieGrid(grid, items, true);

    if (focusFirstCard) {
      setSidebarCollapsed(true);
      const firstCard = grid.querySelector(".tv-focusable");
      if (firstCard) {
        focusElement(firstCard);
      } else {
        focusElement(document.getElementById("btn-reset-filter"));
      }
    }
  } catch (err) {
    grid.innerHTML = "";
    banner.classList.remove("hidden");
    banner.classList.add("error");
    banner.textContent = `Không tải được phim: ${err.message}. Bạn có thể chuyển sang nguồn dự phòng ở mục Nguồn API.`;
  }
}

/* MODAL CHỌN BỘ LỌC THÂN THIỆN REMOTE */
function openFilterModal(pickerType) {
  pushFocus();
  const modal = document.getElementById("filter-modal");
  const titleEl = document.getElementById("filter-modal-title");
  const gridEl = document.getElementById("filter-modal-grid");
  gridEl.innerHTML = "";

  let options = [];
  const currentVal = state.filters[pickerType] || "";

  if (pickerType === "genre") {
    titleEl.textContent = "Chọn thể loại phim";
    options = [{ slug: "", name: "Tất cả thể loại" }, ...GENRES];
  } else if (pickerType === "country") {
    titleEl.textContent = "Chọn quốc gia";
    options = [{ slug: "", name: "Tất cả quốc gia" }, ...COUNTRIES];
  } else if (pickerType === "year") {
    titleEl.textContent = "Chọn năm phát hành";
    options = [
      { slug: "", name: "Tất cả năm" },
      ...YEARS.map((y) => ({ slug: y, name: `Năm ${y}` })),
    ];
  }

  let selectedBtn = null;
  options.forEach((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isSelected = opt.slug === currentVal;
    btn.className = `tv-focusable filter-option-btn ${isSelected ? "selected" : ""}`;
    btn.innerHTML = `<span>${opt.name}</span><span>${isSelected ? "✓" : ""}</span>`;
    btn.addEventListener("click", () => {
      state.filters[pickerType] = opt.slug;
      state.page = 1;
      closeFilterModal();
      loadCatalog(false);
    });
    gridEl.appendChild(btn);
    if (isSelected) selectedBtn = btn;
  });

  modal.classList.remove("hidden");
  focusElement(selectedBtn || gridEl.querySelector(".tv-focusable"));
}

function closeFilterModal() {
  document.getElementById("filter-modal").classList.add("hidden");
  popFocus(mainEl);
}

/* MODAL CHI TIẾT PHIM */
async function openMovieDetail(slug) {
  pushFocus();
  const modal = document.getElementById("detail-modal");
  const resumeRow = document.getElementById("detail-resume-row");
  resumeRow.classList.add("hidden");

  modal.classList.remove("hidden");
  document.getElementById("detail-poster").src = "";
  document.getElementById("detail-title").textContent = "Đang tải thông tin phim...";
  document.getElementById("detail-origin-title").textContent = "";
  document.getElementById("detail-desc").textContent = "";
  document.getElementById("detail-tags").innerHTML = "";
  document.getElementById("detail-episodes").innerHTML = "";
  document.getElementById("detail-servers").innerHTML = "";

  try {
    const titleHint = document.getElementById("spotlight-title")?.textContent || "";
    const { detail, usedFallback, resolvedSourceId } = await fetchMovieDetail(state.sourceId, slug, titleHint);
    if (usedFallback && API_SOURCES[resolvedSourceId]) {
      player.showToast(`Tự lấy dữ liệu từ ${API_SOURCES[resolvedSourceId].name}`);
    }
    state.currentDetail = detail;
    state.activeServerIdx = 0;

    document.getElementById("detail-poster").src = detail.posterUrl;
    document.getElementById("detail-title").textContent = detail.name;
    document.getElementById("detail-origin-title").textContent =
      detail.originName && detail.originName !== detail.name ? detail.originName : "";
    document.getElementById("detail-desc").textContent = detail.description;
    document.getElementById("detail-tags").innerHTML = [
      detail.year ? `<span>Năm: ${detail.year}</span>` : "",
      detail.quality ? `<span>Chất lượng: ${detail.quality}</span>` : "",
      detail.lang ? `<span>Ngôn ngữ: ${detail.lang}</span>` : "",
    ]
      .filter(Boolean)
      .join(" • ");

    const saved = getMovieProgress(detail.slug, state.sourceId);
    const resumeBtn = document.getElementById("btn-detail-resume");
    if (saved && detail.servers?.[0]?.episodes?.[saved.episodeIndex]) {
      const mins = Math.floor((saved.currentTime || 0) / 60);
      const secs = String((saved.currentTime || 0) % 60).padStart(2, "0");
      const timeLabel = saved.currentTime > 10 ? ` (${mins}:${secs})` : "";
      resumeBtn.textContent = `▶ Tiếp tục ${saved.episodeName}${timeLabel}`;
      resumeRow.classList.remove("hidden");
      resumeBtn.onclick = () => {
        modal.classList.add("hidden");
        player.open({
          movie: detail,
          sourceId: state.sourceId,
          serverIndex: state.activeServerIdx,
          startIndex: saved.episodeIndex,
          resumeTime: saved.currentTime || 0,
          onClose: () => {
            modal.classList.remove("hidden");
            focusElement(resumeBtn);
          },
        });
      };
    }

    renderServersAndEpisodes();

    if (!resumeRow.classList.contains("hidden")) {
      focusElement(resumeBtn);
    } else {
      const firstEp = document.querySelector("#detail-episodes .tv-focusable");
      focusElement(firstEp || document.getElementById("btn-close-detail"));
    }
  } catch (err) {
    document.getElementById("detail-title").textContent = "Lỗi tải chi tiết phim";
    document.getElementById("detail-desc").textContent = err.message;
    focusElement(document.getElementById("btn-close-detail"));
  }
}

function closeMovieDetail() {
  document.getElementById("detail-modal").classList.add("hidden");
  popFocus(mainEl);
}

function renderServersAndEpisodes() {
  const detail = state.currentDetail;
  if (!detail) return;

  const srvContainer = document.getElementById("detail-servers");
  const epContainer = document.getElementById("detail-episodes");
  srvContainer.innerHTML = "";
  epContainer.innerHTML = "";

  detail.servers.forEach((srv, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tv-focusable chip ${idx === state.activeServerIdx ? "active" : ""}`;
    btn.textContent = srv.name;
    btn.addEventListener("click", () => {
      state.activeServerIdx = idx;
      renderServersAndEpisodes();
    });
    srvContainer.appendChild(btn);
  });

  const currentServer = detail.servers[state.activeServerIdx];
  const episodes = currentServer ? currentServer.episodes : [];
  const saved = getMovieProgress(detail.slug, state.sourceId);

  if (episodes.length === 0) {
    epContainer.innerHTML = `<p class="hint-text">Chưa có tập phim cho máy chủ này.</p>`;
    return;
  }

  episodes.forEach((ep, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isLastWatched = saved && saved.episodeIndex === idx;
    btn.className = `tv-focusable ep-btn ${isLastWatched ? "watched" : ""}`;
    btn.textContent = ep.name;
    btn.addEventListener("click", () => {
      document.getElementById("detail-modal").classList.add("hidden");
      player.open({
        movie: detail,
        sourceId: state.sourceId,
        serverIndex: state.activeServerIdx,
        startIndex: idx,
        onClose: () => {
          document.getElementById("detail-modal").classList.remove("hidden");
          focusElement(btn);
        },
      });
    });
    epContainer.appendChild(btn);
  });
}

function openSynopsisModal() {
  if (!state.currentDetail) return;
  pushFocus();
  const synModal = document.getElementById("synopsis-modal");
  document.getElementById("synopsis-title").textContent = state.currentDetail.name;
  document.getElementById("synopsis-body").textContent = state.currentDetail.description;
  synModal.classList.remove("hidden");
  const scrollBox = document.getElementById("synopsis-scroll");
  scrollBox.scrollTop = 0;
  focusElement(scrollBox);
}

function closeSynopsisModal() {
  document.getElementById("synopsis-modal").classList.add("hidden");
  popFocus(document.getElementById("detail-modal"));
}

/* TÌM KIẾM & GỢI Ý NHANH */
function renderSearchHelpers() {
  const recentBlock = document.getElementById("recent-searches-block");
  const recentList = document.getElementById("recent-searches-list");
  const quickList = document.getElementById("quick-search-list");

  const recents = loadSearchHistory();
  recentList.innerHTML = "";
  if (recents.length > 0) {
    recentBlock.classList.remove("hidden");
    recents.forEach((kw) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tv-focusable chip";
      btn.textContent = kw;
      btn.addEventListener("click", () => {
        document.getElementById("search-input").value = kw;
        executeSearch(kw);
      });
      recentList.appendChild(btn);
    });
  } else {
    recentBlock.classList.add("hidden");
  }

  quickList.innerHTML = "";
  QUICK_SEARCH_KEYWORDS.forEach((kw) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tv-focusable chip";
    btn.textContent = kw;
    btn.addEventListener("click", () => {
      document.getElementById("search-input").value = kw;
      executeSearch(kw);
    });
    quickList.appendChild(btn);
  });
}

async function executeSearch(keyword) {
  const q = String(keyword || "").trim();
  const banner = document.getElementById("search-status");
  const grid = document.getElementById("search-grid");
  if (!q) return;

  addSearchHistory(q);
  renderSearchHelpers();

  banner.classList.add("hidden");
  renderSkeletonGrid(grid, 10);
  setSidebarCollapsed(true);

  try {
    const { items: results, usedFallback, resolvedSourceId } = await searchMovies(state.sourceId, q);
    if (usedFallback && API_SOURCES[resolvedSourceId]) {
      banner.classList.remove("hidden", "error");
      banner.textContent = `Tìm kiếm qua nguồn dự phòng ${API_SOURCES[resolvedSourceId].name}.`;
    }
    renderMovieGrid(grid, results, false);
    const first = grid.querySelector(".tv-focusable");
    if (first) focusElement(first);
  } catch (err) {
    grid.innerHTML = "";
    banner.classList.remove("hidden");
    banner.classList.add("error");
    banner.textContent = `Lỗi tìm kiếm: ${err.message}`;
  }
}

/* XEM TIẾP */
function renderContinueView(focusFirst = true) {
  const grid = document.getElementById("continue-grid");
  const banner = document.getElementById("continue-status");
  const list = loadWatchHistory();

  if (list.length === 0) {
    banner.classList.remove("hidden");
    banner.classList.remove("error");
    banner.textContent = "Chưa có phim nào trong lịch sử xem tiếp.";
    grid.innerHTML = "";
    if (focusFirst) {
      focusElement(document.getElementById("btn-clear-history"));
    }
    return;
  }

  banner.classList.add("hidden");
  grid.innerHTML = "";
  list.forEach((item) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "tv-focusable movie-card";

    let pct = 0;
    let progressLabel = item.episodeName || "";
    if (item.duration > 0 && item.currentTime > 0) {
      pct = Math.min(100, Math.round((item.currentTime / item.duration) * 100));
      const remainMin = Math.max(1, Math.round((item.duration - item.currentTime) / 60));
      progressLabel = `${item.episodeName || ""} • Còn ${remainMin}p`;
    }

    card.innerHTML = `
      <div class="movie-poster-wrap">
        <img class="movie-poster" src="${item.posterUrl || ""}" alt="${item.name}" loading="lazy" />
        ${pct > 0 ? `<div class="card-progress-track"><div class="card-progress-fill" style="width:${pct}%"></div></div>` : ""}
      </div>
      <div class="movie-info">
        <div class="movie-title">${item.name}</div>
        <div class="movie-sub">
          <span>${progressLabel}</span>
          <span>${API_SOURCES[item.sourceId]?.name.split(" ")[0] || ""}</span>
        </div>
      </div>
    `;
    card.addEventListener("click", () => {
      if (item.sourceId && API_SOURCES[item.sourceId] && item.sourceId !== state.sourceId) {
        state.sourceId = item.sourceId;
        saveSource(item.sourceId);
        updateSourceBadges();
      }
      openMovieDetail(item.slug);
    });
    grid.appendChild(card);
  });

  if (focusFirst) {
    setSidebarCollapsed(true);
    const first = grid.querySelector(".tv-focusable");
    if (first) focusElement(first);
  }
}

/* NGUỒN API */
function renderSourceView(focusFirst = true) {
  const listEl = document.getElementById("source-list");
  listEl.innerHTML = "";
  let activeCard = null;

  Object.values(API_SOURCES).forEach((src) => {
    const card = document.createElement("button");
    card.type = "button";
    const isSelected = src.id === state.sourceId;
    card.className = `tv-focusable source-card ${isSelected ? "selected" : ""}`;
    card.innerHTML = `
      <h3>${src.name} ${isSelected ? "✓ Đang dùng" : ""}</h3>
      <p>${src.description}</p>
    `;
    card.addEventListener("click", () => {
      state.sourceId = src.id;
      state.page = 1;
      saveSource(src.id);
      updateSourceBadges();
      renderSourceView(true);
    });
    listEl.appendChild(card);
    if (isSelected) activeCard = card;
  });

  if (focusFirst && activeCard) {
    setSidebarCollapsed(true);
    focusElement(activeCard);
  }
}

/* HỖ TRỢ CON TRỎ ẢO (REMOTE ĐỜI CŨ) + TỰ ĐỘNG CUỘN MÉP MÀN HÌNH */
function getActiveScrollTarget() {
  if (player.isOpen) return null;

  const synModal = document.getElementById("synopsis-modal");
  if (!synModal.classList.contains("hidden")) {
    return document.getElementById("synopsis-scroll");
  }
  const filterModal = document.getElementById("filter-modal");
  if (!filterModal.classList.contains("hidden")) {
    return filterModal.querySelector(".modal-card");
  }
  const detailModal = document.getElementById("detail-modal");
  if (!detailModal.classList.contains("hidden")) {
    return detailModal.querySelector(".modal-card");
  }
  return document.scrollingElement || document.documentElement;
}

function bindVirtualPointerSupport() {
  let lastX = -1;
  let lastY = -1;
  let edgeSpeed = 0;
  let rafId = null;

  const stopEdgeScroll = () => {
    edgeSpeed = 0;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const runEdgeScroll = () => {
    if (edgeSpeed === 0 || isPointerLockedByKeyboard() || player.isOpen) {
      stopEdgeScroll();
      return;
    }
    const target = getActiveScrollTarget();
    if (!target) {
      stopEdgeScroll();
      return;
    }

    const canScrollUp = target.scrollTop > 0;
    const canScrollDown = target.scrollTop + target.clientHeight < target.scrollHeight - 2;

    if ((edgeSpeed < 0 && canScrollUp) || (edgeSpeed > 0 && canScrollDown)) {
      target.scrollTop += edgeSpeed;
      rafId = requestAnimationFrame(runEdgeScroll);
    } else {
      stopEdgeScroll();
    }
  };

  // Khi con trỏ ảo di chuyển thực sự -> đồng bộ Focus & tính tự cuộn mép màn hình
  document.addEventListener("pointermove", (e) => {
    if (isPointerLockedByKeyboard()) {
      stopEdgeScroll();
      return;
    }

    const dist = lastX < 0 ? 999 : Math.hypot(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
    if (dist < 4) return;

    // 1. Tự mở/thu Sidebar khi rê con trỏ ảo qua khu vực Sidebar
    if (!player.isOpen && sidebarEl.contains(e.target)) {
      setSidebarCollapsed(false);
    } else if (!player.isOpen && mainEl.contains(e.target)) {
      setSidebarCollapsed(true);
    }

    // 2. Đồng bộ .tv-focused theo phần tử dưới con trỏ (không tự cuộn gây nhảy)
    const focusable = e.target.closest(".tv-focusable");
    if (focusable && focusable !== document.activeElement && !focusable.disabled) {
      // Tránh cướp focus khi người dùng đang gõ ô tìm kiếm
      if (document.activeElement !== document.getElementById("search-input")) {
        focusElement(focusable, true);
      }
    }

    // 3. Tự cuộn mượt khi đẩy con trỏ ảo sát mép trên (8%) hoặc mép dưới (10%)
    if (player.isOpen) {
      stopEdgeScroll();
      return;
    }

    const vh = window.innerHeight || 720;
    const topZone = vh * 0.08;
    const bottomZone = vh * 0.90;

    if (e.clientY < topZone) {
      const intensity = (topZone - e.clientY) / topZone;
      edgeSpeed = -Math.max(4, Math.round(intensity * 12));
      if (!rafId) rafId = requestAnimationFrame(runEdgeScroll);
    } else if (e.clientY > bottomZone) {
      const intensity = (e.clientY - bottomZone) / (vh - bottomZone);
      edgeSpeed = Math.max(4, Math.round(intensity * 12));
      if (!rafId) rafId = requestAnimationFrame(runEdgeScroll);
    } else {
      stopEdgeScroll();
    }
  });

  document.addEventListener("mouseleave", stopEdgeScroll);
  window.addEventListener("blur", stopEdgeScroll);
}

function bindControls() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.nav, true);
    });
  });

  document.querySelectorAll('[data-action="toggle-fullscreen"]').forEach((btn) => {
    btn.addEventListener("click", async () => {
      await toggleFullscreenSafe();
      syncFullscreenButtons();
    });
  });

  document.addEventListener("fullscreenchange", syncFullscreenButtons);
  document.addEventListener("webkitfullscreenchange", syncFullscreenButtons);

  document.querySelectorAll('[data-action="next-page"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page += 1;
      loadCatalog(true);
    });
  });

  document.querySelectorAll('[data-action="prev-page"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.page > 1) {
        state.page -= 1;
        loadCatalog(true);
      }
    });
  });

  document.querySelectorAll('.chip[data-filter-type="type"]').forEach((chip) => {
    chip.addEventListener("click", () => {
      state.filters.type = chip.dataset.filterVal;
      state.page = 1;
      document
        .querySelectorAll('.chip[data-filter-type="type"]')
        .forEach((c) => c.classList.toggle("active", c === chip));
      loadCatalog(false);
    });
  });

  document.querySelectorAll(".filter-trigger").forEach((btn) => {
    btn.addEventListener("click", () => openFilterModal(btn.dataset.picker));
  });

  document.getElementById("btn-reset-filter").addEventListener("click", () => {
    state.filters = { type: "all", genre: "", country: "", year: "" };
    state.page = 1;
    document
      .querySelectorAll('.chip[data-filter-type="type"]')
      .forEach((c) => c.classList.toggle("active", c.dataset.filterVal === "all"));
    loadCatalog(false);
  });

  document.getElementById("btn-search-go").addEventListener("click", () => {
    executeSearch(document.getElementById("search-input").value);
  });

  document.getElementById("search-input").addEventListener("keydown", (e) => {
    if (normalizeTvKey(e) === "Enter") {
      e.preventDefault();
      executeSearch(document.getElementById("search-input").value);
    }
  });

  document.getElementById("btn-search-clear").addEventListener("click", () => {
    const input = document.getElementById("search-input");
    input.value = "";
    document.getElementById("search-grid").innerHTML = "";
    document.getElementById("search-status").classList.add("hidden");
    focusElement(input);
  });

  document.getElementById("btn-clear-history").addEventListener("click", () => {
    clearWatchHistory();
    renderContinueView(true);
  });

  document.getElementById("btn-close-filter").addEventListener("click", closeFilterModal);
  document.getElementById("detail-desc-box").addEventListener("click", openSynopsisModal);
  document.getElementById("btn-close-synopsis").addEventListener("click", closeSynopsisModal);
  document.getElementById("btn-close-detail").addEventListener("click", closeMovieDetail);

  // Neo focus nhẹ khi focus bị rơi về document.body (giúp giữ chế độ D-Pad trên LG/Samsung)
  document.addEventListener("focusout", () => {
    setTimeout(() => {
      if (player.isOpen) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const activeScope = !document.getElementById("synopsis-modal").classList.contains("hidden")
        ? document.getElementById("synopsis-modal")
        : !document.getElementById("filter-modal").classList.contains("hidden")
          ? document.getElementById("filter-modal")
          : !document.getElementById("detail-modal").classList.contains("hidden")
            ? document.getElementById("detail-modal")
            : mainEl;
      if (isPointerLockedByKeyboard()) {
        const fallback = getFocusableElements(activeScope)[0];
        if (fallback) focusElement(fallback, true);
      }
    }, 60);
  });
}

function bindRemoteKeys() {
  document.addEventListener("keydown", (e) => {
    if (player.handleKeyDown(e)) return;

    const key = normalizeTvKey(e);

    const synModal = document.getElementById("synopsis-modal");
    if (!synModal.classList.contains("hidden")) {
      const scrollBox = document.getElementById("synopsis-scroll");
      if (key === "ArrowDown") {
        e.preventDefault();
        scrollBox.scrollTop += 140;
        return;
      }
      if (key === "ArrowUp") {
        e.preventDefault();
        scrollBox.scrollTop -= 140;
        return;
      }
      if (key === "Back") {
        e.preventDefault();
        closeSynopsisModal();
        return;
      }
      return;
    }

    const filterModal = document.getElementById("filter-modal");
    if (!filterModal.classList.contains("hidden")) {
      if (key === "Back") {
        e.preventDefault();
        closeFilterModal();
        return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
        e.preventDefault();
        moveSpatialFocus(key, filterModal);
      }
      return;
    }

    const detailModal = document.getElementById("detail-modal");
    if (!detailModal.classList.contains("hidden")) {
      if (key === "Back") {
        e.preventDefault();
        closeMovieDetail();
        return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
        e.preventDefault();
        moveSpatialFocus(key, detailModal);
      }
      return;
    }

    if (key === "Back") {
      if (!sidebarEl.contains(document.activeElement)) {
        e.preventDefault();
        setSidebarCollapsed(false);
        const activeNav = sidebarEl.querySelector(".nav-item.active") || sidebarEl.querySelector(".nav-item");
        if (activeNav) focusElement(activeNav);
      }
      return;
    }

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
      const active = document.activeElement;
      const inSidebar = sidebarEl.contains(active);

      if (inSidebar) {
        if (key === "ArrowRight") {
          e.preventDefault();
          setSidebarCollapsed(true);
          const target = getFocusableElements(mainEl)[0];
          if (target) focusElement(target);
        } else if (key === "ArrowUp" || key === "ArrowDown") {
          e.preventDefault();
          moveSpatialFocus(key, sidebarEl);
        }
        return;
      }

      e.preventDefault();
      const moved = moveSpatialFocus(key, mainEl);

      if (!moved && key === "ArrowLeft") {
        setSidebarCollapsed(false);
        const activeNav = sidebarEl.querySelector(".nav-item.active") || sidebarEl.querySelector(".nav-item");
        if (activeNav) focusElement(activeNav);
      }
    }
  });
}

updateSourceBadges();
syncFullscreenButtons();
bindControls();
bindVirtualPointerSupport();
bindRemoteKeys();
loadCatalog(true);
