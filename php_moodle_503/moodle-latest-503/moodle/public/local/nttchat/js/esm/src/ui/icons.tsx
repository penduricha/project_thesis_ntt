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
 * Bộ biểu tượng SVG dùng chung của giao diện chat.
 *
 * @module     local_nttchat/ui/icons
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import type {ReactElement} from 'react';

interface IconProps {
    size?: number | string;
    width?: number | string;
    height?: number | string;
}

const Svg = ({size, width, height, children}: IconProps & {children: ReactElement}) => (
    <svg viewBox="0 0 24 24" width={width ?? size ?? 20} height={height ?? size ?? 20} aria-hidden="true">{children}</svg>
);

const stroke = {fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const};

export const IconClose = (p: IconProps) => (
    <Svg size={18} {...p}><path {...stroke} strokeWidth="2" d="M6 6l12 12M18 6 6 18"/></Svg>
);

export const IconGroup = (p: IconProps) => (
    <Svg width="55%" height="55%" {...p}>
        <path {...stroke} strokeWidth="1.9"
              d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>
    </Svg>
);

export const IconNewChat = (p: IconProps) => (
    <Svg {...p}><path {...stroke} strokeWidth="1.8" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></Svg>
);

export const IconNewGroup = (p: IconProps) => (
    <Svg {...p}>
        <path {...stroke} strokeWidth="1.8"
              d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6"/>
    </Svg>
);

export const IconSearch = (p: IconProps) => (
    <Svg size={18} {...p}>
        <path {...stroke} strokeWidth="1.8" d="m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z"/>
    </Svg>
);

export const IconEmpty = () => (
    <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true">
        <path {...stroke} strokeWidth="2.5"
              d="M10 14h44a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H30l-12 10V44h-8a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4ZM20 26h24M20 34h14"/>
    </svg>
);

export const IconBack = (p: IconProps) => (
    <Svg size={22} {...p}><path {...stroke} strokeWidth="2" d="m15 18-6-6 6-6"/></Svg>
);

export const IconInfo = (p: IconProps) => (
    <Svg {...p}><path {...stroke} strokeWidth="1.8" d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01"/></Svg>
);

export const IconDown = (p: IconProps) => (
    <Svg size={16} {...p}><path {...stroke} strokeWidth="2.2" d="M12 5v14M5 12l7 7 7-7"/></Svg>
);

export const IconSend = (p: IconProps) => (
    <Svg {...p}><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12.6 2-12.6 2z"/></Svg>
);
