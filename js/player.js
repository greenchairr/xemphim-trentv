import {
  recordWatchHistory,
  updatePlaybackProgress,
  getMovieProgress,
} from "./storage.js";
import {
  normalizeTvKey,
  focusElement,
  moveSpatialFocus,
  pushFocus,
  popFocus,
  isFullscreenActive,
  enterFullscreenSafe,
  exitFullscreenSafe,
  toggleFullscreenSafe,
  syncFullscreenButtons,
} from "./tv-nav.js";

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export class TvPlayer {
  constructor() {
    this.overlay = document.getElementById("player-overlay");
    this.osd = document.getElementById("player-osd");
    this.video = document.getElementById("video-element");
    this.iframe = document.getElementById("embed-iframe");
    this.osdTitle = document.getElementById("osd-movie-title");
    this.osdEpLabel = document.getElementById("osd-episode-label");
    this.osdClock = document.getElementById("osd-clock");
    this.osdEpStrip = document.getElementById("osd-ep-strip");
    this.osdServerStrip = document.getElementById("osd-server-strip");

    this.progressWrap = document.getElementById("osd-progress-wrap");
    this.progressFill = document.getElementById("osd-progress-fill");
    this.progressBuffered = document.getElementById("osd-progress-buffered");
    this.timeCurrentEl = document.getElementById("osd-time-current");
    this.timeTotalEl = document.getElementById("osd-time-total");
    this.playPauseBtn = document.getElementById("osd-playpause");

    this.toastEl = document.getElementById("player-toast");
    this.errorBox = document.getElementById("player-error-box");
    this.nextPrompt = document.getElementById("player-next-prompt");
    this.nextPromptTitle = document.getElementById("next-prompt-title");

    this.hls = null;
    this.hideTimer = null;
    this.toastTimer = null;
    this.clockTimer = null;
    this.stallTimer = null;
    this.saveTick = 0;

    this.movie = null;
    this.sourceId = "kkphim";
    this.serverIndex = 0;
    this.episodes = [];
    this.epIndex = 0;
    this.pendingSeekTime = 0;
    this.nextPromptDismissed = false;
    this.fullscreenEnteredByPlayer = false;
    this.isOpen = false;
    this.onCloseCallback = null;

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById("osd-back").addEventListener("click", () => this.close());
    document.getElementById("osd-fullscreen").addEventListener("click", async () => {
      await toggleFullscreenSafe();
      syncFullscreenButtons();
      this.showOsd(false);
    });

    document.getElementById("osd-rewind-30").addEventListener("click", () => this.seekBy(-30));
    document.getElementById("osd-rewind").addEventListener("click", () => this.seekBy(-15));
    document.getElementById("osd-forward").addEventListener("click", () => this.seekBy(15));
    document.getElementById("osd-forward-30").addEventListener("click", () => this.seekBy(30));
    this.playPauseBtn.addEventListener("click", () => this.togglePlayPause());

    document.getElementById("osd-prev-ep").addEventListener("click", () => {
      if (this.epIndex > 0) this.playEpisode(this.epIndex - 1, 0);
    });
    document.getElementById("osd-next-ep").addEventListener("click", () => {
      if (this.epIndex < this.episodes.length - 1) this.playEpisode(this.epIndex + 1, 0);
    });

    this.progressWrap.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.video.classList.contains("hidden") || !Number.isFinite(this.video.duration)) return;
      const rect = this.progressWrap.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const target = ratio * this.video.duration;
      this.video.currentTime = target;
      this._updateTimelineUI();
      this.showToast(`Nhảy tới ${formatTime(target)}`);
      this.showOsd(false);
    });

    this.overlay.addEventListener("click", (e) => {
      if (!this.isOpen) return;
      if (
        e.target.closest(
          "button, .tv-focusable, .osd-top, .osd-bottom, .player-error-box, .player-next-prompt"
        )
      ) {
        return;
      }
      if (this.overlay.classList.contains("osd-hidden")) {
        this.showOsd(true);
      } else {
        this.hideOsdNow();
      }
    });

    document.getElementById("btn-player-retry").addEventListener("click", () => {
      this.playEpisode(this.epIndex, this.video.currentTime || 0);
    });
    document.getElementById("btn-player-switch-srv").addEventListener("click", () => {
      const servers = this.movie?.servers || [];
      if (servers.length > 1) {
        const nextSrv = (this.serverIndex + 1) % servers.length;
        this.switchServer(nextSrv);
      } else {
        this.showToast("Phim này chỉ có 1 máy chủ");
      }
    });
    document.getElementById("btn-player-err-back").addEventListener("click", () => this.close());

    document.getElementById("btn-auto-next-now").addEventListener("click", () => {
      if (this.epIndex < this.episodes.length - 1) {
        this.playEpisode(this.epIndex + 1, 0);
      }
    });
    document.getElementById("btn-auto-next-cancel").addEventListener("click", () => {
      this.nextPromptDismissed = true;
      this.nextPrompt.classList.add("hidden");
      focusElement(this.playPauseBtn);
    });

    this.video.addEventListener("play", () => {
      this.playPauseBtn.textContent = "⏸ Tạm dừng";
      clearTimeout(this.stallTimer);
    });
    this.video.addEventListener("pause", () => {
      this.playPauseBtn.textContent = "▶ Tiếp tục";
    });
    this.video.addEventListener("loadedmetadata", () => {
      clearTimeout(this.stallTimer);
      if (this.pendingSeekTime > 5 && this.video.duration > this.pendingSeekTime + 15) {
        this.video.currentTime = this.pendingSeekTime;
        this.showToast(`Tiếp tục từ ${formatTime(this.pendingSeekTime)}`);
      }
      this.pendingSeekTime = 0;
      this._updateTimelineUI();
    });
    this.video.addEventListener("canplay", () => {
      clearTimeout(this.stallTimer);
    });
    this.video.addEventListener("timeupdate", () => this._onTimeUpdate());
    this.video.addEventListener("ended", () => {
      if (this.epIndex < this.episodes.length - 1) {
        this.playEpisode(this.epIndex + 1, 0);
      } else {
        this.showOsd(true);
      }
    });
    this.video.addEventListener("error", () => {
      clearTimeout(this.stallTimer);
      if (!this.isOpen || this.video.classList.contains("hidden")) return;
      const ep = this.episodes[this.epIndex];
      if (ep && ep.embed && this.video.dataset.usingM3u8 === "1") {
        this.video.dataset.usingM3u8 = "0";
        this.showToast("Luồng M3U8 lỗi, tự chuyển sang Embed...");
        this._playEmbed(ep.embed);
        return;
      }
      this._showStreamError("Trình duyệt TV không thể giải mã luồng video này.");
    });

    this.overlay.addEventListener("mousemove", () => {
      if (this.isOpen) this.showOsd(false);
    });
  }

  open({ movie, sourceId, serverIndex = 0, startIndex = 0, resumeTime = 0, onClose }) {
    pushFocus();
    this.movie = movie;
    this.sourceId = sourceId;
    this.serverIndex = serverIndex;
    this.episodes = movie.servers?.[serverIndex]?.episodes || [];
    this.onCloseCallback = onClose || null;
    this.isOpen = true;

    const wasAlreadyFullscreen = isFullscreenActive();
    if (!wasAlreadyFullscreen) {
      enterFullscreenSafe().then((ok) => {
        this.fullscreenEnteredByPlayer = Boolean(ok);
        syncFullscreenButtons();
      });
    } else {
      this.fullscreenEnteredByPlayer = false;
      syncFullscreenButtons();
    }

    let initialSeek = resumeTime;
    if (!initialSeek) {
      const saved = getMovieProgress(movie.slug, sourceId);
      if (saved && saved.episodeIndex === startIndex && saved.currentTime > 10) {
        const notFinished = !saved.duration || saved.currentTime < saved.duration * 0.94;
        if (notFinished) initialSeek = saved.currentTime;
      }
    }

    this.overlay.classList.remove("hidden");
    this.errorBox.classList.add("hidden");
    this.nextPrompt.classList.add("hidden");
    this.osdTitle.textContent = movie.name;

    this._renderServerStrip();
    this._renderEpisodeStrip();
    this._startClock();
    this.playEpisode(startIndex, initialSeek);
    this.showOsd(true);
  }

  close() {
    this._flushProgress();
    this.isOpen = false;
    clearTimeout(this.hideTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.stallTimer);
    clearInterval(this.clockTimer);
    this._destroyHls();

    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.iframe.src = "about:blank";

    this.overlay.classList.add("hidden");
    this.errorBox.classList.add("hidden");
    this.nextPrompt.classList.add("hidden");

    if (this.fullscreenEnteredByPlayer) {
      this.fullscreenEnteredByPlayer = false;
      exitFullscreenSafe().then(() => syncFullscreenButtons());
    }

    if (typeof this.onCloseCallback === "function") {
      this.onCloseCallback();
    } else {
      popFocus();
    }
  }

  _startClock() {
    const tick = () => {
      const now = new Date();
      this.osdClock.textContent = now.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      });
    };
    tick();
    clearInterval(this.clockTimer);
    this.clockTimer = setInterval(tick, 15000);
  }

  _destroyHls() {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  _renderServerStrip() {
    this.osdServerStrip.innerHTML = "";
    const servers = this.movie?.servers || [];
    if (servers.length <= 1) return;

    servers.forEach((srv, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tv-focusable chip ${idx === this.serverIndex ? "active" : ""}`;
      btn.textContent = srv.name;
      btn.addEventListener("click", () => this.switchServer(idx));
      this.osdServerStrip.appendChild(btn);
    });
  }

  switchServer(newServerIdx) {
    const servers = this.movie?.servers || [];
    if (!servers[newServerIdx]) return;
    const keepTime = Number.isFinite(this.video.currentTime) ? this.video.currentTime : 0;
    this.serverIndex = newServerIdx;
    this.episodes = servers[newServerIdx].episodes || [];
    const targetEp = Math.min(this.epIndex, Math.max(0, this.episodes.length - 1));

    this._renderServerStrip();
    this._renderEpisodeStrip();
    this.showToast(`Đã chuyển sang ${servers[newServerIdx].name}`);
    this.playEpisode(targetEp, keepTime);
  }

  _renderEpisodeStrip() {
    this.osdEpStrip.innerHTML = "";
    this.episodes.forEach((ep, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tv-focusable ep-btn";
      btn.textContent = ep.name;
      btn.dataset.epIdx = String(idx);
      btn.addEventListener("click", () => this.playEpisode(idx, 0));
      this.osdEpStrip.appendChild(btn);
    });
  }

  _armStallFallback(ep) {
    clearTimeout(this.stallTimer);
    if (!ep || !ep.embed) return;
    this.stallTimer = setTimeout(() => {
      if (!this.isOpen || this.video.classList.contains("hidden")) return;
      if (this.video.readyState >= 2) return;
      this.showToast("Luồng M3U8 tải chậm, chuyển sang Embed...");
      this._playEmbed(ep.embed);
    }, 9000);
  }

  playEpisode(index, seekTime = 0) {
    if (!this.episodes[index]) return;
    this._flushProgress();

    this.epIndex = index;
    this.pendingSeekTime = seekTime;
    this.nextPromptDismissed = false;
    this.nextPrompt.classList.add("hidden");
    this.errorBox.classList.add("hidden");

    const ep = this.episodes[index];
    const srvName = this.movie?.servers?.[this.serverIndex]?.name || "";
    this.osdEpLabel.textContent = srvName
      ? `${ep.name} • ${srvName}`
      : `Đang phát: ${ep.name}`;

    this.osdEpStrip.querySelectorAll(".ep-btn").forEach((b, i) => {
      b.classList.toggle("watched", i === index);
    });

    recordWatchHistory({
      slug: this.movie.slug,
      sourceId: this.sourceId,
      name: this.movie.name,
      posterUrl: this.movie.posterUrl,
      year: this.movie.year,
      episodeName: ep.name,
      episodeIndex: index,
    });

    this._destroyHls();
    this.video.dataset.usingM3u8 = "0";

    if (ep.m3u8) {
      this.video.dataset.usingM3u8 = "1";
      this.iframe.classList.add("hidden");
      this.iframe.src = "about:blank";
      this.video.classList.remove("hidden");
      this._armStallFallback(ep);

      if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
        this.video.src = ep.m3u8;
        this.video.play().catch(() => {});
      } else if (window.Hls && window.Hls.isSupported()) {
        this.hls = new window.Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        let netRetry = 0;
        let mediaRetry = 0;
        this.hls.loadSource(ep.m3u8);
        this.hls.attachMedia(this.video);
        this.hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          clearTimeout(this.stallTimer);
          this.video.play().catch(() => {});
        });
        this.hls.on(window.Hls.Events.ERROR, (_, data) => {
          if (!data || !data.fatal) return;
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && netRetry < 2) {
            netRetry += 1;
            this.hls.startLoad();
          } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && mediaRetry < 2) {
            mediaRetry += 1;
            this.hls.recoverMediaError();
          } else {
            clearTimeout(this.stallTimer);
            if (ep.embed) {
              this.showToast("Luồng HLS lỗi, chuyển sang Embed...");
              this._playEmbed(ep.embed);
            } else {
              this._showStreamError("Luồng HLS gặp sự cố không thể khôi phục.");
            }
          }
        });
      } else if (ep.embed) {
        clearTimeout(this.stallTimer);
        this._playEmbed(ep.embed);
      } else {
        clearTimeout(this.stallTimer);
        this._showStreamError("Trình duyệt TV không hỗ trợ định dạng phát này.");
      }
    } else if (ep.embed) {
      this._playEmbed(ep.embed);
    } else {
      this._showStreamError("Tập phim này chưa có đường dẫn phát hợp lệ.");
    }

    this.showOsd(true);
  }

  _playEmbed(embedUrl) {
    clearTimeout(this.stallTimer);
    this._destroyHls();
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.classList.add("hidden");
    this.iframe.classList.remove("hidden");
    this.iframe.src = embedUrl || "about:blank";
  }

  _showStreamError(msg) {
    clearTimeout(this.stallTimer);
    document.getElementById("player-error-msg").textContent = msg;
    this.errorBox.classList.remove("hidden");
    focusElement(document.getElementById("btn-player-switch-srv"));
  }

  _onTimeUpdate() {
    this._updateTimelineUI();

    const now = Date.now();
    if (now - this.saveTick > 5000) {
      this.saveTick = now;
      this._flushProgress();
    }

    const dur = this.video.duration;
    const cur = this.video.currentTime;
    if (
      !this.nextPromptDismissed &&
      Number.isFinite(dur) &&
      dur > 60 &&
      dur - cur <= 25 &&
      this.epIndex < this.episodes.length - 1
    ) {
      const nextEp = this.episodes[this.epIndex + 1];
      this.nextPromptTitle.textContent = `Tiếp theo: ${nextEp.name}`;
      if (this.nextPrompt.classList.contains("hidden")) {
        this.nextPrompt.classList.remove("hidden");
        focusElement(document.getElementById("btn-auto-next-now"));
      }
    }
  }

  _updateTimelineUI() {
    const dur = this.video.duration;
    const cur = this.video.currentTime;
    this.timeCurrentEl.textContent = formatTime(cur);
    this.timeTotalEl.textContent = formatTime(dur);

    if (Number.isFinite(dur) && dur > 0) {
      const pct = Math.min(100, Math.max(0, (cur / dur) * 100));
      this.progressFill.style.width = `${pct}%`;

      if (this.video.buffered.length > 0) {
        const end = this.video.buffered.end(this.video.buffered.length - 1);
        const bufPct = Math.min(100, Math.max(0, (end / dur) * 100));
        this.progressBuffered.style.width = `${bufPct}%`;
      }
    } else {
      this.progressFill.style.width = "0%";
      this.progressBuffered.style.width = "0%";
    }
  }

  _flushProgress() {
    if (!this.movie || this.video.classList.contains("hidden")) return;
    const ep = this.episodes[this.epIndex];
    if (!ep) return;
    updatePlaybackProgress(
      this.movie.slug,
      this.sourceId,
      this.epIndex,
      ep.name,
      this.video.currentTime,
      this.video.duration
    );
  }

  seekBy(seconds) {
    if (!this.video.classList.contains("hidden") && Number.isFinite(this.video.currentTime)) {
      const maxDur = Number.isFinite(this.video.duration) ? this.video.duration : Infinity;
      const target = Math.min(maxDur, Math.max(0, this.video.currentTime + seconds));
      this.video.currentTime = target;
      this._updateTimelineUI();
      const arrow = seconds > 0 ? "⏩ +" : "⏪ ";
      this.showToast(`${arrow}${seconds}s • ${formatTime(target)}`);
    }
  }

  togglePlayPause() {
    if (this.video.classList.contains("hidden")) return;
    if (this.video.paused) {
      this.video.play().catch(() => {});
      this.showToast("▶ Tiếp tục phát");
    } else {
      this.video.pause();
      this.showToast("⏸ Đã tạm dừng");
    }
    this.showOsd(false);
  }

  showToast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove("hidden");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.add("hidden");
    }, 1800);
  }

  hideOsdNow() {
    clearTimeout(this.hideTimer);
    if (this.isOpen && this.errorBox.classList.contains("hidden")) {
      this.overlay.classList.add("osd-hidden");
    }
  }

  showOsd(setFocus = false) {
    this.overlay.classList.remove("osd-hidden");
    if (setFocus) {
      const active = document.activeElement;
      if (!active || !this.overlay.contains(active)) {
        focusElement(this.playPauseBtn);
      }
    }
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.hideOsdNow();
    }, 4500);
  }

  handleKeyDown(e) {
    if (!this.isOpen) return false;
    const key = normalizeTvKey(e);

    if (key === "Back") {
      e.preventDefault();
      this.close();
      return true;
    }

    if (key === "PlayPause" || (key === " " && document.activeElement !== this.playPauseBtn)) {
      e.preventDefault();
      this.togglePlayPause();
      return true;
    }

    if (key === "FastForward") {
      e.preventDefault();
      this.seekBy(15);
      return true;
    }

    if (key === "Rewind") {
      e.preventDefault();
      this.seekBy(-15);
      return true;
    }

    if (!this.errorBox.classList.contains("hidden")) {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
        e.preventDefault();
        moveSpatialFocus(key, this.errorBox);
      }
      return true;
    }

    const osdHidden = this.overlay.classList.contains("osd-hidden");

    if (osdHidden) {
      if (key === "ArrowLeft" || key === "ArrowRight") {
        e.preventDefault();
        this.seekBy(key === "ArrowRight" ? 15 : -15);
        return true;
      }
      if (["ArrowUp", "ArrowDown", "Enter"].includes(key)) {
        e.preventDefault();
        this.showOsd(true);
        return true;
      }
      return true;
    }

    this.showOsd(false);

    if (document.activeElement === this.progressWrap && (key === "ArrowLeft" || key === "ArrowRight")) {
      e.preventDefault();
      this.seekBy(key === "ArrowRight" ? 15 : -15);
      return true;
    }

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
      e.preventDefault();
      moveSpatialFocus(key, this.overlay);
      return true;
    }

    return true;
  }
}
