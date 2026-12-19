var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
/**
 * Hàm tiện ích dùng chung (dịch chuỗi, debounce, chuyển HTML đã lọc thành chữ thường...).
 *
 * @module     local_nttchat/util
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
const DEFAULT_AVATAR = /\/u\/f[123](?:[?#]|$)|\/user\/pix\.php\/\d+\/f[123]\.|[?&]d=mm/;
const makeTranslate = /* @__PURE__ */ __name((strings) => (key, a) => {
  const raw = strings[key] || key;
  return a === void 0 ? raw : raw.replace("{$a}", String(a));
}, "makeTranslate");
const debounce = /* @__PURE__ */ __name((fn, wait) => {
  let timeout;
  const wrapped = /* @__PURE__ */ __name((...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), wait);
  }, "wrapped");
  wrapped.cancel = () => clearTimeout(timeout);
  return wrapped;
}, "debounce");
const plain = /* @__PURE__ */ __name((html) => {
  if (!html) {
    return "";
  }
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}, "plain");
const escapeHtml = /* @__PURE__ */ __name((text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"), "escapeHtml");
const initials = /* @__PURE__ */ __name((name) => {
  const words = String(name || "?").trim().split(/\s+/).filter(Boolean);
  const first = words[0] ? Array.from(words[0])[0] : "?";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toUpperCase();
}, "initials");
const hue = /* @__PURE__ */ __name((seed) => {
  let hash = 0;
  String(seed).split("").forEach((ch) => {
    hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  });
  return hash;
}, "hue");
class Clock {
  constructor(locale, t) {
    this.t = t;
    this.locale = locale;
  }
  static {
    __name(this, "Clock");
  }
  locale;
  fmt(options) {
    try {
      return new Intl.DateTimeFormat(this.locale, options);
    } catch (e) {
      return new Intl.DateTimeFormat(void 0, options);
    }
  }
  static startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  }
  /** Giờ:phút từ giây Unix. */
  clock(ts) {
    return this.fmt({ hour: "2-digit", minute: "2-digit" }).format(new Date(ts * 1e3));
  }
  /** Mốc ngắn cho danh sách: giờ nếu hôm nay, "Hôm qua", thứ trong tuần, hoặc ngày/tháng. */
  shortTime(ts) {
    if (!ts) {
      return "";
    }
    const date = new Date(ts * 1e3);
    const days = Math.round((Clock.startOfDay(/* @__PURE__ */ new Date()) - Clock.startOfDay(date)) / 864e5);
    if (days <= 0) {
      return this.clock(ts);
    }
    if (days === 1) {
      return this.t("chatyesterday");
    }
    if (days < 7) {
      return this.fmt({ weekday: "short" }).format(date);
    }
    return this.fmt({ day: "2-digit", month: "2-digit" }).format(date);
  }
  /** Nhãn ngày cho đường kẻ phân cách. */
  dayLabel(ts) {
    const date = new Date(ts * 1e3);
    const days = Math.round((Clock.startOfDay(/* @__PURE__ */ new Date()) - Clock.startOfDay(date)) / 864e5);
    if (days <= 0) {
      return this.t("chattoday");
    }
    if (days === 1) {
      return this.t("chatyesterday");
    }
    const sameYear = date.getFullYear() === (/* @__PURE__ */ new Date()).getFullYear();
    return this.fmt({ weekday: "long", day: "numeric", month: "long", year: sameYear ? void 0 : "numeric" }).format(date);
  }
  static sameDay(a, b) {
    return Clock.startOfDay(new Date(a * 1e3)) === Clock.startOfDay(new Date(b * 1e3));
  }
}
export {
  Clock,
  DEFAULT_AVATAR,
  debounce,
  escapeHtml,
  hue,
  initials,
  makeTranslate,
  plain
};
//# sourceMappingURL=util.dev.js.map
