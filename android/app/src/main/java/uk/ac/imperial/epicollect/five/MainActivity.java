package uk.ac.imperial.epicollect.five;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) {
            return;
        }
        // The camera, barcode and video activities launched by native plugins
        // can leave their own status bar icon appearance behind when they
        // return. The status bar is always the brand purple (drawn by the
        // edge-to-edge plugin), so the icons must stay light.
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
    }
}
