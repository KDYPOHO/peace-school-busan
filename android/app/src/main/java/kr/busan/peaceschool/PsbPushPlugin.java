package kr.busan.peaceschool;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * 휴대폰 알림(안드로이드 앱): Firebase 클라우드 메시징 알림 주소(토큰)를 받아 앱 화면(JS)에 넘긴다.
 * google-services.json이 없으면(Firebase에 안드로이드 앱 등록 전) 아무것도 하지 않고 "지원 안 함"으로 답한다.
 * 알림 그리기는 발송 프로그램이 보내는 notification 내용으로 안드로이드가 직접 한다(앱이 꺼져 있어도 표시).
 */
@CapacitorPlugin(
    name = "PsbPush",
    permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") }
)
public class PsbPushPlugin extends Plugin {

    private boolean firebaseReady() {
        try {
            Context c = getContext();
            if (FirebaseApp.getApps(c).isEmpty()) FirebaseApp.initializeApp(c);
            return !FirebaseApp.getApps(c).isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    private boolean granted() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        boolean ok = firebaseReady();
        r.put("supported", ok);
        r.put("permission", !ok ? "none" : granted() ? "granted" : getPermissionState("notifications") == PermissionState.DENIED ? "denied" : "prompt");
        call.resolve(r);
    }

    @PluginMethod
    public void enable(PluginCall call) {
        if (!firebaseReady()) { call.reject("unsupported", "unsupported"); return; }
        if (Build.VERSION.SDK_INT >= 33 && !granted()) { requestPermissionForAlias("notifications", call, "afterPermission"); return; }
        fetchToken(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (!granted()) { call.reject("denied", "denied"); return; }
        fetchToken(call);
    }

    private void fetchToken(PluginCall call) {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || task.getResult() == null) { call.reject("token", "token"); return; }
                JSObject r = new JSObject();
                r.put("token", task.getResult());
                call.resolve(r);
            });
        } catch (Exception e) {
            call.reject("token", "token");
        }
    }

    @PluginMethod
    public void disable(PluginCall call) {
        try {
            if (firebaseReady()) FirebaseMessaging.getInstance().deleteToken();
        } catch (Exception ignored) { }
        call.resolve();
    }
}
