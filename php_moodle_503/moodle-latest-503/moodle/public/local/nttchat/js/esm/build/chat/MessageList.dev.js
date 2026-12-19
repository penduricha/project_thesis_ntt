var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Danh sách tin nhắn: ngăn cách theo ngày, tải tin cũ hơn, nút nhảy tới tin mới nhất, thử gửi lại.
 *
 * @module     local_nttchat/chat/MessageList
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TYPE_GROUP } from "../types";
import { Clock } from "../util";
import { Avatar, useEnv } from "../ui/shared";
const CLUSTER_SECONDS = 300;
const NEAR_BOTTOM = 140;
const Bubble = memo(({ html }) => {
  const { host } = useEnv();
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      host.renderMath(ref.current);
    }
  }, [html, host]);
  return /* @__PURE__ */ jsxDEV("div", { className: "nttchat-bubble", ref, dangerouslySetInnerHTML: { __html: html } }, void 0, false, {
    fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
    lineNumber: 37,
    columnNumber: 12
  });
});
Bubble.displayName = "Bubble";
const MessageRow = memo(({ m, mine, joinsPrev, joinsNext, showDay, showAvatar, person, clock, canRetry, onRetry }) => {
  const { t } = useEnv();
  const classes = ["nttchat-msg", mine ? "is-mine" : "is-theirs"];
  if (!joinsPrev) {
    classes.push("is-first");
  }
  if (!joinsNext) {
    classes.push("is-last");
  }
  if (m.state === "sending") {
    classes.push("is-sending");
  }
  if (m.state === "failed") {
    classes.push("is-failed");
  }
  if (showAvatar) {
    classes.push("has-avatar");
  }
  let foot = null;
  if (m.state === "failed") {
    foot = /* @__PURE__ */ jsxDEV("div", { role: "status", children: [
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-msg__error", children: t("chatsendreason", m.error || t("chatunknownsenderror")) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
        lineNumber: 77,
        columnNumber: 17
      }),
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "nttchat-msg__retry",
          disabled: !canRetry,
          onClick: () => onRetry(m.temp || ""),
          children: t("chatsendfailed")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 78,
          columnNumber: 17
        }
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 76,
      columnNumber: 13
    });
  } else if (!joinsNext) {
    foot = /* @__PURE__ */ jsxDEV("span", { className: "nttchat-msg__time", children: clock.clock(m.time) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 83,
      columnNumber: 16
    });
  }
  return /* @__PURE__ */ jsxDEV("div", { className: classes.join(" "), "data-id": m.id || m.temp, children: [
    showDay ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-day", children: /* @__PURE__ */ jsxDEV("span", { children: clock.dayLabel(m.time) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 88,
      columnNumber: 53
    }) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 88,
      columnNumber: 24
    }) : null,
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-msg__row", children: [
      showAvatar ? joinsNext ? /* @__PURE__ */ jsxDEV(Avatar, { name: "", size: "s", gap: true }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
        lineNumber: 91,
        columnNumber: 21
      }) : /* @__PURE__ */ jsxDEV(Avatar, { name: person.fullname, url: person.image, size: "s" }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
        lineNumber: 92,
        columnNumber: 21
      }) : null,
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-msg__col", children: [
        showAvatar && !joinsPrev ? /* @__PURE__ */ jsxDEV("span", { className: "nttchat-msg__who", children: person.fullname }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 94,
          columnNumber: 49
        }) : null,
        /* @__PURE__ */ jsxDEV(Bubble, { html: m.html }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 95,
          columnNumber: 21
        })
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
        lineNumber: 93,
        columnNumber: 17
      })
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 89,
      columnNumber: 13
    }),
    foot ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-msg__foot", children: foot }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 98,
      columnNumber: 21
    }) : null
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
    lineNumber: 87,
    columnNumber: 9
  });
});
MessageRow.displayName = "MessageRow";
function MessageList({ store, snap, conversation, clock }) {
  const { t } = useEnv();
  const el = useRef(null);
  const atBottom = useRef(true);
  const offsetFromBottom = useRef(0);
  const lastSeq = useRef(-1);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const thread = snap.thread;
  const items = useMemo(() => thread ? thread.items : [], [thread]);
  const measure = /* @__PURE__ */ __name(() => {
    const node = el.current;
    return node.scrollHeight - node.scrollTop - node.clientHeight < NEAR_BOTTOM;
  }, "measure");
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) {
      return;
    }
    const changed = lastSeq.current !== snap.scroll.seq;
    lastSeq.current = snap.scroll.seq;
    if (changed && snap.scroll.mode === "bottom") {
      node.scrollTop = node.scrollHeight;
      atBottom.current = true;
    } else if (changed && snap.scroll.mode === "older") {
      node.scrollTop = node.scrollHeight - offsetFromBottom.current;
      setLoadingOlder(false);
    } else if (atBottom.current) {
      node.scrollTop = node.scrollHeight;
    } else if (changed && snap.scroll.mode === "auto") {
      const last = items[items.length - 1];
      if (last && last.from !== snap.userId) {
        store.showJump();
      }
    }
  });
  const rows = items.map((m, i) => {
    const prev = items[i - 1];
    const next = items[i + 1];
    const joinsPrev = Boolean(prev && prev.from === m.from && Clock.sameDay(prev.time, m.time) && m.time - prev.time < CLUSTER_SECONDS);
    const joinsNext = Boolean(next && next.from === m.from && Clock.sameDay(next.time, m.time) && next.time - m.time < CLUSTER_SECONDS);
    const mine = m.from === snap.userId;
    return /* @__PURE__ */ jsxDEV(
      MessageRow,
      {
        m,
        mine,
        joinsPrev,
        joinsNext,
        showDay: !prev || !Clock.sameDay(prev.time, m.time),
        showAvatar: !mine && conversation.type === TYPE_GROUP,
        person: snap.people.get(m.from) || { id: m.from, fullname: "", image: "" },
        clock,
        canRetry: conversation.canSend !== false,
        onRetry: (temp) => store.retry(temp)
      },
      m.id || m.temp,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
        lineNumber: 162,
        columnNumber: 13
      },
      this
    );
  });
  return /* @__PURE__ */ jsxDEV(
    "div",
    {
      className: "nttchat-msgs",
      ref: el,
      tabIndex: 0,
      role: "log",
      "aria-live": "polite",
      "data-region": "messages",
      onScroll: () => {
        atBottom.current = measure();
        if (atBottom.current) {
          store.reachedBottom();
        }
      },
      children: [
        thread && thread.more && items.length > 0 ? /* @__PURE__ */ jsxDEV("button", { type: "button", className: "nttchat-older", disabled: loadingOlder, onClick: () => {
          const node = el.current;
          offsetFromBottom.current = node.scrollHeight - node.scrollTop;
          setLoadingOlder(true);
          store.loadOlder();
        }, children: t("chatloadolder") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 179,
          columnNumber: 17
        }, this) : null,
        snap.threadError ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-hello", children: t("chatloaderror") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 185,
          columnNumber: 33
        }, this) : null,
        !snap.threadError && thread && thread.loaded && items.length === 0 ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-hello", children: t("chatnomessages") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
          lineNumber: 187,
          columnNumber: 17
        }, this) : null,
        rows
      ]
    },
    void 0,
    true,
    {
      fileName: "public/local/nttchat/js/esm/src/chat/MessageList.tsx",
      lineNumber: 171,
      columnNumber: 9
    },
    this
  );
}
__name(MessageList, "MessageList");
export {
  MessageList
};
//# sourceMappingURL=MessageList.dev.js.map
