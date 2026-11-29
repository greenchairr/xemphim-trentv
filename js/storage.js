const KEY_SOURCE = "tv_cinema_source_v1";
const KEY_HISTORY = "tv_cinema_history_v1";
const KEY_SEARCHES = "tv_cinema_searches_v1";

export function loadSavedSource() {
  return localStorage.getItem(KEY_SOURCE) || "kkphim";
}

export function saveSource(sourceId) {
  localStorage.setItem(KEY_SOURCE, sourceId);
}

export function loadWatchHistory() {
  try {
    const raw = localStorage.getItem(KEY_HISTORY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function recordWatchHistory(entry) {
  const existing = loadWatchHistory().find(
    (item) => item.slug === entry.slug && item.sourceId === entry.sourceId
  );
  const list = loadWatchHistory().filter(
    (item) => !(item.slug === entry.slug && item.sourceId === entry.sourceId)
  );

  const sameEpisode = existing && existing.episodeIndex === entry.episodeIndex;
  list.unshift({
    ...existing,
    ...entry,
    currentTime: sameEpisode ? existing.currentTime || 0 : 0,
    duration: sameEpisode ? existing.duration || 0 : 0,
    updatedAt: Date.now(),
  });
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list.slice(0, 30)));
}

export function updatePlaybackProgress(slug, sourceId, episodeIndex, episodeName, currentTime, duration) {
  if (!slug || !Number.isFinite(currentTime) || currentTime < 3) return;
  const list = loadWatchHistory();
  const idx = list.findIndex((item) => item.slug === slug && item.sourceId === sourceId);
  if (idx === -1) return;

  list[idx] = {
    ...list[idx],
    episodeIndex,
    episodeName,
    currentTime: Math.floor(currentTime),
    duration: Number.isFinite(duration) ? Math.floor(duration) : list[idx].duration || 0,
    updatedAt: Date.now(),
  };
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list));
}

export function getMovieProgress(slug, sourceId) {
  return (
    loadWatchHistory().find(
      (item) => item.slug === slug && item.sourceId === sourceId
    ) || null
  );
}

export function clearWatchHistory() {
  localStorage.removeItem(KEY_HISTORY);
}

export function loadSearchHistory() {
  try {
    const raw = localStorage.getItem(KEY_SEARCHES);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addSearchHistory(keyword) {
  const clean = String(keyword || "").trim();
  if (!clean) return;
  const list = loadSearchHistory().filter(
    (q) => q.toLowerCase() !== clean.toLowerCase()
  );
  list.unshift(clean);
  localStorage.setItem(KEY_SEARCHES, JSON.stringify(list.slice(0, 6)));
}
