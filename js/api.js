import { API_SOURCES } from "./sources.js";

function resolveImageUrl(url, imgBase) {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const clean = url.replace(/^\/+/, "");
  if (clean.startsWith("uploads/")) return `${imgBase}/${clean}`;
  return `${imgBase}/uploads/movies/${clean}`;
}

function normalizeMovieItem(item, source) {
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
    ? item.category.map((c) => c.name).filter(Boolean).slice(0, 3)
    : [];

  return {
    slug: item.slug || "",
    name: item.name || item.origin_name || "Không rõ tên",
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

export async function fetchMovies(sourceId, page = 1, filters = {}) {
  const src = API_SOURCES[sourceId] || API_SOURCES.kkphim;
  const url = buildListUrl(sourceId, page, filters);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Lỗi tải danh sách (${res.status})`);
  }
  const json = await res.json();
  const dataObj = json.data || json;
  const rawItems = Array.isArray(dataObj.items) ? dataObj.items : [];
  const cdnImg = dataObj.APP_DOMAIN_CDN_IMAGE || src.imgBase;

  const normalized = rawItems.map((it) =>
    normalizeMovieItem({ ...it, appDomainCdnImage: cdnImg }, src)
  );

  return applyClientFilter(normalized, filters);
}

export async function searchMovies(sourceId, keyword) {
  const src = API_SOURCES[sourceId] || API_SOURCES.kkphim;
  const q = encodeURIComponent(keyword.trim());
  const url = `${src.baseUrl}/v1/api/tim-kiem?keyword=${q}&limit=25`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Lỗi tìm kiếm (${res.status})`);
  }
  const json = await res.json();
  const dataObj = json.data || json;
  const rawItems = Array.isArray(dataObj.items) ? dataObj.items : [];
  const cdnImg = dataObj.APP_DOMAIN_CDN_IMAGE || src.imgBase;

  return rawItems.map((it) =>
    normalizeMovieItem({ ...it, appDomainCdnImage: cdnImg }, src)
  );
}

export async function fetchMovieDetail(sourceId, slug) {
  const src = API_SOURCES[sourceId] || API_SOURCES.kkphim;
  const url = `${src.baseUrl}/phim/${encodeURIComponent(slug)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Không tải được chi tiết phim (${res.status})`);
  }
  const json = await res.json();
  const movie = json.movie || (json.data && json.data.item) || {};
  const episodesRaw = json.episodes || (json.data && json.data.item && json.data.item.episodes) || [];

  const servers = episodesRaw.map((srv, idx) => ({
    name: srv.server_name || `Server ${idx + 1}`,
    episodes: (srv.server_data || []).map((ep, epIdx) => ({
      name: ep.name || `Tập ${epIdx + 1}`,
      slug: ep.slug || `${epIdx + 1}`,
      m3u8: ep.link_m3u8 || "",
      embed: ep.link_embed || "",
    })),
  }));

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
