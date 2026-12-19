var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Ô tìm và chọn người dùng (dùng khi nhắn riêng, tạo nhóm, thêm thành viên).
 *
 * @module     local_nttchat/ui/PeoplePicker
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { debounce } from "../util";
import { IconClose } from "./icons";
import { Avatar, useEnv } from "./shared";
const SEARCH_DELAY = 280;
const SEARCH_MIN = 2;
function PeoplePicker({ options, onClose }) {
  const { host, t } = useEnv();
  const dialog = useRef(null);
  const searchBox = useRef(null);
  const nameBox = useRef(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [chosen, setChosen] = useState(/* @__PURE__ */ new Map());
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const exclude = useMemo(() => new Set(options.exclude || []), [options.exclude]);
  const onFound = useRef(options.onFound);
  onFound.current = options.onFound;
  useEffect(() => {
    const d = dialog.current;
    if (!d.open) {
      d.showModal();
    }
    (nameBox.current || searchBox.current)?.focus();
    return () => {
      if (d.open) {
        d.close();
      }
    };
  }, []);
  const search = useMemo(() => debounce(async (text) => {
    const ticket = latest.current;
    if (text.length < SEARCH_MIN) {
      return;
    }
    try {
      const result = await host.call("local_nttchat_search_users", { query: text }, true);
      if (ticket !== latest.current) {
        return;
      }
      setFailed(false);
      setSearching(false);
      setFound(result.users);
      if (onFound.current) {
        onFound.current(result.users);
      }
    } catch (error) {
      if (ticket === latest.current) {
        setFailed(true);
        setSearching(false);
      }
    }
  }, SEARCH_DELAY), [host]);
  useEffect(() => () => search.cancel(), [search]);
  const visible = (found || []).filter((u) => !exclude.has(u.id));
  const canConfirm = chosen.size > 0 && (!options.withName || name.trim() !== "") && !busy;
  const run = /* @__PURE__ */ __name(async (users) => {
    setBusy(true);
    try {
      await options.onDone(users, name.trim());
      onClose();
    } catch (error) {
      host.notifyError(error);
      setBusy(false);
    }
  }, "run");
  const choose = /* @__PURE__ */ __name((user) => {
    if (!options.multiple) {
      if (!busy) {
        run([user]);
      }
      return;
    }
    setChosen((previous) => {
      const next = new Map(previous);
      next.set(user.id, user);
      return next;
    });
  }, "choose");
  const unchoose = /* @__PURE__ */ __name((id) => setChosen((previous) => {
    const next = new Map(previous);
    next.delete(id);
    return next;
  }), "unchoose");
  let hint = "";
  if (failed) {
    hint = t("chatloaderror");
  } else if (searching) {
    hint = "";
  } else if (found === null) {
    hint = t("chatpickerempty");
  } else if (visible.length === 0) {
    hint = t("nosearchresults");
  }
  return /* @__PURE__ */ jsxDEV(
    "dialog",
    {
      className: "nttchat-dialog",
      ref: dialog,
      "aria-label": options.title,
      onClose,
      onCancel: (event) => {
        event.preventDefault();
        onClose();
      },
      children: [
        /* @__PURE__ */ jsxDEV("div", { className: "nttchat-dialog__head", children: [
          /* @__PURE__ */ jsxDEV("h2", { children: options.title }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 153,
            columnNumber: 17
          }, this),
          /* @__PURE__ */ jsxDEV("button", { type: "button", className: "nttchat-iconbtn", "aria-label": t("cancel"), onClick: onClose, children: /* @__PURE__ */ jsxDEV(IconClose, {}, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 154,
            columnNumber: 110
          }, this) }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 154,
            columnNumber: 17
          }, this)
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
          lineNumber: 152,
          columnNumber: 13
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "nttchat-dialog__body", children: [
          options.withName ? /* @__PURE__ */ jsxDEV(
            "input",
            {
              type: "text",
              className: "form-control",
              maxLength: 100,
              ref: nameBox,
              value: name,
              placeholder: t("groupnameplaceholder"),
              "aria-label": t("groupname"),
              onChange: (e) => setName(e.target.value)
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 158,
              columnNumber: 21
            },
            this
          ) : null,
          /* @__PURE__ */ jsxDEV(
            "input",
            {
              type: "search",
              className: "form-control",
              ref: searchBox,
              value: query,
              autoComplete: "off",
              placeholder: t("chatpicker"),
              "aria-label": t("chatpicker"),
              onChange: (e) => {
                const text = e.target.value.trim();
                latest.current++;
                setQuery(e.target.value);
                setFound(null);
                setFailed(false);
                setSearching(text.length >= SEARCH_MIN);
                search(text);
              }
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 161,
              columnNumber: 17
            },
            this
          ),
          options.multiple ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-picker__chips", children: [...chosen.values()].map((u) => /* @__PURE__ */ jsxDEV("span", { className: "nttchat-chip", children: [
            u.fullname,
            /* @__PURE__ */ jsxDEV("button", { type: "button", "aria-label": t("remove"), onClick: () => unchoose(u.id), children: "\xD7" }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 177,
              columnNumber: 33
            }, this)
          ] }, u.id, true, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 175,
            columnNumber: 29
          }, this)) }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 173,
            columnNumber: 21
          }, this) : null,
          /* @__PURE__ */ jsxDEV("p", { className: "nttchat-picker__hint", hidden: hint === "", children: hint }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 181,
            columnNumber: 17
          }, this),
          /* @__PURE__ */ jsxDEV("ul", { className: "nttchat-picker__results", children: visible.map((u) => /* @__PURE__ */ jsxDEV("li", { children: /* @__PURE__ */ jsxDEV("button", { type: "button", className: "nttchat-picker__row", onClick: () => choose(u), children: [
            /* @__PURE__ */ jsxDEV(Avatar, { name: u.fullname, url: u.profileimageurlsmall, size: "s" }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 186,
              columnNumber: 33
            }, this),
            /* @__PURE__ */ jsxDEV("span", { children: u.fullname }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 187,
              columnNumber: 33
            }, this),
            chosen.has(u.id) ? /* @__PURE__ */ jsxDEV("span", { className: "nttchat-picker__tick", children: "\u2713" }, void 0, false, {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 188,
              columnNumber: 53
            }, this) : null
          ] }, void 0, true, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 185,
            columnNumber: 29
          }, this) }, u.id, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 184,
            columnNumber: 25
          }, this)) }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 182,
            columnNumber: 17
          }, this)
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
          lineNumber: 156,
          columnNumber: 13
        }, this),
        options.multiple ? /* @__PURE__ */ jsxDEV("div", { className: "nttchat-dialog__foot", children: [
          /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-secondary", onClick: onClose, children: t("cancel") }, void 0, false, {
            fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
            lineNumber: 196,
            columnNumber: 21
          }, this),
          /* @__PURE__ */ jsxDEV(
            "button",
            {
              type: "button",
              className: "btn btn-primary",
              disabled: !canConfirm,
              onClick: () => run([...chosen.values()]),
              children: options.confirm
            },
            void 0,
            false,
            {
              fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
              lineNumber: 197,
              columnNumber: 21
            },
            this
          )
        ] }, void 0, true, {
          fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
          lineNumber: 195,
          columnNumber: 17
        }, this) : null
      ]
    },
    void 0,
    true,
    {
      fileName: "public/local/nttchat/js/esm/src/ui/PeoplePicker.tsx",
      lineNumber: 147,
      columnNumber: 9
    },
    this
  );
}
__name(PeoplePicker, "PeoplePicker");
export {
  PeoplePicker
};
//# sourceMappingURL=PeoplePicker.dev.js.map
