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

/** Kiểu dùng chung của giao diện React local_nttchat. *
 * @module     local_nttchat/types
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Loại hội thoại của core_message. */
export const TYPE_DIRECT = 1;
export const TYPE_GROUP = 2;
export const TYPE_SELF = 3;

/** Giao diện WebSocket dùng chung (amd/src/socket.js) do phần AMD truyền vào. */
export interface SocketApi {
    start(): void;
    getStatus(): string;
    on(type: string, fn: (payload: any) => void): () => void;
    onStatus(fn: (status: string) => void): () => void;
}

/**
 * Mọi thứ của Moodle mà React cần. Phần AMD (amd/src/chat.js, groups.js) dựng đối tượng này, nên mã React không import
 * module Moodle nào và chạy được ngoài Moodle (ví dụ khi kiểm thử).
 */
export interface Host {
    /** Gọi web service qua core/ajax. */
    call<T = any>(methodname: string, args?: Record<string, unknown>, background?: boolean): Promise<T>;
    /** Lấy chuỗi của local_nttchat theo thứ tự khoá. */
    getStrings(keys: string[]): Promise<string[]>;
    /** Hiện lỗi bằng hộp thoại chuẩn của Moodle. */
    notifyError(error: unknown): void;
    /** Hộp xác nhận chuẩn của Moodle; trả về true nếu người dùng đồng ý. */
    confirm(title: string, question: string, label: string, danger?: boolean): Promise<boolean>;
    /** Báo cho bộ lọc của Moodle (MathJax/KaTeX) vẽ công thức trong phần tử vừa thêm. */
    renderMath(element: HTMLElement): void;
    /** Hỏi lại số chưa đọc để cập nhật huy hiệu trên thanh trên. */
    refreshUnread(userid: number): void;
    /** Mở hội thoại trong ngăn kéo tin nhắn của lõi (dự phòng khi quản trị tắt trang chat toàn màn hình). */
    showInDrawer(conversationid: number): Promise<void>;
    /** Mở ngăn kéo tin nhắn của lõi ở màn hình soạn chat đơn với một người. */
    startDirectInDrawer(userid: number): Promise<void>;
    socket: SocketApi;
    wwwroot: string;
}

export interface Person {
    id: number;
    fullname: string;
    image: string;
}

export interface LastMessage {
    id: number;
    from: number;
    text: string;
    time: number;
}

export interface Conversation {
    id: number;
    type: number;
    name: string;
    image: string;
    otherId: number;
    online: boolean;
    unread: number;
    muted: boolean;
    membercount: number;
    /** Quyền gửi tin của người dùng hiện tại theo Moodle; null = chưa biết (máy chủ vẫn kiểm tra mỗi lần gửi). */
    canSend: boolean | null;
    last: LastMessage | null;
    activity: number;
    /** Chưa có tin nào trên máy chủ (nhóm mới tạo, chat vừa mở). */
    draft: boolean;
}

export type MessageState = 'sent' | 'sending' | 'failed';

export interface Message {
    id: number;
    from: number;
    html: string;
    time: number;
    state: MessageState;
    /** Mã tạm của tin đang gửi / gửi lỗi. */
    temp?: string;
    /** Văn bản gốc để gửi lại. */
    raw?: string;
    /** Lý do máy chủ báo khi gửi lỗi (chỉ là văn bản, không bao giờ là HTML). */
    error?: string;
}

export interface Thread {
    items: Message[];
    more: boolean;
    loaded: boolean;
}

export interface GroupMember {
    id: number;
    fullname: string;
    profileimageurlsmall: string;
    isowner: boolean;
}

export interface Group {
    id: number;
    name: string;
    ownerid?: number;
    isowner: boolean;
    iscourseroom: boolean;
    /** Nhóm không do plugin quản lý (ví dụ core_group của Moodle): chỉ hiện thông tin cơ bản, không rời / giải tán. */
    external?: boolean;
    courseid?: number;
    membercount: number;
    timemodified?: number;
    members: GroupMember[];
}

export interface User {
    id: number;
    fullname: string;
    profileimageurlsmall: string;
}

export type Translate = (key: string, a?: string | number) => string;
