import { API_SOURCES } from "./sources.js";

const DEFAULT_TIMEOUT_MS = 6500;
const sourceHealth = new Map();

function isSourceInCooldown(sourceId) {
  const entry = sourceHealth.get(sourceId);
  if (!entry) return false;
  if (Date.now() > entry.cooldownUntil) {
    entry.failCount = 0;
    entry.cooldownUntil = 0;
    return false;
  }
  return true;
}

function recordSourceSuccess(sourceId) {
  sourceHealth.set(sourceId, { failCount: 0, cooldownUntil: 0 });
}

function recordSourceFailure(sourceId) {
  const prev = sourceHealth.get(sourceId) || { failCount: 0, cooldownUntil: 0 };
  const failCount = prev.failCount + 1;
  const cooldownUntil = failCount >= 2 ? Date.now() + 25000 : 0;
  sourceHealth.set(sourceId, { failCount, cooldownUntil });
}

async function fetchJsonWithTimeout(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("Nguồn phản hồi quá chậm (quá thời gian chờ)");
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function resolveImageUrl(url, imgBase) {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const clean = url.replace(/^\/+/, "");
  if (clean.startsWith("uploads/")) return `${imgBase}/${clean}`;
  return `${imgBase}/uploads/movies/${clean}`;
}

function normalizeMovieItem(item, source) {
  if (!item || typeof item !== "object") return null;
  const imgBase = item.appDomainCdnImage || source.imgBase;
  const rawType = String(item.type || "").toLowerCase();
  const episodeTotal = String(item.episode_total || "").toLowerCase();
  const statusText = String(item.episode_current || "").toLowerCase();

  let kind = "unknown";
  if (rawType.includes("single")) {
    kind = "single";
  } else if (rawType.includes("series") || rawType.includes("hoathinh") || rawType.includes("tvshows")) {
    kind = "series";
  } else if (episodeTotal === "1" || episodeTotal.includes("1 tập")) {
    kind = "single";
  } else if (statusText.includes("tập") || statusText.includes("full") || Number(episodeTotal) > 1) {
    kind = "series";
  }

  const categories = Array.isArray(item.category)
    ? item.category.map((c) => c && c.name).filter(Boolean).slice(0, 3)
    : [];

  const slug = String(item.slug || "").trim();
  const name = String(item.name || item.origin_name || "").trim();
  if (!slug && !name) return null;

  return {
    slug,
    name: name || "Không rõ tên",
    originName: item.origin_name || "",
    posterUrl: resolveImageUrl(item.poster_url || item.thumb_url || "", imgBase),
    year: item.year ? String(item.year) : "",
    quality: item.quality || "",
    lang: item.lang || "",
    episodeCurrent: item.episode_current || "",
    categories,
    kind,
  };
}

function buildListUrl(sourceId, page, filters) {
  const src = API_SOURCES[sourceId] || API_SOURCES.kkphim;
  const base = src.baseUrl;

  if (filters.genre) {
    return `${base}/v1/api/the-loai/${filters.genre}?page=${page}&limit=20`;
  }
  if (filters.country) {
    return `${base}/v1/api/quoc-gia/${filters.country}?page=${page}&limit=20`;
  }
  if (filters.year) {
    return `${base}/v1/api/nam-phat-hanh/${filters.year}?page=${page}&limit=20`;
  }
  if (filters.type && filters.type !== "all") {
    const slugMap = {
      single: "phim-le",
      series: "phim-bo",
      "hoat-hinh": "hoat-hinh",
    };
    const catSlug = slugMap[filters.type] || "phim-moi-cap-nhat";
    return `${base}/v1/api/danh-sach/${catSlug}?page=${page}&limit=20`;
  }

  if (sourceId === "ophim") {
    return `${base}/v1/api/danh-sach/phim-moi?page=${page}&limit=20`;
  }
  return `${base}/danh-sach/phim-moi-cap-nhat?page=${page}`;
}

function applyClientFilter(items, filters) {
  return items.filter((movie) => {
    if (filters.type === "single" && movie.kind === "series") {
      return false;
    }
    if (filters.type === "series" && movie.kind === "single") {
      return false;
    }
    if (filters.year && movie.year && movie.year !== String(filters.year)) {
      return false;
    }
    return true;
  });
}

function getFallbackOrder(primarySourceId) {
  const primary = API_SOURCES[primarySourceId] || API_SOURCES.kkphim;
  const order = [primary.id];
  const explicitFallbacks = Array.isArray(primary.fallbackIds) ? primary.fallbackIds : [];
  for (const id of explicitFallbacks) {
    if (API_SOURCES[id] && !order.includes(id)) order.push(id);
  }
  for (const id of Object.keys(API_SOURCES)) {
    if (!order.includes(id)) order.push(id);
  }
  return order;
}

async function fetchFromSingleSource(sourceId, page, filters) {
  const src = API_SOURCES[sourceId];
  const url = buildListUrl(sourceId, page, filters);
  const json = await fetchJsonWithTimeout(url);
  const dataObj = json && typeof json === "object" ? (json.data || json) : {};
  const rawItems = Array.isArray(dataObj.items) ? dataObj.items : [];
  const cdnImg = dataObj.APP_DOMAIN_CDN_IMAGE || src.imgBase;

  const normalized = rawItems
    .map((it) => normalizeMovieItem({ ...it, appDomainCdnImage: cdnImg }, src))
    .filter(Boolean);

  return applyClientFilter(normalized, filters);
}

export async function fetchMovies(sourceId, page = 1, filters = {}) {
  const candidates = getFallbackOrder(sourceId);
  let lastErr = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidateId = candidates[i];
    const isPrimary = i === 0;
    if (!isPrimary && isSourceInCooldown(candidateId)) {
      continue;
    }
    try {
      const items = await fetchFromSingleSource(candidateId, page, filters);
      recordSourceSuccess(candidateId);
      return {
        items,
        resolvedSourceId: candidateId,
        usedFallback: candidateId !== (API_SOURCES[sourceId]?.id || "kkphim"),
      };
    } catch (err) {
      recordSourceFailure(candidateId);
      lastErr = err;
    }
  }

  throw lastErr || new Error("Tất cả nguồn API hiện không phản hồi.");
}

