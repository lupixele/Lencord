/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { t, useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Flex } from "@components/Flex";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import { RestAPI, showToast } from "@webpack/common";

const logger = new Logger("HypeSquad");

const HOUSES = [
    { id: 1, label: "Bravery" },
    { id: 2, label: "Brilliance" },
    { id: 3, label: "Balance" }
] as const;

async function setHypeSquadHouse(houseId: number): Promise<string> {
    try {
        if (houseId === 0) {
            await RestAPI.del({ url: "/hypesquad/online" });
            const msg = t("Left HypeSquad house.");
            showToast({ text: msg, variant: "success" });
            return msg;
        }
        await RestAPI.post({
            url: "/hypesquad/online",
            body: { house_id: houseId }
        });
        const label = HOUSES.find(h => h.id === houseId)?.label ?? String(houseId);
        const msg = t("Joined HypeSquad {house}.", { house: t(label) });
        showToast({ text: msg, variant: "success" });
        return msg;
    } catch (err) {
        logger.error("Failed to update HypeSquad house", err);
        const msg = t("Failed to change HypeSquad house (Discord rate-limits house changes).");
        showToast({ text: msg, variant: "critical" });
        return msg;
    }
}

function HypeSquadButtons() {
    const { t } = useT();
    return (
        <Flex gap="8px" flexWrap="wrap">
            {HOUSES.map(h => (
                <Button key={h.id} variant="secondary" onClick={() => void setHypeSquadHouse(h.id)}>
                    {t("Join {house}", { house: t(h.label) })}
                </Button>
            ))}
            <Button variant="dangerPrimary" onClick={() => void setHypeSquadHouse(0)}>
                {t("Leave HypeSquad")}
            </Button>
        </Flex>
    );
}

const settings = definePluginSettings({
    houseButtons: {
        type: OptionType.COMPONENT,
        component: () => <HypeSquadButtons />
    }
});

export default definePlugin({
    name: "HypeSquad",
    description: "Join or leave a HypeSquad house (Bravery, Brilliance, Balance) from settings or /hypesquad. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Customisation", "Commands", "Utility"],
    searchTerms: ["hypesquad", "bravery", "brilliance", "balance"],
    settings,

    commands: [
        {
            name: "hypesquad",
            description: "Join or leave a HypeSquad house",
            inputType: ApplicationCommandInputType.BUILT_IN,
            options: [
                {
                    name: "house",
                    description: "Select a HypeSquad house or leave",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                    choices: [
                        { name: "Bravery", label: "Bravery", value: "1" },
                        { name: "Brilliance", label: "Brilliance", value: "2" },
                        { name: "Balance", label: "Balance", value: "3" },
                        { name: "Leave HypeSquad", label: "Leave HypeSquad", value: "0" }
                    ]
                }
            ],
            async execute(opts, ctx) {
                const houseId = Number(findOption(opts, "house", "0"));
                const result = await setHypeSquadHouse(houseId);
                sendBotMessage(ctx.channel.id, { content: result });
            }
        }
    ]
});
