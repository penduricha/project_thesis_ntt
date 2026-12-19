var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
/**
 * Giao diện trang "Nhóm chat": nhắn riêng, tạo nhóm, lọc và quản lý nhóm.
 *
 * @module     local_nttchat/groups/GroupsApp
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { debounce } from "../util";
import { EnvContext, useEnv, useSafely } from "../ui/shared";
const SEARCH_DELAY = 300;
const SEARCH_MIN = 2;
const chatLink = /* @__PURE__ */ __name((chaturl, conversationid) => {
  const url = new URL(chaturl, window.location.href);
  url.searchParams.set("id", String(conversationid));
  return url.toString();
}, "chatLink");
const normalise = /* @__PURE__ */ __name((value) => value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim(), "normalise");
const useOpenConversation = /* @__PURE__ */ __name((chaturl) => {
  const { host } = useEnv();
  return useCallback(async (conversationid) => {
    if (chaturl) {
      window.location.assign(chatLink(chaturl, conversationid));
    } else {
      await host.showInDrawer(conversationid);
    }
  }, [chaturl, host]);
}, "useOpenConversation");
const Photo = /* @__PURE__ */ __name(({ url }) => /* @__PURE__ */ jsxDEV("img", { src: url, alt: "", className: "nttchat-avatar", width: 28, height: 28 }, void 0, false, {
  fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
  lineNumber: 59,
  columnNumber: 41
}), "Photo");
function UserSearch({ inputId, placeholder, actionLabel, exclude, onPick, clearKey = 0, label, labelHidden }) {
  const { host, t } = useEnv();
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState(null);
  const ticket = useRef(0);
  const run = useMemo(() => debounce(async (text) => {
    const mine = ticket.current;
    if (text.length < SEARCH_MIN) {
      return;
    }
    let result;
    try {
      result = await host.call("local_nttchat_search_users", { query: text });
    } catch (error) {
      if (mine === ticket.current) {
        host.notifyError(error);
      }
      return;
    }
    if (mine === ticket.current) {
      setUsers(result.users);
    }
  }, SEARCH_DELAY), [host]);
  useEffect(() => () => run.cancel(), [run]);
  useEffect(() => {
    ticket.current++;
    setQuery("");
    setUsers(null);
  }, [clearKey]);
  const visible = (users || []).filter((u) => !(exclude && exclude.has(u.id)));
  return /* @__PURE__ */ jsxDEV(Fragment, { children: [
    label ? /* @__PURE__ */ jsxDEV("label", { className: labelHidden ? "visually-hidden" : "form-label", htmlFor: inputId, children: label }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 110,
      columnNumber: 22
    }, this) : null,
    /* @__PURE__ */ jsxDEV(
      "input",
      {
        type: "search",
        id: inputId,
        className: "form-control",
        autoComplete: "off",
        value: query,
        placeholder,
        onChange: (event) => {
          ticket.current++;
          setUsers(null);
          setQuery(event.target.value);
          run(event.target.value.trim());
        }
      },
      void 0,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 111,
        columnNumber: 13
      },
      this
    ),
    /* @__PURE__ */ jsxDEV("ul", { className: "list-unstyled mt-2 mb-0", "aria-live": "polite", children: users === null ? null : visible.length === 0 ? /* @__PURE__ */ jsxDEV("li", { className: "text-muted small", children: t("nosearchresults") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 120,
      columnNumber: 21
    }, this) : visible.map((u) => /* @__PURE__ */ jsxDEV("li", { className: "d-flex align-items-center justify-content-between py-1", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "d-flex align-items-center gap-2", children: [
        /* @__PURE__ */ jsxDEV(Photo, { url: u.profileimageurlsmall }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 124,
          columnNumber: 33
        }, this),
        /* @__PURE__ */ jsxDEV("span", { children: u.fullname }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 125,
          columnNumber: 33
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 123,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-sm btn-outline-primary", onClick: () => onPick(u), children: actionLabel }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 127,
        columnNumber: 29
      }, this)
    ] }, u.id, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 122,
      columnNumber: 25
    }, this)) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 118,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
    lineNumber: 109,
    columnNumber: 9
  }, this);
}
__name(UserSearch, "UserSearch");
function GroupCard({ group: g, chaturl, open, onToggle, reload }) {
  const { host, t } = useEnv();
  const safely = useSafely();
  const openConversation = useOpenConversation(chaturl);
  const [name, setName] = useState(g.name);
  useEffect(() => setName(g.name), [g.name]);
  const memberIds = useMemo(() => new Set(g.members.map((m) => m.id)), [g.members]);
  const confirmThen = /* @__PURE__ */ __name(async (title, question, work) => {
    if (await host.confirm(title, question, title, true)) {
      await safely(async () => {
        await work();
        await reload();
      });
    }
  }, "confirmThen");
  return /* @__PURE__ */ jsxDEV("article", { className: "card mb-3", "data-region": "group", "data-groupid": g.id, children: /* @__PURE__ */ jsxDEV("div", { className: "card-body", children: [
    /* @__PURE__ */ jsxDEV("div", { className: "d-flex flex-wrap justify-content-between align-items-start gap-2", children: [
      /* @__PURE__ */ jsxDEV("div", { children: [
        /* @__PURE__ */ jsxDEV("h3", { className: "h6 mb-1", children: [
          /* @__PURE__ */ jsxDEV("span", { "data-region": "group-name", children: g.name }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 168,
            columnNumber: 29
          }, this),
          g.isowner ? /* @__PURE__ */ jsxDEV("span", { className: "badge bg-primary ms-1", children: t("owner") }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 169,
            columnNumber: 42
          }, this) : null,
          g.iscourseroom ? /* @__PURE__ */ jsxDEV("span", { className: "badge bg-info text-dark ms-1", children: t("courseroom") }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 170,
            columnNumber: 47
          }, this) : null
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 167,
          columnNumber: 25
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "text-muted small", children: t("membercount", g.membercount) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 172,
          columnNumber: 25
        }, this),
        g.iscourseroom ? /* @__PURE__ */ jsxDEV("div", { className: "text-muted small", children: t("courseroomhelp") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 173,
          columnNumber: 43
        }, this) : null,
        /* @__PURE__ */ jsxDEV("div", { className: "d-flex flex-wrap gap-1 mt-2", children: g.members.map((m) => /* @__PURE__ */ jsxDEV(
          "img",
          {
            src: m.profileimageurlsmall,
            alt: m.fullname,
            title: m.fullname,
            className: "nttchat-avatar",
            width: 28,
            height: 28
          },
          m.id,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 176,
            columnNumber: 33
          },
          this
        )) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 174,
          columnNumber: 25
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 166,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "d-flex flex-wrap gap-2", children: [
        chaturl ? /* @__PURE__ */ jsxDEV("a", { className: "btn btn-primary", href: chatLink(chaturl, g.id), children: t("openchat") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 183,
          columnNumber: 29
        }, this) : /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "btn btn-primary",
            onClick: () => safely(() => openConversation(g.id)),
            children: t("openchat")
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 184,
            columnNumber: 29
          },
          this
        ),
        g.isowner ? /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "btn btn-outline-secondary",
            "aria-expanded": open,
            onClick: onToggle,
            children: t("manage")
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 187,
            columnNumber: 29
          },
          this
        ) : null,
        !g.iscourseroom ? /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "btn btn-outline-secondary",
            onClick: () => confirmThen(
              t("leavegroup"),
              t("leaveconfirm"),
              () => host.call("local_nttchat_leave_group", { groupid: g.id })
            ),
            children: t("leavegroup")
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 190,
            columnNumber: 29
          },
          this
        ) : null
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 181,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 165,
      columnNumber: 17
    }, this),
    g.isowner && open ? /* @__PURE__ */ jsxDEV("div", { className: "mt-3 pt-3 border-top", "data-region": "manage", children: [
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
        /* @__PURE__ */ jsxDEV("label", { className: "form-label", htmlFor: `nttchat-rename-${g.id}`, children: t("groupname") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 200,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "d-flex gap-2", children: [
          /* @__PURE__ */ jsxDEV(
            "input",
            {
              type: "text",
              id: `nttchat-rename-${g.id}`,
              className: "form-control",
              maxLength: 100,
              value: name,
              onChange: (event) => setName(event.target.value)
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 202,
              columnNumber: 33
            },
            this
          ),
          /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-primary", onClick: () => safely(async () => {
            await host.call("local_nttchat_rename_group", { groupid: g.id, name: name.trim() });
            await reload();
          }), children: t("save") }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 204,
            columnNumber: 33
          }, this)
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 201,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 199,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
        /* @__PURE__ */ jsxDEV("div", { className: "form-label", children: t("members") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 211,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV("ul", { className: "list-unstyled mb-0", children: g.members.map((m) => /* @__PURE__ */ jsxDEV("li", { className: "d-flex align-items-center justify-content-between py-1", children: [
          /* @__PURE__ */ jsxDEV("span", { className: "d-flex align-items-center gap-2", children: [
            /* @__PURE__ */ jsxDEV(Photo, { url: m.profileimageurlsmall }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 216,
              columnNumber: 45
            }, this),
            /* @__PURE__ */ jsxDEV("span", { children: m.fullname }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 217,
              columnNumber: 45
            }, this),
            m.isowner ? /* @__PURE__ */ jsxDEV("span", { className: "badge bg-primary", children: t("owner") }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 218,
              columnNumber: 58
            }, this) : null
          ] }, void 0, true, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 215,
            columnNumber: 41
          }, this),
          !m.isowner ? /* @__PURE__ */ jsxDEV(
            "button",
            {
              type: "button",
              className: "btn btn-sm btn-outline-danger",
              onClick: () => confirmThen(
                t("remove"),
                t("removeconfirm", m.fullname),
                () => host.call(
                  "local_nttchat_remove_member",
                  { groupid: g.id, userid: m.id }
                )
              ),
              children: t("remove")
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 221,
              columnNumber: 45
            },
            this
          ) : null
        ] }, m.id, true, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 214,
          columnNumber: 37
        }, this)) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 212,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 210,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: /* @__PURE__ */ jsxDEV(
        UserSearch,
        {
          inputId: `nttchat-add-${g.id}`,
          label: t("searchmembers"),
          placeholder: t("searchplaceholder"),
          actionLabel: t("add"),
          exclude: memberIds,
          onPick: (u) => safely(async () => {
            await host.call("local_nttchat_add_members", { groupid: g.id, userids: [u.id] });
            await reload();
          })
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 231,
          columnNumber: 29
        },
        this
      ) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 230,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "btn btn-outline-danger",
          onClick: () => confirmThen(
            t("deletegroup"),
            t("deleteconfirm"),
            () => host.call("local_nttchat_delete_group", { groupid: g.id })
          ),
          children: t("deletegroup")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 238,
          columnNumber: 25
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 198,
      columnNumber: 21
    }, this) : null
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
    lineNumber: 164,
    columnNumber: 13
  }, this) }, void 0, false, {
    fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
    lineNumber: 163,
    columnNumber: 9
  }, this);
}
__name(GroupCard, "GroupCard");
function GroupsRoot({ chaturl }) {
  const { host, t } = useEnv();
  const safely = useSafely();
  const [groups, setGroups] = useState(null);
  const [openManage, setOpenManage] = useState(/* @__PURE__ */ new Set());
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState(/* @__PURE__ */ new Map());
  const [resetKey, setResetKey] = useState(0);
  const [filter, setFilter] = useState("");
  const nameBox = useRef(null);
  const openConversation = useOpenConversation(chaturl);
  const load = useCallback(async () => {
    const result = await host.call("local_nttchat_get_groups");
    const list = result.groups;
    setGroups(list);
    setOpenManage((previous) => new Set([...previous].filter((id) => list.some((g) => g.id === id))));
  }, [host]);
  useEffect(() => {
    safely(load);
  }, []);
  useEffect(() => {
    if (creating) {
      nameBox.current?.focus();
    }
  }, [creating]);
  const toggleManage = /* @__PURE__ */ __name((id) => setOpenManage((previous) => {
    const next = new Set(previous);
    if (!next.delete(id)) {
      next.add(id);
    }
    return next;
  }), "toggleManage");
  const submitCreate = /* @__PURE__ */ __name(() => safely(async () => {
    if (selected.size === 0) {
      throw new Error(t("needmembers"));
    }
    const result = await host.call("local_nttchat_create_group", {
      name: name.trim(),
      memberids: [...selected.keys()]
    });
    if (chaturl) {
      window.location.assign(chatLink(chaturl, result.id));
      return;
    }
    setCreating(false);
    setName("");
    setSelected(/* @__PURE__ */ new Map());
    setResetKey((key) => key + 1);
    await load();
    await openConversation(result.id);
  }), "submitCreate");
  const needle = normalise(filter);
  const visibleGroups = (groups || []).filter((g) => !needle || normalise(g.name).includes(needle));
  const noMatches = needle !== "" && groups !== null && groups.length > 0 && visibleGroups.length === 0;
  const selectedIds = useMemo(() => new Set(selected.keys()), [selected]);
  return /* @__PURE__ */ jsxDEV("div", { className: "local-nttchat", "data-region": "nttchat-page", children: [
    /* @__PURE__ */ jsxDEV("p", { className: "text-muted", children: t("pageintro") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 316,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("section", { className: "card mb-4", "data-region": "direct", children: /* @__PURE__ */ jsxDEV("div", { className: "card-body", children: [
      /* @__PURE__ */ jsxDEV("h2", { className: "h5", children: t("directmessage") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 320,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("p", { className: "text-muted small mb-2", children: t("directmessagehelp") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 321,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV(
        UserSearch,
        {
          inputId: "nttchat-direct-search",
          label: t("directmessage"),
          labelHidden: true,
          placeholder: t("searchplaceholder"),
          actionLabel: t("sendmessage"),
          onPick: (u) => safely(async () => {
            if (!chaturl) {
              await host.startDirectInDrawer(u.id);
              return;
            }
            const opened = await host.call("local_nttchat_open_direct", { userid: u.id });
            window.location.assign(chatLink(chaturl, opened.conversationid));
          })
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 322,
          columnNumber: 21
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 319,
      columnNumber: 17
    }, this) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 318,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3", children: [
      /* @__PURE__ */ jsxDEV("h2", { className: "h5 mb-0", children: t("yourgroups") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 336,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "btn btn-primary",
          "aria-expanded": creating,
          onClick: () => setCreating((open) => !open),
          children: t("creategroup")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 337,
          columnNumber: 17
        },
        this
      )
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 335,
      columnNumber: 13
    }, this),
    creating ? /* @__PURE__ */ jsxDEV("section", { className: "card mb-4", "data-region": "create", children: /* @__PURE__ */ jsxDEV("div", { className: "card-body", children: [
      /* @__PURE__ */ jsxDEV("h3", { className: "h6", children: t("newgroup") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 344,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
        /* @__PURE__ */ jsxDEV("label", { className: "form-label", htmlFor: "nttchat-create-name", children: t("groupname") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 346,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV(
          "input",
          {
            type: "text",
            id: "nttchat-create-name",
            className: "form-control",
            maxLength: 100,
            autoComplete: "off",
            ref: nameBox,
            value: name,
            placeholder: t("groupnameplaceholder"),
            onChange: (event) => setName(event.target.value)
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 347,
            columnNumber: 29
          },
          this
        )
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 345,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: /* @__PURE__ */ jsxDEV(
        UserSearch,
        {
          inputId: "nttchat-create-search",
          label: t("searchmembers"),
          clearKey: resetKey,
          placeholder: t("searchplaceholder"),
          actionLabel: t("add"),
          exclude: selectedIds,
          onPick: (u) => setSelected((previous) => new Map(previous).set(u.id, u))
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 352,
          columnNumber: 29
        },
        this
      ) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 351,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
        /* @__PURE__ */ jsxDEV("div", { className: "form-label", children: t("selectedmembers") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 357,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "d-flex flex-wrap gap-2", "aria-live": "polite", children: selected.size === 0 ? /* @__PURE__ */ jsxDEV("span", { className: "text-muted small", children: t("nomembersselected") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 360,
          columnNumber: 37
        }, this) : [...selected.values()].map((u) => /* @__PURE__ */ jsxDEV("span", { className: "nttchat-chip", children: [
          /* @__PURE__ */ jsxDEV("span", { children: u.fullname }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
            lineNumber: 363,
            columnNumber: 45
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              type: "button",
              className: "btn btn-sm btn-link p-0",
              "aria-label": `${t("remove")}: ${u.fullname}`,
              onClick: () => setSelected((previous) => {
                const next = new Map(previous);
                next.delete(u.id);
                return next;
              }),
              children: "\xD7"
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
              lineNumber: 364,
              columnNumber: 45
            },
            this
          )
        ] }, u.id, true, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 362,
          columnNumber: 41
        }, this)) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 358,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 356,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "d-flex gap-2", children: [
        /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-primary", onClick: submitCreate, children: t("creategroup") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 376,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-outline-secondary", onClick: () => {
          setCreating(false);
          setName("");
          setSelected(/* @__PURE__ */ new Map());
          setResetKey((key) => key + 1);
        }, children: t("cancel") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 377,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 375,
        columnNumber: 25
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 343,
      columnNumber: 21
    }, this) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 342,
      columnNumber: 17
    }, this) : null,
    /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
      /* @__PURE__ */ jsxDEV("label", { htmlFor: "nttchat-filter-groups", className: "form-label", children: t("filtergroups") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 388,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "input",
        {
          id: "nttchat-filter-groups",
          type: "search",
          className: "form-control",
          value: filter,
          autoComplete: "off",
          onChange: (event) => setFilter(event.target.value)
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
          lineNumber: 389,
          columnNumber: 17
        },
        this
      ),
      /* @__PURE__ */ jsxDEV("p", { className: "text-muted mt-2 mb-0", role: "status", "aria-live": "polite", children: noMatches ? t("filtergroupsnomatches") : "" }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 391,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 387,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { "data-region": "groups", children: visibleGroups.map((g) => /* @__PURE__ */ jsxDEV(
      GroupCard,
      {
        group: g,
        chaturl,
        open: openManage.has(g.id),
        onToggle: () => toggleManage(g.id),
        reload: load
      },
      g.id,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
        lineNumber: 396,
        columnNumber: 21
      },
      this
    )) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 394,
      columnNumber: 13
    }, this),
    groups !== null && groups.length === 0 ? /* @__PURE__ */ jsxDEV("p", { className: "text-muted", "data-region": "empty", children: t("nogroups") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
      lineNumber: 400,
      columnNumber: 55
    }, this) : null
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
    lineNumber: 315,
    columnNumber: 9
  }, this);
}
__name(GroupsRoot, "GroupsRoot");
const createGroupsApp = /* @__PURE__ */ __name((host, props, t) => /* @__PURE__ */ jsxDEV(EnvContext.Provider, { value: { host, t, locale: props.lang || void 0 }, children: /* @__PURE__ */ jsxDEV(GroupsRoot, { chaturl: props.chaturl }, void 0, false, {
  fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
  lineNumber: 407,
  columnNumber: 9
}) }, void 0, false, {
  fileName: "public/local/nttchat/js/esm/src/groups/GroupsApp.tsx",
  lineNumber: 406,
  columnNumber: 5
}), "createGroupsApp");
export {
  createGroupsApp
};
//# sourceMappingURL=GroupsApp.dev.js.map
