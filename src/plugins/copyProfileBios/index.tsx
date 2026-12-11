/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { t } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { CopyIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { copyWithToast, fetchUserProfile } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import type { User } from "@vencord/discord-types";
import { Menu, showToast, UserProfileStore } from "@webpack/common";

const logger = new Logger("CopyProfileBios");

const settings = definePluginSettings({
    includePronouns: {
        type: OptionType.BOOLEAN,
        description: "Also add a Copy Pronouns menu item when the user has pronouns set",
        default: true,
    },
});

interface UserContextProps {
    user?: User;
}

async function resolveProfile(userId: string) {
    let profile = UserProfileStore.getUserProfile(userId);
    if (!profile) {
        try {
            await fetchUserProfile(userId);
            profile = UserProfileStore.getUserProfile(userId);
        } catch (err) {
            logger.error("Failed fetching user profile", err);
        }
    }
    return profile;
}

const patchUserContext: NavContextMenuPatchCallback = (children, { user }: UserContextProps) => {
    if (!user?.id) return;

    const cachedProfile = UserProfileStore.getUserProfile(user.id);
    const cachedPronouns = cachedProfile?.pronouns?.trim();

    children.push(
        <Menu.MenuItem
            id="lencord-copy-bio"
            label={t("Copy Bio")}
            icon={CopyIcon}
            action={async () => {
                const profile = await resolveProfile(user.id);
                const bio = profile?.bio?.trim();
                if (!bio) {
                    showToast({ text: t("This user has no bio."), variant: "default" });
                    return;
                }
                await copyWithToast(bio, t("Copied user bio!"));
            }}
        />
    );

    if (settings.store.includePronouns && cachedPronouns) {
        children.push(
            <Menu.MenuItem
                id="lencord-copy-pronouns"
                label={t("Copy Pronouns")}
                icon={CopyIcon}
                action={() => copyWithToast(cachedPronouns, t("Copied user pronouns!"))}
            />
        );
    }
};

export default definePlugin({
    name: "CopyProfileBios",
    authors: [Devs.lupixele, Devs.VenusPatches],
    description: "Adds Copy Bio (and optional Copy Pronouns) actions to user context menus.",
    tags: ["Utility", "Customisation"],
    settings,

    contextMenus: {
        "user-context": patchUserContext,
        "user-profile-overflow-menu": patchUserContext,
    },
});
