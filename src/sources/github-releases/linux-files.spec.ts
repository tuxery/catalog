import { describe, expect, it } from "vitest";
import { isAppImageRepack, linuxFiles } from "./linux-files";

describe("linuxFiles", () => {
  it("lists each Linux format once, whatever the case or architecture", () => {
    expect(
      linuxFiles([
        "app_1.0_amd64.deb",
        "app_1.0_arm64.deb",
        "App-1.0.AppImage",
        "app.flatpak",
        "app-1.0.x86_64.rpm",
        "App-1.0.dmg",
      ]),
    ).toEqual(["appimage", "flatpak", "deb", "rpm"]);
  });

  it("ignores source RPMs, zsync files and signatures", () => {
    expect(linuxFiles(["app-1.0.src.rpm", "App.AppImage.zsync", "app.deb.sha256"])).toEqual([]);
  });

  it("ignores the .deb files of jailbroken iPhones and Android", () => {
    expect(
      linuxFiles([
        "wiki.qaq.trapp_iphoneos-arm64.deb",
        "tweak_1.0_rootless.deb",
        "tool-termux_aarch64.deb",
        "App-iOS.deb",
      ]),
    ).toEqual([]);
    expect(linuxFiles(["audios_1.0_amd64.deb"])).toEqual(["deb"]);
  });
});

describe("linuxFiles under a jailbreak topic", () => {
  it("takes a lone .deb for an iPhone's, not a .deb next to another format", () => {
    expect(linuxFiles(["UTM.deb"], ["ios", "jailbreak"])).toEqual([]);
    expect(linuxFiles(["a.deb", "a.rpm"], ["jailbreak"])).toEqual(["deb", "rpm"]);
    expect(linuxFiles(["a.deb"], ["ios"])).toEqual(["deb"]);
  });
});

describe("isAppImageRepack", () => {
  it.each([
    ["Ventoy_AppImage", "Ventoy in AppImage "],
    ["OBS-Studio-AppImage", ""],
    ["xemu-AppImage-Enhanced", ""],
    ["MasterPDFEditor_AppImage_4", ""],
    ["mpv-builds", "Unofficial AppImage of mpv [Maintainer=@x]"],
    ["discord-builds", "AppImage builds for Discord Stable"],
    ["android-studio", "Android Studio as AppImages."],
  ])("spots %s (%s)", (name, description) => {
    expect(isAppImageRepack(name, description)).toBe(true);
  });

  it.each([
    ["AppImageUpdater", "AppImage Updater for Humans built with QML"],
    ["appimage-vault", "Find, install and update Linux AppImages from GitHub (early beta)"],
    ["slipway", "GitHub Desktop for Linux, done natively: a 7.7 MB AppImage instead of Electron"],
    ["image-viewer", "A fast, minimal image viewer for Linux, distributed as an AppImage."],
    ["whatRust", "Unofficial WhatsApp desktop client"],
  ])("leaves %s alone", (name, description) => {
    expect(isAppImageRepack(name, description)).toBe(false);
  });
});
