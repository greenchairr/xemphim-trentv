// Lõi điều hướng D-Pad 10-foot cho Smart TV:
// - Chuẩn hóa mã phím remote (Tizen, webOS, Android TV, Desktop)
// - Focus Stack (ghi nhớ & khôi phục vị trí focus khi đóng Modal/Player)
// - Thuật toán định hướng không gian ưu tiên cùng hàng/cùng cột

const focusHistoryStack = [];

export function normalizeTvKey(e) {
  const code = e.keyCode || e.which;
  const key = e.key;

  if (key === "ArrowUp" || code === 38) return "ArrowUp";
  if (key === "ArrowDown" || code === 40) return "ArrowDown";
  if (key === "ArrowLeft" || code === 37) return "ArrowLeft";
  if (key === "ArrowRight" || code === 39) return "ArrowRight";
  if (key === "Enter" || code === 13) return "Enter";

  // Các phím Back phổ biến trên Smart TV (Tizen 10009, webOS 461, Android/Browser Escape/Backspace)
  if (
    key === "Escape" ||
    key === "Backspace" ||
    key === "BrowserBack" ||
    key === "GoBack" ||
    code === 27 ||
    code === 8 ||
    code === 461 ||
    code === 10009
  ) {
    return "Back";
  }

  // Phím Media trên remote TV
  if (key === "MediaPlayPause" || code === 415 || code === 19 || code === 179) {
    return "PlayPause";
  }
  if (key === "MediaFastForward" || code === 417 || code === 228) {
    return "FastForward";
  }
  if (key === "MediaRewind" || code === 412 || code === 227) {
    return "Rewind";
  }

  return key;
}

export function getFocusableElements(container = document) {
  return Array.from(container.querySelectorAll(".tv-focusable")).filter((el) => {
    if (el.disabled) return false;
    if (el.offsetParent === null) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  });
}

export function focusElement(el, preventScroll = false) {
  if (!el) return false;
  document.querySelectorAll(".tv-focused").forEach((node) => {
    if (node !== el) node.classList.remove("tv-focused");
  });
  el.classList.add("tv-focused");
  el.focus({ preventScroll: true });
  if (!preventScroll) {
    el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }
  return true;
}

export function pushFocus(el = document.activeElement) {
  if (el && el !== document.body) {
    focusHistoryStack.push(el);
  }
}

export function popFocus(fallbackContainer = document) {
  while (focusHistoryStack.length > 0) {
    const prev = focusHistoryStack.pop();
    if (prev && document.contains(prev) && prev.offsetParent !== null) {
      focusElement(prev);
      return true;
    }
  }
  const first = getFocusableElements(fallbackContainer)[0];
  if (first) {
    focusElement(first);
    return true;
  }
  return false;
}

function getBox(el) {
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

export function moveSpatialFocus(direction, scopeContainer = document) {
  const all = getFocusableElements(scopeContainer);
  if (all.length === 0) return false;

  const current = document.activeElement;
  if (!current || !scopeContainer.contains(current) || !current.classList.contains("tv-focusable")) {
    focusElement(all[0]);
    return true;
  }

  const candidates = all.filter((el) => el !== current);
  if (candidates.length === 0) return false;

  const cur = getBox(current);
  let bestEl = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    const c = getBox(el);
    const dx = c.x - cur.x;
    const dy = c.y - cur.y;

    let valid = false;
    let primary = 0;
    let secondary = 0;
    let rowBonus = 0;

    if (direction === "ArrowRight" && dx > 8) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy) * 2.8;
      // Ưu tiên cực mạnh các phần tử nằm cùng hàng ngang
      if (Math.abs(dy) <= Math.max(cur.height, c.height) * 0.55) {
        rowBonus = -400;
      }
    } else if (direction === "ArrowLeft" && dx < -8) {
      valid = true;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 2.8;
      if (Math.abs(dy) <= Math.max(cur.height, c.height) * 0.55) {
        rowBonus = -400;
      }
    } else if (direction === "ArrowDown" && dy > 8) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx) * 1.9;
    } else if (direction === "ArrowUp" && dy < -8) {
      valid = true;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 1.9;
    }

    if (!valid) continue;
    const score = primary + secondary + rowBonus;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    focusElement(bestEl);
    return true;
  }
  return false;
}
