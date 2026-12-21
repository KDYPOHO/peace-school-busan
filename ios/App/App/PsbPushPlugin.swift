import Foundation
import UIKit
import Capacitor
import UserNotifications
import FirebaseCore
import FirebaseMessaging

/// 휴대폰 알림(아이폰 앱): 애플 알림 주소(APNs)를 받아 Firebase 클라우드 메시징 알림 주소(토큰)로 바꿔 앱 화면(JS)에 넘긴다.
/// GoogleService-Info.plist가 없으면(Firebase에 아이폰 앱 등록 전) 아무것도 하지 않고 "지원 안 함"으로 답한다.
/// 알림 그리기는 발송 프로그램이 보내는 notification 내용으로 iOS가 직접 한다(앱이 꺼져 있어도 표시).
/// 안드로이드 PsbPushPlugin.java와 같은 이름·같은 답(status / enable / disable)을 쓴다.
@objc(PsbPushPlugin)
public class PsbPushPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PsbPushPlugin"
    public let jsName = "PsbPush"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disable", returnType: CAPPluginReturnPromise)
    ]

    private var waiting: CAPPluginCall?

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(apnsRegistered(_:)), name: .capacitorDidRegisterForRemoteNotifications, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(apnsFailed(_:)), name: .capacitorDidFailToRegisterForRemoteNotifications, object: nil)
    }

    /// Firebase 설정 파일이 앱에 들어 있을 때만 켠다
    static func configureIfPossible() -> Bool {
        if FirebaseApp.app() != nil { return true }
        guard Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil else { return false }
        FirebaseApp.configure()
        return FirebaseApp.app() != nil
    }

    @objc func status(_ call: CAPPluginCall) {
        guard PsbPushPlugin.configureIfPossible() else {
            call.resolve(["supported": false, "permission": "none"])
            return
        }
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let p: String
            switch s.authorizationStatus {
            case .authorized, .provisional, .ephemeral: p = "granted"
            case .denied: p = "denied"
            default: p = "prompt"
            }
            call.resolve(["supported": true, "permission": p])
        }
    }

    @objc func enable(_ call: CAPPluginCall) {
        guard PsbPushPlugin.configureIfPossible() else { call.reject("unsupported", "unsupported"); return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            guard ok else { call.reject("denied", "denied"); return }
            DispatchQueue.main.async {
                if Messaging.messaging().apnsToken != nil {
                    self.fetchToken(call)
                } else {
                    // 애플 알림 주소를 먼저 받아야 Firebase 토큰을 만들 수 있음 → AppDelegate가 받은 뒤 apnsRegistered로 이어짐
                    self.bridge?.saveCall(call)
                    self.waiting = call
                    UIApplication.shared.registerForRemoteNotifications()
                }
            }
        }
    }

    @objc private func apnsRegistered(_ note: Notification) {
        if let data = note.object as? Data { Messaging.messaging().apnsToken = data }
        guard let call = waiting else { return }
        waiting = nil
        bridge?.releaseCall(call)
        fetchToken(call)
    }

    @objc private func apnsFailed(_ note: Notification) {
        guard let call = waiting else { return }
        waiting = nil
        bridge?.releaseCall(call)
        call.reject("token", "token")
    }

    private func fetchToken(_ call: CAPPluginCall) {
        Messaging.messaging().token { token, error in
            guard error == nil, let token = token, !token.isEmpty else { call.reject("token", "token"); return }
            call.resolve(["token": token])
        }
    }

    @objc func disable(_ call: CAPPluginCall) {
        if PsbPushPlugin.configureIfPossible() {
            Messaging.messaging().deleteToken { _ in call.resolve() }
        } else {
            call.resolve()
        }
    }
}
