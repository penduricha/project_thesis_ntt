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
 * Thành phần giao diện dùng chung (chuỗi dịch, ảnh đại diện, chip...).
 *
 * @module     local_nttchat/ui/shared
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {createContext, memo, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import type {Host, Translate} from '../types';
import {DEFAULT_AVATAR, hue, initials} from '../util';
import {IconGroup} from './icons';

/** Mọi thành phần cần: hàm dịch, host Moodle, locale. */
export interface Env {
    host: Host;
    t: Translate;
    locale: string | undefined;
}

export const EnvContext = createContext<Env | null>(null);

export const useEnv = (): Env => {
    const env = useContext(EnvContext);
    if (!env) {
        throw new Error('EnvContext chưa được cung cấp');
    }
    return env;
};

interface AvatarProps {
    name: string;
    url?: string | null;
    size?: 's' | 'm' | 'l';
    group?: boolean;
    gap?: boolean;
    children?: ReactNode;
}

/** Ảnh đại diện tròn: ảnh thật nếu có, không thì chữ cái đầu trên nền màu theo tên (cũng là phương án khi ảnh lỗi). */
export const Avatar = memo(({name, url, size = 'm', group = false, gap = false, children}: AvatarProps) => {
    const [broken, setBroken] = useState(false);
    useEffect(() => setBroken(false), [url]);
    const showImage = Boolean(url) && !DEFAULT_AVATAR.test(url as string) && !broken;
    return (
        <span className={`nttchat-avatar nttchat-avatar--${size}${gap ? ' is-gap' : ''}`} aria-hidden="true"
              style={{'--h': hue(name)} as React.CSSProperties}>
            {gap ? null : showImage ?
                <img src={url as string} alt="" loading="lazy" onError={() => setBroken(true)}/> :
                group ? <IconGroup/> : initials(name)}
            {children}
        </span>
    );
});
Avatar.displayName = 'Avatar';

/** Gọi hàm khi bấm phím Esc (dùng cho hộp thoại tự dựng). */
export const useEscape = (fn: () => void): void => {
    const ref = useRef(fn);
    ref.current = fn;
    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                ref.current();
            }
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, []);
};

/** Chạy thao tác bất đồng bộ và báo lỗi bằng hộp thoại chuẩn của Moodle. */
export const useSafely = () => {
    const {host} = useEnv();
    return async(work: () => Promise<unknown>): Promise<boolean> => {
        try {
            await work();
            return true;
        } catch (error) {
            host.notifyError(error);
            return false;
        }
    };
};
