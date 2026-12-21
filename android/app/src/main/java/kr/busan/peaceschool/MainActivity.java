package kr.busan.peaceschool;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 2.1.0 앱 휴대폰 알림(앱 안에 둔 작은 플러그인)
        registerPlugin(PsbPushPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
