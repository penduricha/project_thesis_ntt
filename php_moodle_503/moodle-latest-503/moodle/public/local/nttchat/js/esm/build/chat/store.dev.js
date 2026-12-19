var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
/**
 * Trạng thái và logic của trang chat (không phụ thuộc React). React đọc qua useSyncExternalStore (xem useChat.ts).
 *
 * Dữ liệu đi qua web service của core_message (cùng tin nhắn với ngăn kéo tin nhắn của Moodle, giữ nguyên kiểm tra quyền và
 * chặn người dùng của lõi). Cập nhật tức thì nhờ sự kiện WebSocket; khi WebSocket không nối được thì trang tự làm mới vài
 * giây một lần, nên chat không bao giờ "đứng".
 *
 * @module     local_nttchat/chat/store
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {
  TYPE_DIRECT,
  TYPE_GROUP,
  TYPE_SELF
} from "../types";
import { escapeHtml, plain } from "../util";
const PAGE_SIZE = 30;
const TYPING_SHOW_MS = 4500;
const TYPING_SEND_MS = 3e3;
const FALLBACK_POLL_MS = 7e3;
const LONG_HIDDEN_MS = 2e4;
class ChatStore {
  constructor(host, config, t) {
    this.host = host;
    this.config = config;
    this.t = t;
  }
  static {
    __name(this, "ChatStore");
  }
  convs = /* @__PURE__ */ new Map();
  people = /* @__PURE__ */ new Map();
  threads = /* @__PURE__ */ new Map();
  typing = /* @__PURE__ */ new Map();
  sendQueue = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  cleanups = [];
  activeId = 0;
  tab = "all";
  filter = "";
  listState = "idle";
  listLoading = false;
  listAgain = false;
  threadError = false;
  socketStatus = "idle";
  view = "list";
  scroll = { seq: 0, mode: "bottom" };
  jump = false;
  composerReset = 0;
  tempSeq = 0;
  lastTypingSent = 0;
  hiddenAt = 0;
  fallbackTimer;
  version = 0;
  snapshot = null;
  started = false;
  destroyed = false;
  // -----------------------------------------------------------------------------------------------------------------
  // Đăng ký nghe (useSyncExternalStore).
  // -----------------------------------------------------------------------------------------------------------------
  subscribe = /* @__PURE__ */ __name((fn) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }, "subscribe");
  getSnapshot = /* @__PURE__ */ __name(() => {
    if (this.snapshot === null) {
      this.snapshot = this.build();
    }
    return this.snapshot;
  }, "getSnapshot");
  emit() {
    if (this.destroyed) {
      return;
    }
    this.version++;
    this.snapshot = null;
    this.listeners.forEach((fn) => fn());
  }
  get userId() {
    return this.config.userid;
  }
  isViewing() {
    return !document.hidden && document.hasFocus();
  }
  conn() {
    if (this.config.ws && this.socketStatus === "open") {
      return "live";
    }
    if (this.config.ws && (this.socketStatus === "connecting" || this.socketStatus === "retry")) {
      return "wait";
    }
    return "off";
  }
  matchesFilter(c) {
    if (this.tab === "direct" && c.type !== TYPE_DIRECT) {
      return false;
    }
    if (this.tab === "groups" && c.type !== TYPE_GROUP) {
      return false;
    }
    return this.filter === "" || c.name.toLowerCase().includes(this.filter);
  }
  build() {
    const all = [...this.convs.values()].sort((a, b) => b.activity - a.activity || b.id - a.id);
    const th = this.threads.get(this.activeId);
    const typing = {};
    this.typing.forEach((value, key) => {
      const cid = Number(key.split(":")[0]);
      (typing[cid] = typing[cid] || []).push(value.name);
    });
    return {
      version: this.version,
      userId: this.userId,
      conversations: all.filter((c) => this.matchesFilter(c)),
      totalConversations: all.length,
      listState: this.listState,
      activeId: this.activeId,
      active: this.convs.get(this.activeId) || null,
      thread: th ? { items: [...th.items], more: th.more, loaded: th.loaded } : null,
      threadError: this.threadError,
      people: new Map(this.people),
      typing,
      tab: this.tab,
      filter: this.filter,
      conn: this.conn(),
      view: this.view,
      scroll: this.scroll,
      jump: this.jump,
      composerReset: this.composerReset
    };
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Khởi động / dừng.
  // -----------------------------------------------------------------------------------------------------------------
  async start() {
    if (this.started) {
      return;
    }
    this.started = true;
    const { socket } = this.host;
    this.cleanups.push(socket.onStatus((status) => {
      this.socketStatus = status;
      this.emit();
    }));
    if (this.config.ws) {
      this.cleanups.push(socket.on("message", (e) => this.onIncoming(e)));
      this.cleanups.push(socket.on("typing", (e) => this.onTyping(e)));
      this.cleanups.push(socket.on("open", () => {
        this.resync(true);
      }));
      socket.start();
    }
    this.socketStatus = socket.getStatus();
    this.fallbackTimer = setInterval(() => {
      if (!document.hidden && socket.getStatus() !== "open") {
        this.resync(true);
      }
    }, FALLBACK_POLL_MS);
    const onVisibility = /* @__PURE__ */ __name(() => {
      if (document.hidden) {
        this.hiddenAt = Date.now();
        return;
      }
      if (Date.now() - this.hiddenAt > LONG_HIDDEN_MS) {
        this.resync(true);
      } else if (this.activeId) {
        this.markRead(this.activeId);
      }
    }, "onVisibility");
    const onFocus = /* @__PURE__ */ __name(() => {
      if (this.activeId) {
        this.markRead(this.activeId);
      }
    }, "onFocus");
    const onOpen = /* @__PURE__ */ __name((event) => {
      const cid = Number(event.detail?.conversationid || 0);
      if (cid) {
        this.openConversation(cid);
      }
    }, "onOpen");
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    document.addEventListener("nttchat:open", onOpen);
    this.cleanups.push(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("nttchat:open", onOpen);
    });
    await this.loadList();
    if (this.config.open) {
      await this.openConversation(Number(this.config.open));
    }
  }
  destroy() {
    this.destroyed = true;
    clearInterval(this.fallbackTimer);
    this.typing.forEach((entry) => clearTimeout(entry.timer));
    this.typing.clear();
    this.cleanups.splice(0).forEach((fn) => fn());
    this.listeners.clear();
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Người và hội thoại.
  // -----------------------------------------------------------------------------------------------------------------
  rememberPerson(user) {
    if (user && user.id) {
      const known = this.people.get(user.id);
      this.people.set(user.id, {
        id: user.id,
        fullname: user.fullname || (known ? known.fullname : "") || "",
        image: user.profileimageurlsmall || user.profileimageurl || (known ? known.image : "") || ""
      });
    }
  }
  /** Chuẩn hoá một hội thoại từ core_message_get_conversations. */
  fromCore(c) {
    (c.members || []).forEach((m) => this.rememberPerson(m));
    const other = c.type === TYPE_DIRECT ? (c.members || []).find((m) => m.id !== this.userId) || (c.members || [])[0] : null;
    const last = c.messages && c.messages[0];
    return {
      id: c.id,
      type: c.type,
      name: c.name || (other ? other.fullname : ""),
      image: c.type === TYPE_DIRECT ? other ? other.profileimageurlsmall || other.profileimageurl : "" : c.imageurl || "",
      otherId: other ? other.id : 0,
      online: Boolean(other && other.isonline),
      unread: Number(c.unreadcount) || 0,
      muted: Boolean(c.ismuted),
      membercount: Number(c.membercount) || 0,
      canSend: c.cansendmessagetoconversation === void 0 ? null : Boolean(c.cansendmessagetoconversation),
      last: last ? { id: last.id, from: last.useridfrom, text: plain(last.text), time: last.timecreated } : null,
      activity: last ? last.timecreated : 0,
      draft: false
    };
  }
  /** Hội thoại của plugin chưa có tin nào (phòng khoá học, nhóm mới tạo) không có trong danh sách của lõi. */
  fromGroup(g) {
    (g.members || []).forEach((m) => this.rememberPerson(m));
    return {
      id: g.id,
      type: TYPE_GROUP,
      name: g.name,
      image: "",
      otherId: 0,
      online: false,
      unread: 0,
      muted: false,
      membercount: g.membercount,
      canSend: null,
      last: null,
      activity: g.timemodified || 0,
      draft: true
    };
  }
  /** Tải danh sách hội thoại (lõi + nhóm của plugin chưa có tin). Giữ lại hội thoại đang mở dù chưa có tin. */
  async loadList(silent = false) {
    if (this.listLoading) {
      this.listAgain = true;
      return;
    }
    this.listLoading = true;
    if (!silent && this.convs.size === 0) {
      this.listState = "loading";
      this.emit();
    }
    try {
      const [core, groups] = await Promise.all([
        this.host.call(
          "core_message_get_conversations",
          { userid: this.userId, limitfrom: 0, limitnum: 100, mergeself: false },
          silent
        ),
        this.host.call("local_nttchat_get_groups", {}, silent).catch(() => ({ groups: [] }))
      ]);
      const fresh = /* @__PURE__ */ new Map();
      core.conversations.filter((c) => c.type !== TYPE_SELF).forEach((c) => fresh.set(c.id, this.fromCore(c)));
      groups.groups.forEach((g) => {
        const known = fresh.get(g.id);
        if (known) {
          known.membercount = g.membercount;
        } else {
          fresh.set(g.id, this.fromGroup(g));
        }
      });
      const keep = this.convs.get(this.activeId);
      if (keep && !fresh.has(this.activeId) && keep.draft) {
        fresh.set(this.activeId, keep);
      }
      const viewed = fresh.get(this.activeId);
      if (viewed && this.isViewing()) {
        viewed.unread = 0;
      }
      this.convs.clear();
      fresh.forEach((c, id) => this.convs.set(id, c));
      this.listState = "idle";
    } catch (error) {
      if (!silent || this.convs.size === 0) {
        this.listState = "error";
      } else {
        this.listState = "idle";
      }
    } finally {
      this.listLoading = false;
      this.emit();
      if (this.listAgain) {
        this.listAgain = false;
        this.loadList(true);
      }
    }
  }
  setTab(tab) {
    this.tab = tab;
    this.emit();
  }
  setFilter(text) {
    this.filter = text.trim().toLowerCase();
    this.emit();
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Luồng tin nhắn.
  // -----------------------------------------------------------------------------------------------------------------
  thread(id) {
    let th = this.threads.get(id);
    if (!th) {
      th = { items: [], more: true, loaded: false };
      this.threads.set(id, th);
    }
    return th;
  }
  static messageFromCore(m) {
    return { id: m.id, from: m.useridfrom, html: m.text, time: m.timecreated, state: "sent" };
  }
  /** Gộp tin vào luồng (bỏ trùng theo id, sắp theo thời gian). Tin đang gửi (tạm) luôn ở cuối. */
  mergeMessages(cid, list) {
    const th = this.thread(cid);
    const have = new Set(th.items.filter((m) => m.state === "sent").map((m) => m.id));
    let added = false;
    list.forEach((m) => {
      if (!have.has(m.id)) {
        have.add(m.id);
        th.items.push(m);
        added = true;
      }
    });
    if (added) {
      const pending = /* @__PURE__ */ __name((m) => m.state === "sending" || m.state === "failed" ? 1 : 0, "pending");
      th.items.sort((a, b) => pending(a) - pending(b) || a.time - b.time || (a.id || 0) - (b.id || 0));
    }
    return added;
  }
  /** Tải trang tin mới nhất (hoặc trang cũ hơn). Trả về true nếu có thêm tin. */
  async fetchMessages(cid, older = false) {
    const th = this.thread(cid);
    const loadedFromServer = th.items.filter((m) => m.state === "sent").length;
    const result = await this.host.call("core_message_get_conversation_messages", {
      currentuserid: this.userId,
      convid: cid,
      limitfrom: older ? loadedFromServer : 0,
      limitnum: PAGE_SIZE,
      newest: true
    }, !older);
    (result.members || []).forEach((m) => this.rememberPerson(m));
    const list = result.messages.map(ChatStore.messageFromCore).reverse();
    if (list.length < PAGE_SIZE && (older || !th.loaded)) {
      th.more = false;
    }
    th.loaded = true;
    return this.mergeMessages(cid, list);
  }
  requestScroll(mode) {
    this.scroll = { seq: this.scroll.seq + 1, mode };
  }
  /** Hội thoại rỗng chưa nằm trong danh sách (ví dụ ?id= của chat vừa tạo): hỏi thẳng Moodle, nó cũng kiểm tra quyền xem. */
  async fetchUnlisted(cid) {
    try {
      const raw = await this.host.call("core_message_get_conversation", {
        userid: this.userId,
        conversationid: cid,
        includecontactrequests: false,
        includeprivacyinfo: false,
        memberlimit: 10,
        messagelimit: 1
      }, true);
      if (raw && raw.id && raw.type !== TYPE_SELF) {
        const conv = this.fromCore(raw);
        if (!raw.messages || raw.messages.length === 0) {
          conv.activity = Math.floor(Date.now() / 1e3);
          conv.draft = true;
        }
        this.convs.set(conv.id, conv);
        this.emit();
      }
    } catch (error) {
    }
  }
  /**
   * Hỏi Moodle quyền gửi tin hiện tại: danh sách có thể không chứa hội thoại rỗng. Không suy diễn khi đọc lỗi, vì máy
   * chủ vẫn kiểm tra quyền ở mỗi lần gửi.
   */
  async refreshSendPermission(cid) {
    try {
      const result = await this.host.call("core_message_get_conversation", {
        userid: this.userId,
        conversationid: cid,
        includecontactrequests: false,
        includeprivacyinfo: false,
        memberlimit: 1,
        messagelimit: 1
      }, true);
      const conv = this.convs.get(cid);
      if (conv && result.cansendmessagetoconversation !== void 0) {
        conv.canSend = Boolean(result.cansendmessagetoconversation);
        this.emit();
      }
    } catch (error) {
    }
  }
  async openConversation(cid) {
    if (!this.convs.has(cid)) {
      await this.loadList(true);
      if (!this.convs.has(cid)) {
        await this.fetchUnlisted(cid);
      }
      if (!this.convs.has(cid)) {
        return;
      }
    }
    this.activeId = cid;
    this.threadError = false;
    this.jump = false;
    this.view = "conv";
    this.composerReset++;
    this.requestScroll("bottom");
    this.setUrl(cid);
    this.emit();
    this.refreshSendPermission(cid);
    try {
      await this.fetchMessages(cid).catch((error) => {
        if (!this.thread(cid).loaded) {
          throw error;
        }
        return false;
      });
    } catch (error) {
      if (this.activeId === cid) {
        this.threadError = true;
        this.emit();
      }
      return;
    }
    if (this.activeId !== cid) {
      return;
    }
    this.requestScroll("bottom");
    this.emit();
    this.markRead(cid);
  }
  closeConversation() {
    this.activeId = 0;
    this.view = "list";
    this.jump = false;
    this.setUrl(0);
    this.emit();
  }
  async loadOlder() {
    const cid = this.activeId;
    try {
      await this.fetchMessages(cid, true);
    } catch (error) {
      this.host.notifyError(error);
    }
    if (cid === this.activeId) {
      this.requestScroll("older");
      this.emit();
    }
  }
  setUrl(cid) {
    try {
      const url = new URL(window.location.href);
      if (cid) {
        url.searchParams.set("id", String(cid));
      } else {
        url.searchParams.delete("id");
      }
      window.history.replaceState(null, "", url.toString());
    } catch (e) {
    }
  }
  /**
   * Đánh dấu đã đọc trên máy chủ. `force` dùng khi tin vừa đến lúc đang xem (số chưa đọc cục bộ chưa tăng, nhưng máy chủ
   * đã tính tin đó là chưa đọc).
   */
  async markRead(cid, force = false) {
    const c = this.convs.get(cid);
    if (!c || c.unread === 0 && !force || !this.isViewing()) {
      return;
    }
    c.unread = 0;
    this.emit();
    try {
      await this.host.call(
        "core_message_mark_all_conversation_messages_as_read",
        { userid: this.userId, conversationid: cid },
        true
      );
      this.host.refreshUnread(this.userId);
    } catch (error) {
    }
  }
  /** Khung tin cuộn tới đáy (người dùng tự cuộn xuống): ẩn nút "xuống tin mới" và đánh dấu đã đọc. */
  reachedBottom() {
    if (this.jump) {
      this.jump = false;
      this.emit();
      this.markRead(this.activeId);
    }
  }
  showJump() {
    if (!this.jump) {
      this.jump = true;
      this.emit();
    }
  }
  jumpToLatest() {
    this.jump = false;
    this.requestScroll("bottom");
    this.emit();
    this.markRead(this.activeId);
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Gửi tin.
  // -----------------------------------------------------------------------------------------------------------------
  /**
   * Gửi một tin. Hiện ngay bong bóng "đang gửi", thay bằng tin thật khi máy chủ trả lời; lỗi thì hiện nút gửi lại.
   */
  send(text) {
    const cid = this.activeId;
    if (!cid || text.trim() === "" || this.convs.get(cid)?.canSend === false) {
      return;
    }
    const pending = {
      id: 0,
      temp: `t${++this.tempSeq}`,
      from: this.userId,
      html: escapeHtml(text).replace(/\n/g, "<br>"),
      raw: text,
      time: Math.floor(Date.now() / 1e3),
      state: "sending"
    };
    this.thread(cid).items.push(pending);
    this.requestScroll("bottom");
    this.emit();
    this.enqueue(cid, pending, text);
  }
  retry(temp) {
    const cid = this.activeId;
    const th = this.thread(cid);
    const index = th.items.findIndex((m) => m.temp === temp);
    if (index < 0 || this.convs.get(cid)?.canSend === false) {
      return;
    }
    const pending = { ...th.items[index], state: "sending", error: void 0 };
    th.items[index] = pending;
    this.emit();
    this.enqueue(cid, pending, pending.raw || "");
  }
  /** Gửi TUẦN TỰ theo từng hội thoại: bắn song song thì máy chủ có thể ghi tin sau trước tin trước. */
  enqueue(cid, pending, text) {
    const job = (this.sendQueue.get(cid) || Promise.resolve()).then(() => this.deliver(cid, pending, text));
    this.sendQueue.set(cid, job.catch(() => null));
  }
  async deliver(cid, pending, text) {
    const th = this.thread(cid);
    let real;
    try {
      const sent = await this.host.call("core_message_send_messages_to_conversation", {
        conversationid: cid,
        messages: [{ text, textformat: 0 }]
      });
      real = Array.isArray(sent) ? sent[0] : null;
      if (!real || !real.id) {
        throw new Error(this.t("chatunknownsenderror"));
      }
    } catch (error) {
      const reason = typeof error?.message === "string" ? error.message.replace(/\s+/g, " ").trim().slice(0, 240) : "";
      const failedAt = th.items.findIndex((m) => m.temp === pending.temp);
      if (failedAt >= 0) {
        th.items[failedAt] = { ...th.items[failedAt], state: "failed", error: reason };
      }
      this.emit();
      return;
    }
    const index = th.items.findIndex((m) => m.temp === pending.temp);
    if (index >= 0) {
      th.items.splice(index, 1);
    }
    this.mergeMessages(cid, [ChatStore.messageFromCore(real)]);
    const c = this.convs.get(cid);
    if (c) {
      c.last = { id: real.id, from: this.userId, text: plain(real.text), time: real.timecreated };
      c.activity = real.timecreated;
      c.draft = false;
    }
    if (cid === this.activeId) {
      this.requestScroll("bottom");
    }
    this.emit();
  }
  /** Gọi khi người dùng gõ vào ô soạn: báo "đang gõ" cho người còn lại (tối đa 3 giây một lần). */
  notifyTyping() {
    const now = Date.now();
    if (this.activeId && this.config.ws && now - this.lastTypingSent > TYPING_SEND_MS) {
      this.lastTypingSent = now;
      this.host.call("local_nttchat_send_typing", { conversationid: this.activeId }, true).catch(() => null);
    }
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Sự kiện thời gian thực.
  // -----------------------------------------------------------------------------------------------------------------
  clearTyping(cid, uid) {
    const key = `${cid}:${uid}`;
    const entry = this.typing.get(key);
    if (entry) {
      clearTimeout(entry.timer);
      this.typing.delete(key);
    }
  }
  onTyping(event) {
    if (!event.cid || !event.uid || event.uid === this.userId || !this.convs.has(event.cid)) {
      return;
    }
    this.clearTyping(event.cid, event.uid);
    const timer = setTimeout(() => {
      this.clearTyping(event.cid, event.uid);
      this.emit();
    }, TYPING_SHOW_MS);
    this.typing.set(`${event.cid}:${event.uid}`, { name: event.name || "", timer });
    if (event.name) {
      this.rememberPerson({ id: event.uid, fullname: event.name });
    }
    this.emit();
  }
  /** Một tin nhắn mới (của người khác, hoặc của chính mình từ tab / thiết bị khác). */
  async onIncoming(e) {
    const cid = Number(e.cid);
    const c = this.convs.get(cid);
    if (e.fromname) {
      this.rememberPerson({ id: e.from, fullname: e.fromname });
    }
    this.clearTyping(cid, e.from);
    if (!c) {
      await this.loadList(true);
      return;
    }
    c.last = { id: e.mid, from: e.from, text: e.text, time: e.time };
    c.activity = e.time;
    c.draft = false;
    const viewing = cid === this.activeId && this.isViewing();
    if (!e.mine && !viewing) {
      c.unread += 1;
    }
    this.emit();
    const th = this.threads.get(cid);
    if (th && th.loaded) {
      const message = { id: e.mid, from: e.from, html: e.html || "", time: e.time, state: "sent" };
      let changed = false;
      if (e.mine) {
        const preview = /* @__PURE__ */ __name((raw) => raw.replace(/\s+/g, " ").trim().slice(0, 120), "preview");
        const index = th.items.findIndex((m) => m.state === "sending" && preview(m.raw || "") === e.text);
        if (index >= 0) {
          th.items.splice(index, 1);
          changed = true;
        }
      }
      if (message.html === "") {
        try {
          changed = await this.fetchMessages(cid) || changed;
        } catch (error) {
          return;
        }
      } else {
        changed = this.mergeMessages(cid, [message]) || changed;
      }
      if (changed && cid === this.activeId) {
        this.requestScroll("auto");
      }
      this.emit();
    }
    if (viewing && !e.mine) {
      this.markRead(cid, true);
    }
  }
  /** Làm mới khi mất đồng bộ (nối lại WebSocket, tab hiện lại, hoặc đang ở chế độ dự phòng). */
  async resync(silent = true) {
    await this.loadList(silent);
    if (this.activeId && this.thread(this.activeId).loaded) {
      try {
        if (await this.fetchMessages(this.activeId)) {
          this.requestScroll("auto");
          this.emit();
        }
      } catch (error) {
      }
      this.markRead(this.activeId);
    }
  }
  // -----------------------------------------------------------------------------------------------------------------
  // Tạo chat đơn / nhóm, rời hoặc giải tán nhóm.
  // -----------------------------------------------------------------------------------------------------------------
  /** Mở (hoặc tạo) chat đơn với một người; trả về id hội thoại. Người gọi tự mở hội thoại sau khi đóng hộp thoại. */
  async prepareDirect(user) {
    const opened = await this.host.call("local_nttchat_open_direct", { userid: user.id });
    if (!this.convs.has(opened.conversationid)) {
      this.rememberPerson(user);
      this.convs.set(opened.conversationid, {
        id: opened.conversationid,
        type: TYPE_DIRECT,
        name: user.fullname,
        image: user.profileimageurlsmall || "",
        otherId: user.id,
        online: false,
        unread: 0,
        muted: false,
        membercount: 2,
        canSend: null,
        last: null,
        activity: Math.floor(Date.now() / 1e3),
        draft: true
      });
    }
    return opened.conversationid;
  }
  /** Tạo nhóm rồi tải lại danh sách; trả về id nhóm. */
  async createGroup(users, name) {
    const created = await this.host.call("local_nttchat_create_group", { name, memberids: users.map((u) => u.id) });
    await this.loadList(true);
    return created.id;
  }
  /** Sau khi đổi tên / thêm / bớt thành viên: tải lại danh sách để tiêu đề và số thành viên đúng. */
  async refreshAfterGroupChange() {
    await this.loadList(true);
  }
  async leaveOrDelete(method, cid) {
    await this.host.call(method, { groupid: cid });
    this.convs.delete(cid);
    this.threads.delete(cid);
    if (this.activeId === cid) {
      this.closeConversation();
    }
    await this.loadList(true);
  }
  rememberUsers(users) {
    users.forEach((u) => this.rememberPerson(u));
  }
}
export {
  ChatStore
};
//# sourceMappingURL=store.dev.js.map
