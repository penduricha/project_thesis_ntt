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
 * Trang "Nhóm chat". Moodle gắn component này vào templates/groups.mustache (data-react-component), props lấy từ index.php.
 *
 * @module     local_nttchat/groups/GroupsPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useState, type ReactElement} from 'react';
import {createHost, loadStrings, reportError} from '../host';
import {GROUPS_STRINGS} from '../strings';
import {makeTranslate} from '../util';
import {createGroupsApp, type GroupsProps} from './GroupsApp';

export default function GroupsPage(props: GroupsProps) {
    const [app, setApp] = useState<ReactElement | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async() => {
            const [host, strings] = await Promise.all([createHost(), loadStrings(GROUPS_STRINGS)]);
            if (!cancelled) {
                setApp(createGroupsApp(host, props, makeTranslate(strings)));
            }
        })().catch(reportError);
        return () => {
            cancelled = true;
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return app;
}
