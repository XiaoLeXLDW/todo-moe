#!/usr/bin/env bash
set -euo pipefail

# Set up the Android SDK in GitHub Actions without relying on a JavaScript action.
# This mirrors the small subset of behavior we need from android-actions/setup-android:
# ensure a compatible cmdline-tools version is present, accept licenses, install the
# requested packages, and export the SDK paths for subsequent steps.

cmdline_tools_version="${ANDROID_CMDLINE_TOOLS_VERSION:-12266719}"
cmdline_tools_short_version="${ANDROID_CMDLINE_TOOLS_SHORT_VERSION:-16.0}"
# The legacy `tools` package was removed from Google's repository. The script
# installs cmdline-tools itself above, so the only safe default package needed
# by workflows that do not provide an explicit list is platform-tools.
sdk_packages="${ANDROID_SDK_PACKAGES:-platform-tools}"
android_sdk_root="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/usr/local/lib/android/sdk}}"

cmdline_tools_dir="${android_sdk_root}/cmdline-tools/${cmdline_tools_short_version}"
sdkmanager_bin="${cmdline_tools_dir}/bin/sdkmanager"
latest_cmdline_tools_dir="${android_sdk_root}/cmdline-tools/latest"

has_requested_tools() {
    [[ -x "$1/bin/sdkmanager" && -f "$1/source.properties" ]] &&
        grep -Fxq "Pkg.Revision=${cmdline_tools_short_version}" "$1/source.properties"
}

mkdir -p "${android_sdk_root}/cmdline-tools"

if ! has_requested_tools "${cmdline_tools_dir}"; then
    if has_requested_tools "${latest_cmdline_tools_dir}"; then
        sdkmanager_bin="${latest_cmdline_tools_dir}/bin/sdkmanager"
    else
        # https://dl.google.com/android/repository/repository2-3.xml identifies
        # Linux 12266719 by size (165618711) and SHA-1 (47e61d3bb57b5e907a74f225a767a767a8b4d7a5).
        # Pin the SHA-256 of the same archive before extraction.
        if [[ "${cmdline_tools_version}" == 12266719 ]]; then
            archive_sha256="3fab261d5219d582321db0c5670b3bbafd563096bce3f6277eb358807fc15f6e"
        else
            archive_sha256="${ANDROID_CMDLINE_TOOLS_SHA256:-}"
        fi
        if [[ ! "${archive_sha256}" =~ ^[[:xdigit:]]{64}$ ]]; then
            echo "Set ANDROID_CMDLINE_TOOLS_SHA256 to the pinned SHA-256 for build ${cmdline_tools_version}" >&2
            exit 1
        fi
        archive_url="https://dl.google.com/android/repository/commandlinetools-linux-${cmdline_tools_version}_latest.zip"
        temp_dir="$(mktemp -d)"
        archive_path="${temp_dir}/commandlinetools.zip"
        trap 'rm -rf "${temp_dir}"' EXIT

        curl -fsSL "${archive_url}" -o "${archive_path}"
        printf '%s  %s\n' "${archive_sha256}" "${archive_path}" | sha256sum --check --strict
        unzip -q -o "${archive_path}" -d "${temp_dir}"

        rm -rf "${cmdline_tools_dir}"
        mv "${temp_dir}/cmdline-tools" "${cmdline_tools_dir}"
        sdkmanager_bin="${cmdline_tools_dir}/bin/sdkmanager"
    fi
fi

touch "${android_sdk_root}/repositories.cfg"

export ANDROID_HOME="${android_sdk_root}"
export ANDROID_SDK_ROOT="${android_sdk_root}"
export PATH="$(dirname "${sdkmanager_bin}"):${PATH}"

if [ -n "${GITHUB_ENV:-}" ]; then
    echo "ANDROID_HOME=${android_sdk_root}" >> "${GITHUB_ENV}"
    echo "ANDROID_SDK_ROOT=${android_sdk_root}" >> "${GITHUB_ENV}"
fi

if [ -n "${GITHUB_PATH:-}" ]; then
    echo "$(dirname "${sdkmanager_bin}")" >> "${GITHUB_PATH}"
fi

printf 'y\ny\ny\ny\ny\ny\ny\ny\ny\ny\n' | "${sdkmanager_bin}" --licenses >/dev/null

for sdk_package in ${sdk_packages}; do
    "${sdkmanager_bin}" "${sdk_package}"
done

if [ -d "${android_sdk_root}/platform-tools" ]; then
    export PATH="${android_sdk_root}/platform-tools:${PATH}"
    if [ -n "${GITHUB_PATH:-}" ]; then
        echo "${android_sdk_root}/platform-tools" >> "${GITHUB_PATH}"
    fi
fi
