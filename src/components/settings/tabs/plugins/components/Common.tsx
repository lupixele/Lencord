/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { t, useT } from "@api/i18n";
import { Paragraph } from "@components/Paragraph";
import { classNameFactory } from "@utils/css";
import { classes } from "@utils/misc";
import { DefinedSettings, PluginSettingDefCommon } from "@utils/types";
import { useEffect, useState } from "@webpack/common";
import { PropsWithChildren } from "react";

export const cl = classNameFactory("vc-plugins-setting-");

interface SettingBaseProps<T> {
    setting: T;
    onChange(newValue: any): void;
    pluginSettings: {
        [setting: string]: any;
        enabled: boolean;
    };
    id: string;
    definedSettings: DefinedSettings;
    closePluginSettings(): void;
}

export type SettingProps<T extends PluginSettingDefCommon> = SettingBaseProps<T>;
export type ComponentSettingProps<T extends Omit<PluginSettingDefCommon, "description" | "placeholder">> = SettingBaseProps<T>;

// Local state that resets whenever the stored value changes, e.g. when a setting is changed from outside the settings modal
export function useSettingState<T>(value: T) {
    const [state, setState] = useState(value);
    useEffect(() => setState(value), [value]);

    return [state, setState] as const;
}

export function resolveError(isValidResult: boolean | string) {
    if (typeof isValidResult === "string") return t(isValidResult);

    return isValidResult ? null : t("Invalid input provided");
}

interface SettingsSectionProps extends PropsWithChildren {
    name?: string;
    id: string;
    description: string;
    error?: string | null;
    inlineSetting?: boolean;
    tag?: "label" | "div";
}

export function SettingsSection({ tag: Tag = "div", name, id, description, error, inlineSetting, children }: SettingsSectionProps) {
    const { t, tSettingTitle } = useT();

    return (
        <Tag className={cl("section")}>
            <div className={classes(cl("content"), inlineSetting && cl("inline"))}>
                <div className={cl("label")}>
                    <Paragraph size="md" weight="medium" className={cl("title")}>{tSettingTitle(id, name)}</Paragraph>
                    {description && <Paragraph className={cl("description")}>{t(description)}</Paragraph>}
                </div>
                {children}
            </div>
            {error && <Paragraph className={cl("error")}>{error}</Paragraph>}
        </Tag>
    );
}
