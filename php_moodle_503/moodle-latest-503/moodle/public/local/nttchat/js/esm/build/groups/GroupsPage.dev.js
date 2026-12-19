var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
/**
 * Trang "Nhóm chat". Moodle gắn component này vào templates/groups.mustache (data-react-component), props lấy từ index.php.
 *
 * @module     local_nttchat/groups/GroupsPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useEffect, useState } from "react";
import { createHost, loadStrings, reportError } from "../host";
import { GROUPS_STRINGS } from "../strings";
import { makeTranslate } from "../util";
import { createGroupsApp } from "./GroupsApp";
function GroupsPage(props) {
  const [app, setApp] = useState(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [host, strings] = await Promise.all([createHost(), loadStrings(GROUPS_STRINGS)]);
      if (!cancelled) {
        setApp(createGroupsApp(host, props, makeTranslate(strings)));
      }
    })().catch(reportError);
    return () => {
      cancelled = true;
    };
  }, []);
  return app;
}
__name(GroupsPage, "GroupsPage");
export {
  GroupsPage as default
};
//# sourceMappingURL=GroupsPage.dev.js.map
