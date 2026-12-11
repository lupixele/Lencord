/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useT } from "@api/i18n";
import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { DeleteIcon, RestartIcon } from "@components/Icons";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { Switch } from "@components/Switch";
import { classNameFactory } from "@utils/css";
import { classes } from "@utils/misc";
import { useEffect, useState } from "@webpack/common";

import {
    cloneKeybind,
    createEmptyKeybind,
    formatKeybind,
    isModifierCode,
    Keybind,
    KEYBIND_ACTIONS,
    KeybindAction,
    setRecordingKeybind
} from "./actions";
import { settings } from "./settings";

const cl = classNameFactory("vc-keybinds-");

interface KeybindRowProps {
    action: KeybindAction;
    keybind: Keybind;
    isRecording: boolean;
    onStartRecording: () => void;
    onStopRecording: () => void;
    onUpdate: (next: Keybind) => void;
}

function KeybindRow({
    action,
    keybind,
    isRecording,
    onStartRecording,
    onStopRecording,
    onUpdate
}: KeybindRowProps) {
    const { t } = useT();

    useEffect(() => {
        if (!isRecording) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            e.preventDefault();
            e.stopPropagation();

            if (isModifierCode(e.code)) return;

            const hasModifier = e.ctrlKey || e.altKey || e.shiftKey || e.metaKey;

            if (!hasModifier && e.code === "Escape") {
                onStopRecording();
                return;
            }

            if (!hasModifier && (e.code === "Backspace" || e.code === "Delete")) {
                onUpdate(createEmptyKeybind());
                onStopRecording();
                return;
            }

            onUpdate({
                enabled: true,
                code: e.code,
                ctrl: e.ctrlKey,
                shift: e.shiftKey,
                alt: e.altKey,
                meta: e.metaKey
            });
            onStopRecording();
        };

        const handleBlur = () => onStopRecording();

        window.addEventListener("keydown", handleKeyDown, { capture: true });
        window.addEventListener("blur", handleBlur);

        return () => {
            window.removeEventListener("keydown", handleKeyDown, { capture: true });
            window.removeEventListener("blur", handleBlur);
        };
    }, [isRecording, onStopRecording, onUpdate]);

    return (
        <Card className={cl("row")}>
            <div className={cl("row-info")}>
                <Paragraph size="md" weight="medium">{t(action.name)}</Paragraph>
                <Paragraph size="sm" className={cl("row-desc")}>{t(action.description)}</Paragraph>
            </div>

            <div className={cl("row-controls")}>
                <button
                    type="button"
                    className={classes(cl("recorder"), isRecording && cl("recorder-active"))}
                    onClick={isRecording ? onStopRecording : onStartRecording}
                    title={isRecording ? t("Press a key combination (Esc to cancel)") : t("Click to set keybind")}
                >
                    {isRecording ? t("Press keys...") : formatKeybind(keybind)}
                </button>

                <Button
                    variant="secondary"
                    size="iconOnly"
                    disabled={!keybind.code}
                    aria-label={`${t("Clear keybind")}: ${t(action.name)}`}
                    title={t("Clear keybind")}
                    onClick={() => {
                        onStopRecording();
                        onUpdate(createEmptyKeybind());
                    }}
                >
                    <DeleteIcon width={16} height={16} />
                </Button>

                <Button
                    variant="secondary"
                    size="iconOnly"
                    aria-label={`${t("Reset to default")}: ${t(action.name)}`}
                    title={t("Reset to default")}
                    onClick={() => {
                        onStopRecording();
                        onUpdate(cloneKeybind(action.defaultKeybind));
                    }}
                >
                    <RestartIcon width={16} height={16} />
                </Button>

                <Switch
                    checked={keybind.enabled && Boolean(keybind.code)}
                    disabled={!keybind.code}
                    onChange={enabled => onUpdate({ ...cloneKeybind(keybind), enabled })}
                />
            </div>
        </Card>
    );
}

export function KeybindSettings() {
    const { t } = useT();
    const { keybinds } = settings.use(["keybinds"]);
    const [recordingId, setRecordingId] = useState<string | null>(null);

    useEffect(() => {
        setRecordingKeybind(recordingId !== null);
        return () => setRecordingKeybind(false);
    }, [recordingId]);

    const visibleActions = KEYBIND_ACTIONS.filter(action => action.available?.() ?? true);

    return (
        <section className={Margins.top8}>
            <Heading tag="h4">{t("Keybinds")}</Heading>
            <Paragraph size="sm" className={classes(Margins.bottom8, cl("subtitle"))}>
                {t("Click a shortcut pill and press a key combination. Press Esc to cancel, or Backspace/Delete to clear.")}
            </Paragraph>

            <Flex flexDirection="column" gap="0.5em">
                {visibleActions.map(action => {
                    const current = keybinds[action.id] ?? action.defaultKeybind;

                    return (
                        <KeybindRow
                            key={action.id}
                            action={action}
                            keybind={current}
                            isRecording={recordingId === action.id}
                            onStartRecording={() => setRecordingId(action.id)}
                            onStopRecording={() => setRecordingId(prev => (prev === action.id ? null : prev))}
                            onUpdate={next => {
                                settings.store.keybinds[action.id] = cloneKeybind(next);
                            }}
                        />
                    );
                })}
            </Flex>
        </section>
    );
}