export async function searchMovies(sourceId, keyword) {
  const q = encodeURIComponent(keyword.trim());
  const candidates = getFallbackOrder(sourceId);
  let lastErr = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidateId = candidates[i];
    if (i > 0 && isSourceInCooldown(candidateId)) continue;
    const src = API_SOURCES[candidateId];
    try {
      const url = `${src.baseUrl}/v1/api/tim-kiem?keyword=${q}&limit=25`;
      const json = await fetchJsonWithTimeout(url);
      const dataObj = json && typeof json === "object" ? (json.data || json) : {};
      const rawItems = Array.isArray(dataObj.items) ? dataObj.items : [];
      const cdnImg = dataObj.APP_DOMAIN_CDN_IMAGE || src.imgBase;
      const items = rawItems
        .map((it) => normalizeMovieItem({ ...it, appDomainCdnImage: cdnImg }, src))
        .filter(Boolean);
      recordSourceSuccess(candidateId);
      return {
        items,
        resolvedSourceId: candidateId,
        usedFallback: candidateId !== (API_SOURCES[sourceId]?.id || "kkphim"),
      };
    } catch (err) {
      recordSourceFailure(candidateId);
      lastErr = err;
    }
  }

  throw lastErr || new Error("Không thể tìm kiếm lúc này.");
}

function normalizeServers(episodesRaw) {
  if (!Array.isArray(episodesRaw)) return [];
  return episodesRaw
    .map((srv, idx) => {
      if (!srv || typeof srv !== "object") return null;
      const list = Array.isArray(srv.server_data) ? srv.server_data : [];
      const episodes = list
        .map((ep, epIdx) => {
          if (!ep || typeof ep !== "object") return null;
          const m3u8 = String(ep.link_m3u8 || "").trim();
          const embed = String(ep.link_embed || "").trim();
          if (!m3u8 && !embed) return null;
          return {
            name: ep.name || `Tập ${epIdx + 1}`,
            slug: ep.slug || `${epIdx + 1}`,
            m3u8,
            embed,
          };
        })
        .filter(Boolean);
      if (episodes.length === 0) return null;
      return {
        name: srv.server_name || `Server ${idx + 1}`,
        episodes,
      };
    })
    .filter(Boolean);
}

async function fetchDetailFromSingleSource(sourceId, slug) {
  const src = API_SOURCES[sourceId];
  const url = `${src.baseUrl}/phim/${encodeURIComponent(slug)}`;
  const json = await fetchJsonWithTimeout(url);
  const movie = json.movie || (json.data && json.data.item) || {};
  const episodesRaw = json.episodes || (json.data && json.data.item && json.data.item.episodes) || [];
  const servers = normalizeServers(episodesRaw);

  if (!movie.name && servers.length === 0) {
    throw new Error("Dữ liệu chi tiết phim không hợp lệ hoặc trống.");
  }

  const cleanDesc = String(movie.content || "Chưa có nội dung mô tả cho phim này.")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    slug: movie.slug || slug,
    name: movie.name || "Không rõ tên",
    originName: movie.origin_name || "",
    posterUrl: resolveImageUrl(movie.poster_url || movie.thumb_url || "", src.imgBase),
    year: movie.year ? String(movie.year) : "",
    quality: movie.quality || "",
    lang: movie.lang || "",
    description: cleanDesc,
    servers,
  };
}

export async function fetchMovieDetail(sourceId, slug, movieTitleHint = "") {
  const candidates = getFallbackOrder(sourceId);
  let lastErr = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidateId = candidates[i];
    if (i > 0 && isSourceInCooldown(candidateId)) continue;
    try {
      const detail = await fetchDetailFromSingleSource(candidateId, slug);
      recordSourceSuccess(candidateId);
      return {
        detail,
        resolvedSourceId: candidateId,
        usedFallback: candidateId !== (API_SOURCES[sourceId]?.id || "kkphim"),
      };
    } catch (err) {
      recordSourceFailure(candidateId);
      lastErr = err;
    }
  }

  if (movieTitleHint) {
    for (const candidateId of candidates.slice(1)) {
      const src = API_SOURCES[candidateId];
      try {
        const searchUrl = `${src.baseUrl}/v1/api/tim-kiem?keyword=${encodeURIComponent(movieTitleHint)}&limit=8`;
        const sJson = await fetchJsonWithTimeout(searchUrl, 4500);
        const sItems = (sJson.data && Array.isArray(sJson.data.items)) ? sJson.data.items : [];
        const matched = sItems.find((it) => it && it.slug) || sItems[0];
        if (matched && matched.slug) {
          const detail = await fetchDetailFromSingleSource(candidateId, matched.slug);
          return {
            detail,
            resolvedSourceId: candidateId,
            usedFallback: true,
          };
        }
      } catch {
        // bỏ qua fallback tên nếu lỗi
      }
    }
  }

  throw lastErr || new Error("Không tải được chi tiết phim từ các nguồn.");
}
