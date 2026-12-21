#!/usr/bin/env bash
set -euo pipefail

api=${1:?Android API level required}
name="peace-school-api$api"
image="system-images;android-$api;google_apis;x86_64"
evidence="$RUNNER_TEMP/$name"
sdkmanager_bin=$(find "$ANDROID_HOME/cmdline-tools" -type f -name sdkmanager | sort -V | tail -1)
test -n "$sdkmanager_bin"
sudo chmod 666 /dev/kvm
"$sdkmanager_bin" --sdk_root="$ANDROID_HOME" emulator "$image"

export ANDROID_USER_HOME="$evidence/android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
mkdir -p "$ANDROID_AVD_HOME"
printf 'no\n' | "$(dirname "$sdkmanager_bin")/avdmanager" create avd --force -n "$name" -k "$image" -p "$ANDROID_AVD_HOME/$name.avd"
emulator -list-avds | grep -Fx "$name"
emulator -avd "$name" -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect >"$evidence/emulator.log" 2>&1 &
export emulator_pid=$!
cleanup() {
  adb emu kill >/dev/null 2>&1 || true
  kill "$emulator_pid" 2>/dev/null || true
  wait "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT
timeout 240 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r")" = 1 ]; do kill -0 "$emulator_pid" || exit 1; sleep 2; done'
adb shell input keyevent 82
adb shell getprop ro.build.version.sdk | tr -d '\r' | grep -Fx "$api"
{
  adb shell dumpsys webviewupdate
  if [[ "$api" -eq 24 ]]; then
    adb shell dumpsys package com.google.android.webview | grep -E 'Package \[|versionName=' || true
    adb shell dumpsys package com.android.chrome | grep -E 'Package \[|versionName=' || true
  fi
} | tee "$evidence/webview.txt"
if [[ "$api" -ge 30 ]]; then
  adb shell cmd connectivity airplane-mode enable
fi
cd android
rm -rf app/build/outputs/androidTest-results/connected
status=0
# Android 7.0(API 24)은 소프트웨어 에뮬레이터라 느려서, 두 시험이 모두 통과한 뒤에도 4분을 넘겨 끊긴 일이 있음
# (12. 21. PR #33: "2 tests, 0 failed"를 찍은 직후 시간 초과). 그래서 7.0만 7분까지 기다림
limit=240; [[ "$api" == "24" ]] && limit=420
# 시험 단계·웹 콘솔 기록만 따로 받아 둠(7.0은 그래픽 경고가 기기 기록 버퍼를 금방 밀어내서 나중에 읽으면 사라짐)
adb logcat -c >/dev/null 2>&1 || true
adb logcat -v time -s PSB-QA:V chromium:V Capacitor/Console:V Capacitor:V TestRunner:V AndroidRuntime:E >"$evidence/qa-steps-api$api.log" 2>&1 &
qa_log_pid=$!
timeout --kill-after=15s "${limit}s" ./gradlew :app:connectedDebugAndroidTest --no-daemon \
  -Pandroid.testInstrumentationRunnerArguments.class=kr.busan.peaceschool.AppLaunchTest || status=$?
kill "$qa_log_pid" >/dev/null 2>&1 || true
if [[ "$status" -ne 0 ]]; then
  timeout 15s adb logcat -d -t 1000 >"$evidence/device-logcat.log" 2>&1 || true
  if [[ "$status" -eq 124 || "$status" -eq 137 ]]; then
    echo "::error::Android API $api instrumentation exceeded ${limit} seconds. See android-emulator-evidence."
    # 멈춘 앱의 스레드 상태를 작업 기록에 바로 남겨 원인을 볼 수 있게 한다
    echo "::group::Android API $api hang diagnostics"
    timeout 20s adb root >/dev/null 2>&1 || true
    sleep 2
    app_pid=$(timeout 10s adb shell pidof kr.busan.peaceschool 2>/dev/null | tr -d '\r' || true)
    echo "app pid: ${app_pid:-none}"
    timeout 10s adb shell dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|mFocusedActivity|ANR' || true
    if [[ -n "$app_pid" ]]; then
      timeout 10s adb shell kill -3 "$app_pid" >/dev/null 2>&1 || true
      sleep 4
      timeout 20s adb shell cat /data/anr/traces.txt 2>/dev/null | sed -n '1,220p' || true
    fi
    # 7.0 에뮬레이터는 eglCodecCommon 줄이 초당 수십 개 찍혀 다른 기록을 밀어내므로 빼고 봄
    echo "--- 시험 단계·웹 콘솔 기록(마지막 80줄) ---"
    tail -80 "$evidence/qa-steps-api$api.log" 2>/dev/null || true
    timeout 20s adb logcat -d -t 20000 2>/dev/null | grep -v 'eglCodecCommon' | grep -iE 'PSB-QA|chromium|console|AndroidRuntime|ANR|TestRunner|Capacitor|WebView|FATAL|Choreographer' | tail -150 || true
    echo "::endgroup::"
  fi
fi
if [[ -d app/build/outputs/androidTest-results/connected ]]; then
  cp -R app/build/outputs/androidTest-results/connected "$evidence/"
fi
exit "$status"
