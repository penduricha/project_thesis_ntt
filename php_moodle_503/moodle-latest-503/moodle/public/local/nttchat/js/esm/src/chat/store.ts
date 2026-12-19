// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.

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
    type Conversation, type Group, type Host, type Message, type Person, type Thread, type Translate, type User,
    TYPE_DIRECT, TYPE_GROUP, TYPE_SELF,
} from '../types';
import {escapeHtml, plain} from '../util';

const PAGE_SIZE = 30;
const TYPING_SHOW_MS = 4500;
const TYPING_SEND_MS = 3000;
const FALLBACK_POLL_MS = 7000;
const LONG_HIDDEN_MS = 20000;

export type Tab = 'all' | 'direct' | 'groups';
export type ScrollMode = 'bottom' | 'older' | 'auto';
export type ListState = 'idle' | 'loading' | 'error';
export type ConnState = 'live' | 'wait' | 'off';

export interface ChatConfig {
    userid: number;
    open: number;
    ws: boolean;
    lang: string;
}

export interface ChatSnapshot {
    version: number;
    userId: number;
    /** Hội thoại đã lọc theo tab + ô tìm, đã sắp xếp. */
    conversations: Conversation[];
    totalConversations: number;
    listState: ListState;
    activeId: number;
    active: Conversation | null;
    thread: Thread | null;
    threadError: boolean;
    people: ReadonlyMap<number, Person>;
    /** Tên những người đang gõ theo hội thoại. */
    typing: Readonly<Record<number, string[]>>;
    tab: Tab;
    filter: string;
    conn: ConnState;
    view: 'list' | 'conv';
    scroll: {seq: number; mode: ScrollMode};
    /** Hiện nút "xuống tin mới nhất". */
    jump: boolean;
    /** Tăng mỗi khi cần xoá ô soạn (mở hội thoại khác). */
    composerReset: number;
}

type Listener = () => void;

export class ChatStore {
    private readonly convs = new Map<number, Conversation>();
    private readonly people = new Map<number, Person>();
    private readonly threads = new Map<number, Thread>();
    private readonly typing = new Map<string, {name: string; timer: ReturnType<typeof setTimeout>}>();
    private readonly sendQueue = new Map<number, Promise<unknown>>();
    private readonly listeners = new Set<Listener>();
    private readonly cleanups: Array<() => void> = [];

    private activeId = 0;
    private tab: Tab = 'all';
    private filter = '';
    private listState: ListState = 'idle';
    private listLoading = false;
    private listAgain = false;
    private threadError = false;
    private socketStatus = 'idle';
    private view: 'list' | 'conv' = 'list';
    private scroll = {seq: 0, mode: 'bottom' as ScrollMode};
    private jump = false;
    private composerReset = 0;
    private tempSeq = 0;
    private lastTypingSent = 0;
    private hiddenAt = 0;
    private fallbackTimer: ReturnType<typeof setInterval> | undefined;
    private version = 0;
    private snapshot: ChatSnapshot | null = null;
    private started = false;
    private destroyed = false;

    constructor(readonly host: Host, private readonly config: ChatConfig, readonly t: Translate) {}

    // -----------------------------------------------------------------------------------------------------------------
    // Đăng ký nghe (useSyncExternalStore).
    // -----------------------------------------------------------------------------------------------------------------

