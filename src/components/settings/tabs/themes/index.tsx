/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import "./styles.css";

import { useT } from "@api/i18n";
import { Settings, useSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { Link } from "@components/Link";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { getStylusWebStoreUrl } from "@utils/web";
import { React, TabBar, useState } from "@webpack/common";

import { CspErrorCard } from "./CspErrorCard";
import { LocalThemesTab } from "./LocalThemesTab";
import { OnlineThemesTab } from "./OnlineThemesTab";

const enum ThemeTab {
    LOCAL,
    ONLINE
}

function ThemesTab() {
    const { t } = useT();
    const [currentTab, setCurrentTab] = useState(ThemeTab.LOCAL);
    const { useThemes } = useSettings(["useThemes"]);

    return (
        <SettingsTab>
            <TabBar
                type="top"
                look="brand"
                className="vc-settings-tab-bar"
                selectedItem={currentTab}
                onItemSelect={setCurrentTab}
            >
                <TabBar.Item
                    className="vc-settings-tab-bar-item"
                    id={ThemeTab.LOCAL}
                >
                    {t("Local Themes")}
                </TabBar.Item>
                <TabBar.Item
                    className="vc-settings-tab-bar-item"
                    id={ThemeTab.ONLINE}
                >
                    {t("Online Themes")}
                </TabBar.Item>
            </TabBar>

            <Flex flexDirection="column" gap="1em">
                <CspErrorCard />

                {!useThemes && (
                    <Card variant="warning">
                        <Heading className={Margins.bottom8}>{t("Themes are disabled")}</Heading>
                        <Paragraph className={Margins.bottom8}>
                            {t("Local and Online themes are currently toggled off. Your enabled theme selections are preserved.")}
                        </Paragraph>
                        <Button size="small" onClick={() => { Settings.useThemes = true; }}>
                            {t("Re-enable Themes")}
                        </Button>
                    </Card>
                )}

                <Card variant="warning">
                    <Heading className={Margins.bottom8}>{t("Theme Performance")}</Heading>
                    <Paragraph>
                        {t("Themes and custom CSS have the potential to cause major lag! If you experience performance issues, try disabling your themes and CSS to see if they're the cause. The most common cause of lag is the :has() operator.")}
                    </Paragraph>
                </Card>

                {currentTab === ThemeTab.LOCAL && <LocalThemesTab />}
                {currentTab === ThemeTab.ONLINE && <OnlineThemesTab />}
            </Flex>
        </SettingsTab>
    );
}

function UserscriptThemesTab() {
    const { t } = useT();

    return (
        <SettingsTab>
            <Card variant="danger">
                <Heading className={Margins.bottom8}>{t("Themes are not supported on the Userscript!")}</Heading>

                <Paragraph>
                    {t("You can instead install themes with the Stylus extension!")} (<Link href={getStylusWebStoreUrl()}>Stylus</Link>)
                </Paragraph>
            </Card>
        </SettingsTab>
    );
}

export default IS_USERSCRIPT
    ? wrapTab(UserscriptThemesTab, "Themes")
    : wrapTab(ThemesTab, "Themes");
