var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
/**
 * Giao diện trang chat: danh sách hội thoại, khung tin nhắn và chi tiết.
 *
 * @module     local_nttchat/chat/ChatApp
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { TYPE_DIRECT, TYPE_GROUP } from "../types";
import { Clock, debounce } from "../util";
import { IconBack, IconDown, IconEmpty, IconInfo, IconNewChat, IconNewGroup, IconSearch } from "../ui/icons";
import { PeoplePicker } from "../ui/PeoplePicker";
import { Avatar, EnvContext, useEnv } from "../ui/shared";
import { Composer } from "./Composer";
import { DetailsPanel } from "./DetailsPanel";
import { MessageList } from "./MessageList";
import { ChatStore } from "./store";
const typingText = /* @__PURE__ */ __name((names, t) => {
  if (!names || names.length === 0) {
    return "";
  }
  return names.length === 1 ? t("chattyping", names[0].split(/\s+/)[0]) : t("chattypingmany");
}, "typingText");
function ConversationItem({ c, snap, clock, onOpen }) {
  const { t } = useEnv();
  const typing = typingText(snap.typing[c.id], t);
  const classes = ["nttchat-item"];
  if (c.id === snap.activeId) {
    classes.push("is-active");
  }
  if (c.unread > 0) {
    classes.push("is-unread");
  }
  let preview = "";
  if (c.last) {
    let prefix = "";
    const sender = snap.people.get(c.last.from);
    if (c.last.from === snap.userId) {
      prefix = `${t("chatyou")}: `;
    } else if (c.type === TYPE_GROUP && sender) {
      prefix = `${sender.fullname.split(/\s+/).pop()}: `;
    }
    preview = prefix + c.last.text;
  } else if (c.type === TYPE_GROUP && c.membercount) {
    preview = t("membercount", c.membercount);
  }
  return /* @__PURE__ */ jsxDEV("li", { children: /* @__PURE__ */ jsxDEV("button", { type: "button", className: classes.join(" "), "data-id": c.id, onClick: onOpen, children: [
    /* @__PURE__ */ jsxDEV(Avatar, { name: c.name, url: c.image, group: c.type === TYPE_GROUP, children: c.type === TYPE_DIRECT && c.online ? /* @__PURE__ */ jsxDEV("i", { className: "nttchat-presence", title: t("chatonline") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 68,
      columnNumber: 59
    }, this) : null }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 67,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "nttchat-item__body", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "nttchat-item__top", children: [
        /* @__PURE__ */ jsxDEV("strong", { className: "nttchat-item__name", children: c.name }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 72,
          columnNumber: 25
        }, this),
        /* @__PURE__ */ jsxDEV("time", { className: "nttchat-item__time", children: clock.shortTime(c.last ? c.last.time : 0) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 73,
          columnNumber: 25
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 71,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "nttchat-item__bottom", children: [
        /* @__PURE__ */ jsxDEV("span", { className: `nttchat-item__preview${typing ? " is-typing" : ""}`, children: typing || preview }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 76,
          columnNumber: 25
        }, this),
        c.unread > 0 ? /* @__PURE__ */ jsxDEV("span", { className: `nttchat-badge${c.muted ? " is-muted" : ""}`, children: c.unread > 99 ? "99+" : c.unread }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 78,
          columnNumber: 29
        }, this) : null
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 75,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 70,
      columnNumber: 17
    }, this)
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 66,
    columnNumber: 13
  }, this) }, void 0, false, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 65,
    columnNumber: 9
  }, this);
}
__name(ConversationItem, "ConversationItem");
function Sidebar({ store, snap, clock, groupsurl, onNewChat, onNewGroup }) {
  const { t } = useEnv();
  const [text, setText] = useState("");
  const applyFilter = useMemo(() => debounce((value) => store.setFilter(value), 120), [store]);
  useEffect(() => () => applyFilter.cancel(), [applyFilter]);
  const tabs = [["all", "chattabsall"], ["direct", "chattabsdirect"], ["groups", "chattabsgroups"]];
  const onTabKeyDown = /* @__PURE__ */ __name((event) => {
    const current = tabs.findIndex(([key]) => key === snap.tab);
    let next;
    switch (event.key) {
      case "ArrowRight":
        next = (current + 1) % tabs.length;
        break;
      case "ArrowLeft":
        next = (current + tabs.length - 1) % tabs.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    store.setTab(tabs[next][0]);
    document.getElementById(`nttchat-tab-${tabs[next][0]}`)?.focus();
  }, "onTabKeyDown");
  const connText = snap.conn === "live" ? t("chatlive") : snap.conn === "wait" ? t("chatreconnecting") : t("chatpolling");
  let state = null;
  if (snap.listState === "loading") {
    state = null;
  } else if (snap.listState === "error") {
    state = /* @__PURE__ */ jsxDEV(Fragment, { children: [
      /* @__PURE__ */ jsxDEV("span", { children: t("chatloaderror") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 125,
        columnNumber: 19
      }, this),
      " ",
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "btn btn-link p-0",
          onClick: () => store.loadList(),
          children: t("chatretry")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 125,
          columnNumber: 53
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 125,
      columnNumber: 17
    }, this);
  } else if (snap.conversations.length === 0) {
    state = snap.totalConversations === 0 ? t("chatnoconversations") : t("chatnomatches");
  }
  return /* @__PURE__ */ jsxDEV("aside", { className: "nttchat-side", "data-region": "side", children: [
    /* @__PURE__ */ jsxDEV("header", { className: "nttchat-side__head", children: [
      /* @__PURE__ */ jsxDEV("h1", { className: "nttchat-side__title", children: t("chatpagetitle") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 134,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "span",
        {
          className: "nttchat-conn",
          "data-region": "conn",
          "data-state": snap.conn,
          role: "status",
          title: snap.conn === "off" ? t("chatdelayed") : void 0,
          children: [
            /* @__PURE__ */ jsxDEV("i", { className: "nttchat-conn__dot", "aria-hidden": "true" }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 137,
              columnNumber: 21
            }, this),
            /* @__PURE__ */ jsxDEV("span", { "data-region": "conn-text", children: connText }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 137,
              columnNumber: 74
            }, this)
          ]
        },
        void 0,
        true,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 135,
          columnNumber: 17
        },
        this
      ),
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-side__actions", children: [
        /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "nttchat-iconbtn",
            "data-action": "new-chat",
            title: t("chatnewchat"),
            "aria-label": t("chatnewchat"),
            onClick: onNewChat,
            children: /* @__PURE__ */ jsxDEV(IconNewChat, {}, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 141,
              columnNumber: 79
            }, this)
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 140,
            columnNumber: 21
          },
          this
        ),
        /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "nttchat-iconbtn",
            "data-action": "new-group",
            title: t("chatnewgroup"),
            "aria-label": t("chatnewgroup"),
            onClick: onNewGroup,
            children: /* @__PURE__ */ jsxDEV(IconNewGroup, {}, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 143,
              columnNumber: 81
            }, this)
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 142,
            columnNumber: 21
          },
          this
        )
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 139,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 133,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-search", children: [
      /* @__PURE__ */ jsxDEV(IconSearch, {}, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 147,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "input",
        {
          type: "search",
          "data-region": "filter",
          autoComplete: "off",
          value: text,
          placeholder: t("chatsearchplaceholder"),
          "aria-label": t("chatsearchplaceholder"),
          onChange: (event) => {
            setText(event.target.value);
            applyFilter(event.target.value);
          }
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 148,
          columnNumber: 17
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 146,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-tabs", role: "tablist", "aria-label": t("chatpagetitle"), onKeyDown: onTabKeyDown, children: tabs.map(([key, label]) => /* @__PURE__ */ jsxDEV(
      "button",
      {
        type: "button",
        role: "tab",
        id: `nttchat-tab-${key}`,
        "aria-controls": "nttchat-tab-panel",
        className: snap.tab === key ? "is-active" : void 0,
        "aria-selected": snap.tab === key,
        tabIndex: snap.tab === key ? 0 : -1,
        "data-tab": key,
        onClick: () => store.setTab(key),
        children: t(label)
      },
      key,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 157,
        columnNumber: 21
      },
      this
    )) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 155,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-tab-panel", id: "nttchat-tab-panel", role: "tabpanel", "aria-labelledby": `nttchat-tab-${snap.tab}`, children: [
      /* @__PURE__ */ jsxDEV("ul", { className: "nttchat-list", "data-region": "list", "aria-label": t("chatpagetitle"), children: snap.conversations.map((c) => /* @__PURE__ */ jsxDEV(ConversationItem, { c, snap, clock, onOpen: () => store.openConversation(c.id) }, c.id, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 165,
        columnNumber: 25
      }, this)) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 163,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: `nttchat-list__state${snap.listState === "loading" ? " is-loading" : ""}`, "data-region": "list-state", children: state }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 168,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 162,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("a", { className: "nttchat-side__foot", href: groupsurl, children: t("chatmanagegroups") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 172,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 132,
    columnNumber: 9
  }, this);
}
__name(Sidebar, "Sidebar");
function Conversation_({ store, snap, clock, detailsOpen, onToggleDetails }) {
  const { t } = useEnv();
  const c = snap.active;
  const typing = typingText(snap.typing[c.id], t);
  let sub = "";
  if (typing) {
    sub = typing;
  } else if (c.type === TYPE_DIRECT) {
    sub = c.online ? t("chatonline") : "";
  } else {
    sub = c.membercount ? t("membercount", c.membercount) : "";
  }
  const subClasses = [typing ? "is-typing" : "", !typing && c.type === TYPE_DIRECT && c.online ? "is-online" : ""].filter(Boolean);
  return /* @__PURE__ */ jsxDEV("div", { className: "nttchat-conv", "data-region": "conv", children: [
    /* @__PURE__ */ jsxDEV("header", { className: "nttchat-conv__head", children: [
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "nttchat-iconbtn nttchat-back",
          "data-action": "back",
          title: t("chatback"),
          "aria-label": t("chatback"),
          onClick: () => store.closeConversation(),
          children: /* @__PURE__ */ jsxDEV(IconBack, {}, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 196,
            columnNumber: 94
          }, this)
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 195,
          columnNumber: 17
        },
        this
      ),
      /* @__PURE__ */ jsxDEV(Avatar, { name: c.name, url: c.image, group: c.type === TYPE_GROUP }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 197,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-conv__title", children: [
        /* @__PURE__ */ jsxDEV("strong", { "data-region": "conv-name", children: c.name }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 199,
          columnNumber: 21
        }, this),
        /* @__PURE__ */ jsxDEV("span", { "data-region": "conv-sub", className: subClasses.join(" ") || void 0, children: sub }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 200,
          columnNumber: 21
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 198,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "nttchat-iconbtn",
          "data-action": "details",
          title: t("chatdetails"),
          "aria-label": t("chatdetails"),
          "aria-expanded": detailsOpen,
          onClick: onToggleDetails,
          children: /* @__PURE__ */ jsxDEV(IconInfo, {}, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 203,
            columnNumber: 109
          }, this)
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 202,
          columnNumber: 17
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 194,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(MessageList, { store, snap, conversation: c, clock }, c.id, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 205,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(
      "button",
      {
        type: "button",
        className: "nttchat-jump",
        "data-action": "jump",
        hidden: !snap.jump,
        title: t("chatjumplatest"),
        "aria-label": t("chatjumplatest"),
        onClick: () => store.jumpToLatest(),
        children: /* @__PURE__ */ jsxDEV(IconDown, {}, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 208,
          columnNumber: 17
        }, this)
      },
      void 0,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
        lineNumber: 206,
        columnNumber: 13
      },
      this
    ),
    /* @__PURE__ */ jsxDEV("p", { className: "nttchat-send-permission", "data-region": "send-permission", role: "status", hidden: c.canSend !== false, children: t("chatsendnotallowed") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 210,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(Composer, { store, resetKey: snap.composerReset, denied: c.canSend === false }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 213,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 193,
    columnNumber: 9
  }, this);
}
__name(Conversation_, "Conversation_");
function ChatRoot({ store, groupsurl }) {
  const { t, locale } = useEnv();
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const clock = useMemo(() => new Clock(locale, t), [locale, t]);
  const [picker, setPicker] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  useEffect(() => setDetailsOpen(false), [snap.activeId]);
  const openNewChat = /* @__PURE__ */ __name(() => setPicker({
    title: t("chatstartchat"),
    multiple: false,
    onFound: /* @__PURE__ */ __name((users) => store.rememberUsers(users), "onFound"),
    onDone: /* @__PURE__ */ __name(async ([user]) => {
      const cid = await store.prepareDirect(user);
      setPicker(null);
      store.openConversation(cid);
    }, "onDone")
  }), "openNewChat");
  const openNewGroup = /* @__PURE__ */ __name(() => setPicker({
    title: t("newgroup"),
    multiple: true,
    withName: true,
    confirm: t("creategroup"),
    onFound: /* @__PURE__ */ __name((users) => store.rememberUsers(users), "onFound"),
    onDone: /* @__PURE__ */ __name(async (users, name) => {
      const id = await store.createGroup(users, name);
      setPicker(null);
      store.openConversation(id);
    }, "onDone")
  }), "openNewGroup");
  const showDetails = detailsOpen && snap.active !== null;
  return /* @__PURE__ */ jsxDEV(
    "div",
    {
      className: `nttchat-app${showDetails ? " has-details" : ""}`,
      "data-region": "nttchat-app",
      "data-userid": snap.userId,
      "data-active-conversation": snap.activeId,
      "data-view": snap.view,
      children: [
        /* @__PURE__ */ jsxDEV(
          Sidebar,
          {
            store,
            snap,
            clock,
            groupsurl,
            onNewChat: openNewChat,
            onNewGroup: openNewGroup
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 256,
            columnNumber: 13
          },
          this
        ),
        /* @__PURE__ */ jsxDEV("section", { className: "nttchat-main", "data-region": "main", children: [
          /* @__PURE__ */ jsxDEV("div", { className: "nttchat-empty", "data-region": "empty", hidden: snap.active !== null, children: [
            /* @__PURE__ */ jsxDEV(IconEmpty, {}, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 260,
              columnNumber: 21
            }, this),
            /* @__PURE__ */ jsxDEV("h2", { children: t("chatemptytitle") }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 261,
              columnNumber: 21
            }, this),
            /* @__PURE__ */ jsxDEV("p", { children: t("chatemptytext") }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 262,
              columnNumber: 21
            }, this)
          ] }, void 0, true, {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 259,
            columnNumber: 17
          }, this),
          snap.active ? /* @__PURE__ */ jsxDEV(
            Conversation_,
            {
              store,
              snap,
              clock,
              detailsOpen: showDetails,
              onToggleDetails: () => setDetailsOpen((open) => !open)
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
              lineNumber: 265,
              columnNumber: 21
            },
            this
          ) : null,
          showDetails && snap.active ? /* @__PURE__ */ jsxDEV(DetailsPanel, { store, conversation: snap.active, onClose: () => setDetailsOpen(false) }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
            lineNumber: 268,
            columnNumber: 21
          }, this) : null
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 258,
          columnNumber: 13
        }, this),
        picker ? /* @__PURE__ */ jsxDEV(PeoplePicker, { options: picker, onClose: () => setPicker(null) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
          lineNumber: 270,
          columnNumber: 23
        }, this) : null
      ]
    },
    void 0,
    true,
    {
      fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
      lineNumber: 254,
      columnNumber: 9
    },
    this
  );
}
__name(ChatRoot, "ChatRoot");
const createChatApp = /* @__PURE__ */ __name((host, props, t) => {
  const store = new ChatStore(host, props, t);
  const env = { host, t, locale: props.lang || void 0 };
  const element = /* @__PURE__ */ jsxDEV(EnvContext.Provider, { value: env, children: /* @__PURE__ */ jsxDEV(ChatRoot, { store, groupsurl: props.groupsurl }, void 0, false, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 281,
    columnNumber: 13
  }) }, void 0, false, {
    fileName: "public/local/nttchat/js/esm/src/chat/ChatApp.tsx",
    lineNumber: 280,
    columnNumber: 9
  });
  return { store, element };
}, "createChatApp");
export {
  createChatApp
};
//# sourceMappingURL=ChatApp.dev.js.map
