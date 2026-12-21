import UIKit
import Capacitor

// iOS 27 SDK부터 UIScene 생명주기가 필수. 창은 Info.plist의 Main 스토리보드로 자동 생성됨.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        #if targetEnvironment(macCatalyst)
        // Mac 전용 앱(Optimize for Mac): 휴대폰 폭까지 줄일 수 있게 하고, 처음 창은 노트북 화면에 맞는 크기로 엶
        if let limits = windowScene.sizeRestrictions {
            limits.minimumSize = CGSize(width: 400, height: 600)
            limits.maximumSize = CGSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        }
        if #available(macCatalyst 16.0, *), session.stateRestorationActivity == nil {
            let screen = windowScene.screen.bounds
            let size = CGSize(width: min(1280, screen.width * 0.85), height: min(860, screen.height * 0.85))
            windowScene.requestGeometryUpdate(.Mac(systemFrame: CGRect(x: (screen.width - size.width) / 2, y: (screen.height - size.height) / 2, width: size.width, height: size.height))) { _ in }
        }
        #endif
        if let url = connectionOptions.urlContexts.first?.url {
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let url = URLContexts.first?.url else { return }
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
