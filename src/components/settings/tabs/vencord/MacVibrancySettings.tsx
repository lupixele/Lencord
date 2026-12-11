/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useT } from "@api/i18n";
import { useSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { Heading } from "@components/Heading";
import { Margins } from "@components/margins";
import { IS_MAC } from "@utils/constants";
import { identity } from "@utils/misc";
import { Select } from "@webpack/common";

export function MacOSVibrancySettings() {
    const { t } = useT();
    const settings = useSettings(["macosVibrancyStyle"]);

    if (!IS_MAC || IS_WEB) return null;

    return (
        <ErrorBoundary noop>
            <Heading className={Margins.bottom8}>{t("MacOS Window vibrancy style (requires restart)")}</Heading>
            <Select
                className={Margins.bottom20}
                placeholder={t("Window vibrancy style")}
                options={[
                    // Sorted from most opaque to most transparent
                    {
                        label: t("No vibrancy"), value: undefined
                    },
                    {
                        label: t("Under Page (window tinting)"),
                        value: "under-page"
                    },
                    {
                        label: t("Content"),
                        value: "content"
                    },
                    {
                        label: t("Window"),
                        value: "window"
                    },
                    {
                        label: t("Selection"),
                        value: "selection"
                    },
                    {
                        label: t("Titlebar"),
                        value: "titlebar"
                    },
                    {
                        label: t("Header"),
                        value: "header"
                    },
                    {
                        label: t("Sidebar"),
                        value: "sidebar"
                    },
                    {
                        label: t("Tooltip"),
                        value: "tooltip"
                    },
                    {
                        label: t("Menu"),
                        value: "menu"
                    },
                    {
                        label: t("Popover"),
                        value: "popover"
                    },
                    {
                        label: t("Fullscreen UI (transparent but slightly muted)"),
                        value: "fullscreen-ui"
                    },
                    {
                        label: t("HUD (Most transparent)"),
                        value: "hud"
                    },
                ]}
                select={v => settings.macosVibrancyStyle = v}
                isSelected={v => settings.macosVibrancyStyle === v}
                serialize={identity}
            />
        </ErrorBoundary>
    );
}
