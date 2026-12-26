package au.local.bubblerate;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;

/** Offline shell: assets are served locally at a secure origin, without a network permission. */
public final class MainActivity extends Activity {
    private static final String HOST = "bubble.local";
    private static final int CAMERA_REQUEST = 41, VIDEO_REQUEST = 42;
    private WebView web;
    private PermissionRequest pendingCamera;
    private ValueCallback<Uri[]> pendingFile;

    private boolean ownOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xff0d1820);
        getWindow().setNavigationBarColor(0xff0d1820);
        web = new WebView(this);
        setContentView(web);
        // Keep content clear of system bars, including Android 15 edge-to-edge enforcement.
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // Only the video explicitly chosen in the system picker.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // No navigation away from the initial bundled page.
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (ownOrigin(uri) && path != null && Arrays.asList(
                        "/index.html", "/style.css", "/detector.js", "/app.js").contains(path)) {
                    String mime = path.endsWith(".html") ? "text/html"
                            : path.endsWith(".css") ? "text/css" : "application/javascript";
                    try {
                        return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { /* Return a local error; never try the network. */ }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                        null, new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (!ownOrigin(request.getOrigin()) || !Arrays.asList(request.getResources())
                            .contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                        request.deny();
                        return;
                    }
                    if (pendingCamera != null) pendingCamera.deny();
                    pendingCamera = request;
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        finishCameraPermission(true);
                    } else {
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_REQUEST);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCamera == request) pendingCamera = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("video/*");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(intent, VIDEO_REQUEST); }
                catch (android.content.ActivityNotFoundException e) {
                    pendingFile.onReceiveValue(null);
                    pendingFile = null;
                }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private void finishCameraPermission(boolean allowed) {
        if (pendingCamera == null) return;
        if (allowed) pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else pendingCamera.deny();
        pendingCamera = null;
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == CAMERA_REQUEST)
            finishCameraPermission(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == VIDEO_REQUEST && pendingFile != null) {
            Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
            pendingFile.onReceiveValue(uri == null ? null : new Uri[]{uri});
            pendingFile = null;
        }
    }

    @Override protected void onPause() {
        if (web != null) {
            web.evaluateJavascript("window.bubbleApp && window.bubbleApp.suspend()", null);
            web.onPause();
            web.setKeepScreenOn(false);
        }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); web.setKeepScreenOn(true); }
    }
    @Override protected void onDestroy() {
        finishCameraPermission(false);
        if (pendingFile != null) pendingFile.onReceiveValue(null);
        if (web != null) { web.stopLoading(); web.destroy(); web = null; }
        super.onDestroy();
    }
}