    readonly subscribe = (fn: Listener): (() => void) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };

    readonly getSnapshot = (): ChatSnapshot => {
        if (this.snapshot === null) {
            this.snapshot = this.build();
        }
        return this.snapshot;
    };

    private emit(): void {
        if (this.destroyed) {
            return;
        }
        this.version++;
        this.snapshot = null;
        this.listeners.forEach((fn) => fn());
    }

    private get userId(): number {
        return this.config.userid;
    }

    private isViewing(): boolean {
        return !document.hidden && document.hasFocus();
    }

    private conn(): ConnState {
        if (this.config.ws && this.socketStatus === 'open') {
            return 'live';
        }
        if (this.config.ws && (this.socketStatus === 'connecting' || this.socketStatus === 'retry')) {
            return 'wait';
        }
        return 'off';
    }

    private matchesFilter(c: Conversation): boolean {
        if (this.tab === 'direct' && c.type !== TYPE_DIRECT) {
            return false;
        }
        if (this.tab === 'groups' && c.type !== TYPE_GROUP) {
            return false;
        }
        return this.filter === '' || c.name.toLowerCase().includes(this.filter);
    }

    private build(): ChatSnapshot {
        const all = [...this.convs.values()].sort((a, b) => (b.activity - a.activity) || (b.id - a.id));
        const th = this.threads.get(this.activeId);
        const typing: Record<number, string[]> = {};
        this.typing.forEach((value, key) => {
            const cid = Number(key.split(':')[0]);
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
            thread: th ? {items: [...th.items], more: th.more, loaded: th.loaded} : null,
            threadError: this.threadError,
            people: new Map(this.people),
            typing,
            tab: this.tab,
            filter: this.filter,
            conn: this.conn(),
            view: this.view,
            scroll: this.scroll,
            jump: this.jump,
            composerReset: this.composerReset,
        };
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Khởi động / dừng.
    // -----------------------------------------------------------------------------------------------------------------

    async start(): Promise<void> {
        if (this.started) {
            return;
        }
        this.started = true;
        const {socket} = this.host;
        this.cleanups.push(socket.onStatus((status) => {
            this.socketStatus = status;
            this.emit();
        }));
        if (this.config.ws) {
            this.cleanups.push(socket.on('message', (e) => this.onIncoming(e)));
            this.cleanups.push(socket.on('typing', (e) => this.onTyping(e)));
            // Tin đến trong lúc chưa có WebSocket: bù bằng một lần tải lại (lần nối đầu tiên cũng bù, vì giữa lúc tải trang
            // và lúc nối xong có thể đã có tin).
            this.cleanups.push(socket.on('open', () => {
                this.resync(true);
            }));
            socket.start();
        }
        this.socketStatus = socket.getStatus();

        // Dự phòng: khi WebSocket không nối được thì làm mới định kỳ (chỉ khi tab đang hiện).
        this.fallbackTimer = setInterval(() => {
            if (!document.hidden && socket.getStatus() !== 'open') {
                this.resync(true);
            }
        }, FALLBACK_POLL_MS);
        const onVisibility = () => {
            if (document.hidden) {
                this.hiddenAt = Date.now();
                return;
            }
            if (Date.now() - this.hiddenAt > LONG_HIDDEN_MS) {
                this.resync(true);
            } else if (this.activeId) {
                this.markRead(this.activeId);
            }
        };
        const onFocus = () => {
            if (this.activeId) {
                this.markRead(this.activeId);
            }
        };
        // realtime.js phát sự kiện này khi người dùng bấm vào thông báo tin mới lúc đang đứng ở trang chat.
        const onOpen = (event: Event) => {
            const cid = Number((event as CustomEvent).detail?.conversationid || 0);
            if (cid) {
                this.openConversation(cid);
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        document.addEventListener('nttchat:open', onOpen);
        this.cleanups.push(() => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('nttchat:open', onOpen);
        });

        await this.loadList();
        if (this.config.open) {
            await this.openConversation(Number(this.config.open));
        }
    }

    destroy(): void {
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

    private rememberPerson(user: any): void {
        if (user && user.id) {
            const known = this.people.get(user.id);
            this.people.set(user.id, {
                id: user.id,
                fullname: user.fullname || (known ? known.fullname : '') || '',
                image: user.profileimageurlsmall || user.profileimageurl || (known ? known.image : '') || '',
            });
        }
    }

    /** Chuẩn hoá một hội thoại từ core_message_get_conversations. */
    private fromCore(c: any): Conversation {
        (c.members || []).forEach((m: any) => this.rememberPerson(m));
        const other = c.type === TYPE_DIRECT ?
            (c.members || []).find((m: any) => m.id !== this.userId) || (c.members || [])[0] : null;
        const last = c.messages && c.messages[0];
        return {
            id: c.id,
            type: c.type,
            name: c.name || (other ? other.fullname : ''),
            image: c.type === TYPE_DIRECT ? (other ? other.profileimageurlsmall || other.profileimageurl : '') : (c.imageurl || ''),
            otherId: other ? other.id : 0,
            online: Boolean(other && other.isonline),
            unread: Number(c.unreadcount) || 0,
            muted: Boolean(c.ismuted),
            membercount: Number(c.membercount) || 0,
            canSend: c.cansendmessagetoconversation === undefined ? null : Boolean(c.cansendmessagetoconversation),
            last: last ? {id: last.id, from: last.useridfrom, text: plain(last.text), time: last.timecreated} : null,
            activity: last ? last.timecreated : 0,
            draft: false,
        };
    }

    /** Hội thoại của plugin chưa có tin nào (phòng khoá học, nhóm mới tạo) không có trong danh sách của lõi. */
    private fromGroup(g: Group): Conversation {
        (g.members || []).forEach((m) => this.rememberPerson(m));
        return {
            id: g.id, type: TYPE_GROUP, name: g.name, image: '', otherId: 0, online: false, unread: 0, muted: false,
            membercount: g.membercount, canSend: null, last: null, activity: g.timemodified || 0, draft: true,
        };
    }

    /** Tải danh sách hội thoại (lõi + nhóm của plugin chưa có tin). Giữ lại hội thoại đang mở dù chưa có tin. */
    async loadList(silent = false): Promise<void> {
        if (this.listLoading) {
            this.listAgain = true;
            return;
        }
        this.listLoading = true;
        if (!silent && this.convs.size === 0) {
            this.listState = 'loading';
            this.emit();
        }
        try {
            const [core, groups] = await Promise.all([
                this.host.call('core_message_get_conversations',
                    {userid: this.userId, limitfrom: 0, limitnum: 100, mergeself: false}, silent),
                this.host.call('local_nttchat_get_groups', {}, silent).catch(() => ({groups: []})),
            ]);
            const fresh = new Map<number, Conversation>();
            // Hội thoại với chính mình ("không gian cá nhân" của Moodle) không thuộc chat đơn / nhóm nên bỏ qua.
            core.conversations.filter((c: any) => c.type !== TYPE_SELF).forEach((c: any) => fresh.set(c.id, this.fromCore(c)));
            (groups.groups as Group[]).forEach((g) => {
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
            // Giữ số chưa đọc bằng 0 cho hội thoại đang xem (ta đã đánh dấu đã đọc, máy chủ có thể chưa kịp).
            const viewed = fresh.get(this.activeId);
            if (viewed && this.isViewing()) {
                viewed.unread = 0;
            }
            this.convs.clear();
            fresh.forEach((c, id) => this.convs.set(id, c));
            this.listState = 'idle';
        } catch (error) {
            if (!silent || this.convs.size === 0) {
                this.listState = 'error';
            } else {
                this.listState = 'idle';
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

    setTab(tab: Tab): void {
        this.tab = tab;
        this.emit();
    }

    setFilter(text: string): void {
        this.filter = text.trim().toLowerCase();
        this.emit();
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Luồng tin nhắn.
    // -----------------------------------------------------------------------------------------------------------------

    private thread(id: number): Thread {
        let th = this.threads.get(id);
        if (!th) {
            th = {items: [], more: true, loaded: false};
            this.threads.set(id, th);
        }
        return th;
    }

    private static messageFromCore(m: any): Message {
        return {id: m.id, from: m.useridfrom, html: m.text, time: m.timecreated, state: 'sent'};
    }

    /** Gộp tin vào luồng (bỏ trùng theo id, sắp theo thời gian). Tin đang gửi (tạm) luôn ở cuối. */
    private mergeMessages(cid: number, list: Message[]): boolean {
        const th = this.thread(cid);
        const have = new Set(th.items.filter((m) => m.state === 'sent').map((m) => m.id));
        let added = false;
        list.forEach((m) => {
            if (!have.has(m.id)) {
                have.add(m.id);
                th.items.push(m);
                added = true;
            }
        });
        if (added) {
            const pending = (m: Message) => (m.state === 'sending' || m.state === 'failed' ? 1 : 0);
            th.items.sort((a, b) => (pending(a) - pending(b)) || (a.time - b.time) || ((a.id || 0) - (b.id || 0)));
        }
        return added;
    }

    /** Tải trang tin mới nhất (hoặc trang cũ hơn). Trả về true nếu có thêm tin. */
    private async fetchMessages(cid: number, older = false): Promise<boolean> {
        const th = this.thread(cid);
        const loadedFromServer = th.items.filter((m) => m.state === 'sent').length;
        const result = await this.host.call('core_message_get_conversation_messages', {
            currentuserid: this.userId,
            convid: cid,
            limitfrom: older ? loadedFromServer : 0,
            limitnum: PAGE_SIZE,
            newest: true,
        }, !older);
        (result.members || []).forEach((m: any) => this.rememberPerson(m));
        const list: Message[] = result.messages.map(ChatStore.messageFromCore).reverse();
        if (list.length < PAGE_SIZE && (older || !th.loaded)) {
            th.more = false;
        }
        th.loaded = true;
        return this.mergeMessages(cid, list);
    }

    private requestScroll(mode: ScrollMode): void {
        this.scroll = {seq: this.scroll.seq + 1, mode};
    }

    /** Hội thoại rỗng chưa nằm trong danh sách (ví dụ ?id= của chat vừa tạo): hỏi thẳng Moodle, nó cũng kiểm tra quyền xem. */
    private async fetchUnlisted(cid: number): Promise<void> {
        try {
            const raw = await this.host.call('core_message_get_conversation', {
                userid: this.userId, conversationid: cid, includecontactrequests: false, includeprivacyinfo: false,
                memberlimit: 10, messagelimit: 1,
            }, true);
            if (raw && raw.id && raw.type !== TYPE_SELF) {
                const conv = this.fromCore(raw);
                if (!raw.messages || raw.messages.length === 0) {
                    conv.activity = Math.floor(Date.now() / 1000);
                    conv.draft = true;
                }
                this.convs.set(conv.id, conv);
                this.emit();
            }
        } catch (error) {
            // Không tìm thấy hoặc không có quyền xem hội thoại.
        }
    }

    /**
     * Hỏi Moodle quyền gửi tin hiện tại: danh sách có thể không chứa hội thoại rỗng. Không suy diễn khi đọc lỗi, vì máy
     * chủ vẫn kiểm tra quyền ở mỗi lần gửi.
     */
    private async refreshSendPermission(cid: number): Promise<void> {
        try {
            const result = await this.host.call('core_message_get_conversation', {
                userid: this.userId, conversationid: cid, includecontactrequests: false, includeprivacyinfo: false,
                memberlimit: 1, messagelimit: 1,
            }, true);
            const conv = this.convs.get(cid);
            if (conv && result.cansendmessagetoconversation !== undefined) {
                conv.canSend = Boolean(result.cansendmessagetoconversation);
                this.emit();
            }
        } catch (error) {
            // Giữ nguyên giá trị cũ.
        }
    }

    async openConversation(cid: number): Promise<void> {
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
        this.view = 'conv';
        this.composerReset++;
        this.requestScroll('bottom');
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
        this.requestScroll('bottom');
        this.emit();
        this.markRead(cid);
    }

    closeConversation(): void {
        this.activeId = 0;
        this.view = 'list';
        this.jump = false;
        this.setUrl(0);
        this.emit();
    }

    async loadOlder(): Promise<void> {
        const cid = this.activeId;
        try {
            await this.fetchMessages(cid, true);
        } catch (error) {
            this.host.notifyError(error);
        }
        if (cid === this.activeId) {
            this.requestScroll('older');
            this.emit();
        }
    }

    private setUrl(cid: number): void {
        try {
            const url = new URL(window.location.href);
            if (cid) {
                url.searchParams.set('id', String(cid));
            } else {
                url.searchParams.delete('id');
            }
            window.history.replaceState(null, '', url.toString());
        } catch (e) {
            // Bỏ qua.
        }
    }

    /**
     * Đánh dấu đã đọc trên máy chủ. `force` dùng khi tin vừa đến lúc đang xem (số chưa đọc cục bộ chưa tăng, nhưng máy chủ
     * đã tính tin đó là chưa đọc).
     */
    async markRead(cid: number, force = false): Promise<void> {
        const c = this.convs.get(cid);
        if (!c || (c.unread === 0 && !force) || !this.isViewing()) {
            return;
        }
        c.unread = 0;
        this.emit();
        try {
            await this.host.call('core_message_mark_all_conversation_messages_as_read',
                {userid: this.userId, conversationid: cid}, true);
            this.host.refreshUnread(this.userId);
        } catch (error) {
            // Không quan trọng: lần mở sau sẽ thử lại.
        }
    }

    /** Khung tin cuộn tới đáy (người dùng tự cuộn xuống): ẩn nút "xuống tin mới" và đánh dấu đã đọc. */
    reachedBottom(): void {
        if (this.jump) {
            this.jump = false;
            this.emit();
            this.markRead(this.activeId);
        }
    }

    showJump(): void {
        if (!this.jump) {
            this.jump = true;
            this.emit();
        }
    }

    jumpToLatest(): void {
        this.jump = false;
        this.requestScroll('bottom');
        this.emit();
        this.markRead(this.activeId);
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Gửi tin.
    // -----------------------------------------------------------------------------------------------------------------

    /**
     * Gửi một tin. Hiện ngay bong bóng "đang gửi", thay bằng tin thật khi máy chủ trả lời; lỗi thì hiện nút gửi lại.
     */
    send(text: string): void {
        const cid = this.activeId;
        if (!cid || text.trim() === '' || this.convs.get(cid)?.canSend === false) {
            return;
        }
        const pending: Message = {
            id: 0, temp: `t${++this.tempSeq}`, from: this.userId, html: escapeHtml(text).replace(/\n/g, '<br>'),
            raw: text, time: Math.floor(Date.now() / 1000), state: 'sending',
        };
        this.thread(cid).items.push(pending);
        this.requestScroll('bottom');
        this.emit();
        this.enqueue(cid, pending, text);
    }

    retry(temp: string): void {
        const cid = this.activeId;
        const th = this.thread(cid);
        const index = th.items.findIndex((m) => m.temp === temp);
        if (index < 0 || this.convs.get(cid)?.canSend === false) {
            return;
        }
        const pending = {...th.items[index], state: 'sending', error: undefined} as Message;
        th.items[index] = pending;
        this.emit();
        this.enqueue(cid, pending, pending.raw || '');
    }

    /** Gửi TUẦN TỰ theo từng hội thoại: bắn song song thì máy chủ có thể ghi tin sau trước tin trước. */
    private enqueue(cid: number, pending: Message, text: string): void {
        const job = (this.sendQueue.get(cid) || Promise.resolve()).then(() => this.deliver(cid, pending, text));
        this.sendQueue.set(cid, job.catch(() => null));
    }

    private async deliver(cid: number, pending: Message, text: string): Promise<void> {
        const th = this.thread(cid);
        let real: any;
        try {
            const sent = await this.host.call('core_message_send_messages_to_conversation', {
                conversationid: cid,
                messages: [{text, textformat: 0}],
            });
            real = Array.isArray(sent) ? sent[0] : null;
            if (!real || !real.id) {
                throw new Error(this.t('chatunknownsenderror'));
            }
        } catch (error: any) {
            // Chỉ hiện thông điệp máy chủ trả về, dưới dạng văn bản (không bao giờ là HTML hay stack gỡ lỗi). Không bật hộp
            // thoại lỗi: dòng trạng thái trên bong bóng đã giữ lý do kể cả khi hộp thoại của Moodle không nạp được.
            const reason = typeof error?.message === 'string' ? error.message.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
            const failedAt = th.items.findIndex((m) => m.temp === pending.temp);
            if (failedAt >= 0) {
                th.items[failedAt] = {...th.items[failedAt], state: 'failed', error: reason};
            }
            this.emit();
            return;
        }
        // Từ đây máy chủ đã tạo tin: không được coi lỗi vẽ lại là lỗi gửi.
        const index = th.items.findIndex((m) => m.temp === pending.temp);
        if (index >= 0) {
            th.items.splice(index, 1);
        }
        this.mergeMessages(cid, [ChatStore.messageFromCore(real)]);
        const c = this.convs.get(cid);
        if (c) {
            c.last = {id: real.id, from: this.userId, text: plain(real.text), time: real.timecreated};
            c.activity = real.timecreated;
            c.draft = false;
        }
        if (cid === this.activeId) {
            this.requestScroll('bottom');
        }
        this.emit();
    }

    /** Gọi khi người dùng gõ vào ô soạn: báo "đang gõ" cho người còn lại (tối đa 3 giây một lần). */
    notifyTyping(): void {
        const now = Date.now();
        if (this.activeId && this.config.ws && now - this.lastTypingSent > TYPING_SEND_MS) {
            this.lastTypingSent = now;
            this.host.call('local_nttchat_send_typing', {conversationid: this.activeId}, true).catch(() => null);
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Sự kiện thời gian thực.
    // -----------------------------------------------------------------------------------------------------------------

    private clearTyping(cid: number, uid: number): void {
        const key = `${cid}:${uid}`;
        const entry = this.typing.get(key);
        if (entry) {
            clearTimeout(entry.timer);
            this.typing.delete(key);
        }
    }

    private onTyping(event: any): void {
        if (!event.cid || !event.uid || event.uid === this.userId || !this.convs.has(event.cid)) {
            return;
        }
        this.clearTyping(event.cid, event.uid);
        const timer = setTimeout(() => {
            this.clearTyping(event.cid, event.uid);
            this.emit();
        }, TYPING_SHOW_MS);
        this.typing.set(`${event.cid}:${event.uid}`, {name: event.name || '', timer});
        if (event.name) {
            this.rememberPerson({id: event.uid, fullname: event.name});
        }
        this.emit();
    }

    /** Một tin nhắn mới (của người khác, hoặc của chính mình từ tab / thiết bị khác). */
    private async onIncoming(e: any): Promise<void> {
        const cid = Number(e.cid);
        const c = this.convs.get(cid);
        if (e.fromname) {
            this.rememberPerson({id: e.from, fullname: e.fromname});
        }
        this.clearTyping(cid, e.from);
        if (!c) {
            await this.loadList(true); // Hội thoại mới (người khác vừa nhắn lần đầu / vừa thêm mình vào nhóm).
            return;
        }
        c.last = {id: e.mid, from: e.from, text: e.text, time: e.time};
        c.activity = e.time;
        c.draft = false;
        const viewing = cid === this.activeId && this.isViewing();
        if (!e.mine && !viewing) {
            c.unread += 1;
        }
        this.emit();

        const th = this.threads.get(cid);
        if (th && th.loaded) {
            const message: Message = {id: e.mid, from: e.from, html: e.html || '', time: e.time, state: 'sent'};
            let changed = false;
            if (e.mine) {
                // Tin của chính mình từ request vừa gửi đi: nếu có bong bóng "đang gửi" khớp nội dung thì thay luôn.
                const preview = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, 120);
                const index = th.items.findIndex((m) => m.state === 'sending' && preview(m.raw || '') === e.text);
                if (index >= 0) {
                    th.items.splice(index, 1);
                    changed = true;
                }
            }
            if (message.html === '') {
                // Tin quá dài nên sự kiện không kèm nội dung: tải lại trang mới nhất.
                try {
                    changed = (await this.fetchMessages(cid)) || changed;
                } catch (error) {
                    return;
                }
            } else {
                changed = this.mergeMessages(cid, [message]) || changed;
            }
            if (changed && cid === this.activeId) {
                this.requestScroll('auto');
            }
            this.emit();
        }
        if (viewing && !e.mine) {
            this.markRead(cid, true);
        }
    }

    /** Làm mới khi mất đồng bộ (nối lại WebSocket, tab hiện lại, hoặc đang ở chế độ dự phòng). */
    async resync(silent = true): Promise<void> {
        await this.loadList(silent);
        if (this.activeId && this.thread(this.activeId).loaded) {
            try {
                if (await this.fetchMessages(this.activeId)) {
                    this.requestScroll('auto');
                    this.emit();
                }
            } catch (error) {
                // Lần sau thử lại.
            }
            this.markRead(this.activeId);
        }
    }

    // -----------------------------------------------------------------------------------------------------------------
    // Tạo chat đơn / nhóm, rời hoặc giải tán nhóm.
    // -----------------------------------------------------------------------------------------------------------------

    /** Mở (hoặc tạo) chat đơn với một người; trả về id hội thoại. Người gọi tự mở hội thoại sau khi đóng hộp thoại. */
    async prepareDirect(user: User): Promise<number> {
        const opened = await this.host.call('local_nttchat_open_direct', {userid: user.id});
        if (!this.convs.has(opened.conversationid)) {
            this.rememberPerson(user);
            this.convs.set(opened.conversationid, {
                id: opened.conversationid, type: TYPE_DIRECT, name: user.fullname, image: user.profileimageurlsmall || '',
                otherId: user.id, online: false, unread: 0, muted: false, membercount: 2, canSend: null, last: null,
                activity: Math.floor(Date.now() / 1000), draft: true,
            });
        }
        return opened.conversationid;
    }

    /** Tạo nhóm rồi tải lại danh sách; trả về id nhóm. */
    async createGroup(users: User[], name: string): Promise<number> {
        const created = await this.host.call('local_nttchat_create_group', {name, memberids: users.map((u) => u.id)});
        await this.loadList(true);
        return created.id;
    }

    /** Sau khi đổi tên / thêm / bớt thành viên: tải lại danh sách để tiêu đề và số thành viên đúng. */
    async refreshAfterGroupChange(): Promise<void> {
        await this.loadList(true);
    }

    async leaveOrDelete(method: 'local_nttchat_leave_group' | 'local_nttchat_delete_group', cid: number): Promise<void> {
        await this.host.call(method, {groupid: cid});
        this.convs.delete(cid);
        this.threads.delete(cid);
        if (this.activeId === cid) {
            this.closeConversation();
        }
        await this.loadList(true);
    }

    rememberUsers(users: User[]): void {
        users.forEach((u) => this.rememberPerson(u));
    }
}
