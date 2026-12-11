# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# cordova-plugin-file-transfer (logo download, media upload) looks these
# members up by name via reflection at runtime:
#   webView.getClass().getMethod("getPluginManager")
#   pluginManager.getClass().getMethod("shouldAllowRequest", String.class)
#   webView.getClass().getMethod("getCookieManager") -> getCookie(String)
#   webViewClass.getField("pluginManager") as a fallback in resolveEntry()
# getPluginManager/getCookieManager survive on the CordovaWebView interface,
# but shouldAllowRequest lives only on PluginManager, so R8 full mode renamed
# it to a short name in release builds: the lookup failed, the plugin treated
# the download as not allowed (401) and the logo never downloaded. The field
# fallback was renamed too. Keep every reflective member name-stable.
-keepclassmembers class org.apache.cordova.PluginManager {
    public boolean shouldAllowRequest(java.lang.String);
}
-keepclassmembers class org.apache.cordova.CordovaWebViewImpl {
    private org.apache.cordova.PluginManager pluginManager;
}
-keepclassmembers class org.apache.cordova.ICordovaCookieManager {
    public java.lang.String getCookie(java.lang.String);
}
