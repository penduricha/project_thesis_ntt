// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

/**
 * Quiz attempt: change page without the page-load flash.
 *
 * Lifecycle (React owns when this runs, quizPagerEngine.ts owns what it does):
 *  - mount:   the engine attaches to #responseform (only on mod/quiz/attempt.php, only when the page uses nothing
 *             the engine cannot restart), nothing is rendered for sighted users;
 *  - update:  every page change is announced to screen readers through the live region below, and a failed request
 *             switches Moodle's own "connection error" message on (the answers stay in the form);
 *  - unmount: listeners are removed and the message is hidden again.
 *
 * Without this script quiz pages change the usual way (full reload).
 *
 * @module theme_ntt/QuizPager
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {useEffect, useState} from 'react';
import {createPager} from './quizPagerEngine';

const setConnectionError = (visible: boolean) => {
    const box = document.getElementById('connection-error');
    if (box) {
        box.style.display = visible ? 'block' : 'none';
    }
};

export default function QuizPager() {
    const [announcement, setAnnouncement] = useState('');
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const dispose = createPager({announce: setAnnouncement, fail: setFailed});
        return () => dispose?.();
    }, []);

    useEffect(() => {
        setConnectionError(failed);
        return () => setConnectionError(false);
    }, [failed]);

    return (
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
            {announcement}
        </div>
    );
}
