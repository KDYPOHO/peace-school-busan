import UIKit
import Capacitor

/// 앱 화면(웹 보기). 앱 안에 둔 플러그인(휴대폰 알림)을 Capacitor에 등록한다.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PsbPushPlugin())
    }
}
