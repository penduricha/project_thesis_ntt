// src/PrivateFilesView.tsx
import { useEffect, useState } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
function PrivateFilesView({ clientId, label }) {
  const [overflow, setOverflow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const manager = document.getElementById(`filemanager-${clientId}`);
    const content = manager?.querySelector(".fp-content");
    if (!manager || !content || document.body.id !== "page-user-files") {
      return;
    }
    const update = () => setOverflow(content.scrollHeight > content.clientHeight + 1);
    const resize = new ResizeObserver(update);
    const mutation = new MutationObserver(update);
    resize.observe(content);
    mutation.observe(content, { childList: true, subtree: true, attributes: true });
    update();
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, [clientId]);
  useEffect(() => {
    const manager = document.getElementById(`filemanager-${clientId}`);
    manager?.classList.toggle("ntt-files-expanded", expanded);
    return () => manager?.classList.remove("ntt-files-expanded");
  }, [clientId, expanded]);
  if (!overflow && !expanded) return null;
  return /* @__PURE__ */ jsxDEV(
    "button",
    {
      className: "ntt-files-expand",
      type: "button",
      "aria-pressed": expanded,
      "aria-controls": `filemanager-${clientId}`,
      onClick: () => setExpanded((value) => !value),
      children: label
    },
    void 0,
    false,
    {
      fileName: "src/PrivateFilesView.tsx",
      lineNumber: 39,
      columnNumber: 12
    },
    this
  );
}
export {
  PrivateFilesView as default
};
/** Presentation-only expansion for an overflowing private file list.
 * @module theme_ntt/PrivateFilesView
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=PrivateFilesView.dev.js.map
