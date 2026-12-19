var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Bảng chi tiết hội thoại: thành viên, đổi tên, thêm/xoá thành viên, rời hoặc giải tán nhóm.
 *
 * @module     local_nttchat/chat/DetailsPanel
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { TYPE_DIRECT } from "../types";
import { IconClose } from "../ui/icons";
import { PeoplePicker } from "../ui/PeoplePicker";
import { Avatar, useEnv, useSafely } from "../ui/shared";
function DetailsPanel({ store, conversation: c, onClose }) {
  const { host, t } = useEnv();
  const safely = useSafely();
  const [group, setGroup] = useState(null);
  const [name, setName] = useState("");
  const [picker, setPicker] = useState(false);
  const cid = c.id;
  const direct = c.type === TYPE_DIRECT;
  const alive = useRef(true);
  const fallback = useRef(c);
  fallback.current = c;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    try {
      const result = await host.call("local_nttchat_get_groups");
      if (!alive.current) {
        return;
      }
      const found = result.groups.find((x) => x.id === cid);
      const base = fallback.current;
      const g = found || {
        id: cid,
        name: base.name,
        membercount: base.membercount,
        members: [],
        isowner: false,
        iscourseroom: false,
        external: true
      };
      setGroup(g);
      setName(g.name);
    } catch (error) {
      host.notifyError(error);
    }
  }, [host, cid]);
  useEffect(() => {
    setGroup(null);
    if (!direct) {
      load();
    }
  }, [cid, direct, load]);
  const reload = /* @__PURE__ */ __name(async () => {
    await store.refreshAfterGroupChange();
    await load();
  }, "reload");
  const head = /* @__PURE__ */ __name((title) => /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__head", children: [
    /* @__PURE__ */ jsxDEV("strong", { children: title }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 84,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("button", { type: "button", className: "nttchat-iconbtn", "aria-label": t("cancel"), onClick: onClose, children: /* @__PURE__ */ jsxDEV(IconClose, {}, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 85,
      columnNumber: 106
    }, this) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 85,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
    lineNumber: 83,
    columnNumber: 9
  }, this), "head");
  if (direct) {
    return /* @__PURE__ */ jsxDEV("aside", { className: "nttchat-details", "data-region": "details", children: [
      head(t("chatdetails")),
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__hero", children: [
        /* @__PURE__ */ jsxDEV(Avatar, { name: c.name, url: c.image, size: "l" }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 94,
          columnNumber: 21
        }, this),
        /* @__PURE__ */ jsxDEV("strong", { children: c.name }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 95,
          columnNumber: 21
        }, this),
        c.online ? /* @__PURE__ */ jsxDEV("span", { className: "nttchat-muted", children: t("chatonline") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 96,
          columnNumber: 33
        }, this) : null
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 93,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__actions", children: /* @__PURE__ */ jsxDEV("a", { className: "btn btn-outline-primary", href: `${host.wwwroot}/user/view.php?id=${c.otherId}`, children: c.name }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 99,
        columnNumber: 21
      }, this) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 98,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 91,
      columnNumber: 13
    }, this);
  }
  if (!group) {
    return /* @__PURE__ */ jsxDEV("aside", { className: "nttchat-details", "data-region": "details", children: head(t("chatgroupdetails")) }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 106,
      columnNumber: 16
    }, this);
  }
  const manage = group.isowner && !group.iscourseroom;
  const leaveOrDelete = /* @__PURE__ */ __name(async (method, title, q) => {
    if (await host.confirm(title, q, title, method === "local_nttchat_delete_group")) {
      await safely(() => store.leaveOrDelete(method, cid));
    }
  }, "leaveOrDelete");
  return /* @__PURE__ */ jsxDEV("aside", { className: "nttchat-details", "data-region": "details", children: [
    head(t("chatgroupdetails")),
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__hero", children: [
      /* @__PURE__ */ jsxDEV(Avatar, { name: group.name, size: "l", group: true }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 120,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("strong", { children: group.name }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 121,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "nttchat-muted", children: t("membercount", group.membercount) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 122,
        columnNumber: 17
      }, this),
      group.iscourseroom ? /* @__PURE__ */ jsxDEV("span", { className: "nttchat-tag", children: t("courseroom") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 123,
        columnNumber: 39
      }, this) : null
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 119,
      columnNumber: 13
    }, this),
    group.iscourseroom ? /* @__PURE__ */ jsxDEV("p", { className: "nttchat-muted nttchat-details__note", children: t("courseroomreadonly") }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 125,
      columnNumber: 35
    }, this) : null,
    manage ? /* @__PURE__ */ jsxDEV("form", { className: "nttchat-details__rename", onSubmit: async (event) => {
      event.preventDefault();
      const value = name.trim();
      if (value !== "" && value !== group.name) {
        await safely(async () => {
          await host.call("local_nttchat_rename_group", { groupid: cid, name: value });
          await reload();
        });
      }
    }, children: [
      /* @__PURE__ */ jsxDEV(
        "input",
        {
          type: "text",
          name: "name",
          className: "form-control",
          value: name,
          maxLength: 100,
          "aria-label": t("groupname"),
          onChange: (event) => setName(event.target.value)
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 137,
          columnNumber: 21
        },
        this
      ),
      /* @__PURE__ */ jsxDEV("button", { type: "submit", className: "btn btn-primary", children: t("save") }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 139,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 127,
      columnNumber: 17
    }, this) : null,
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__section", children: [
      /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__label", children: [
        /* @__PURE__ */ jsxDEV("span", { children: t("members") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 143,
          columnNumber: 21
        }, this),
        manage ? /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "btn btn-sm btn-outline-primary",
            onClick: () => setPicker(true),
            children: t("add")
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
            lineNumber: 145,
            columnNumber: 25
          },
          this
        ) : null
      ] }, void 0, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 142,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("ul", { className: "nttchat-members", children: group.members.map((m) => /* @__PURE__ */ jsxDEV("li", { className: "nttchat-member", children: [
        /* @__PURE__ */ jsxDEV(Avatar, { name: m.fullname, url: m.profileimageurlsmall, size: "s" }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 151,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV("span", { className: "nttchat-member__name", children: m.fullname }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 152,
          columnNumber: 29
        }, this),
        m.isowner ? /* @__PURE__ */ jsxDEV("span", { className: "nttchat-tag", children: t("owner") }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 153,
          columnNumber: 42
        }, this) : null,
        manage && !m.isowner ? /* @__PURE__ */ jsxDEV(
          "button",
          {
            type: "button",
            className: "nttchat-iconbtn nttchat-iconbtn--sm",
            title: t("remove"),
            "aria-label": `${t("remove")}: ${m.fullname}`,
            onClick: async () => {
              if (await host.confirm(t("remove"), t("removeconfirm", m.fullname), t("remove"), true)) {
                await safely(async () => {
                  await host.call("local_nttchat_remove_member", { groupid: cid, userid: m.id });
                  await reload();
                });
              }
            },
            children: /* @__PURE__ */ jsxDEV(IconClose, {}, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
              lineNumber: 163,
              columnNumber: 44
            }, this)
          },
          void 0,
          false,
          {
            fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
            lineNumber: 155,
            columnNumber: 33
          },
          this
        ) : null
      ] }, m.id, true, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 150,
        columnNumber: 25
      }, this)) }, void 0, false, {
        fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
        lineNumber: 148,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 141,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "nttchat-details__actions", children: [
      !group.iscourseroom && !group.external ? /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "btn btn-outline-secondary",
          onClick: () => leaveOrDelete("local_nttchat_leave_group", t("leavegroup"), t("leaveconfirm")),
          children: t("leavegroup")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 170,
          columnNumber: 21
        },
        this
      ) : null,
      manage ? /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "btn btn-outline-danger",
          onClick: () => leaveOrDelete("local_nttchat_delete_group", t("deletegroup"), t("deleteconfirm")),
          children: t("deletegroup")
        },
        void 0,
        false,
        {
          fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
          lineNumber: 174,
          columnNumber: 21
        },
        this
      ) : null
    ] }, void 0, true, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 168,
      columnNumber: 13
    }, this),
    picker ? /* @__PURE__ */ jsxDEV(PeoplePicker, { onClose: () => setPicker(false), options: {
      title: t("searchmembers"),
      multiple: true,
      confirm: t("add"),
      exclude: group.members.map((m) => m.id),
      onFound: /* @__PURE__ */ __name((users) => store.rememberUsers(users), "onFound"),
      onDone: /* @__PURE__ */ __name(async (users) => {
        await host.call("local_nttchat_add_members", { groupid: cid, userids: users.map((u) => u.id) });
        await reload();
      }, "onDone")
    } }, void 0, false, {
      fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
      lineNumber: 179,
      columnNumber: 17
    }, this) : null
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/DetailsPanel.tsx",
    lineNumber: 117,
    columnNumber: 9
  }, this);
}
__name(DetailsPanel, "DetailsPanel");
export {
  DetailsPanel
};
//# sourceMappingURL=DetailsPanel.dev.js.map
