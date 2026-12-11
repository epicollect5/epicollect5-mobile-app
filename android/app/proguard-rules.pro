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
#   webView.getClass().getMethod("getPluginManager")        FileTransfer.java:685, :819
#   pluginManager.getClass().getMethod("shouldAllowRequest", String.class)  :687
#   webView.getClass().getMethod("getCookieManager") -> getCookie(String)  :231, :233
# shouldAllowRequest lives only on PluginManager (not on an interface), so R8
# full mode renamed it to a short name in release builds: the lookup failed,
# the plugin treated the download as not allowed (401) and the logo never
# downloaded. getPluginManager/getCookieManager/getCookie survive today via
# the CordovaWebView/ICordovaCookieManager interfaces; pin them too so a
# future framework/R8 change cannot silently reintroduce the 401 failure.
# The getField("pluginManager") fallback (FileTransfer.java:827) is dead code
# — getField returns public fields only and CordovaWebViewImpl.pluginManager
# is private — so it is deliberately not kept.
-keepclassmembers class org.apache.cordova.PluginManager {
    public boolean shouldAllowRequest(java.lang.String);
}
-keepclassmembers class org.apache.cordova.CordovaWebViewImpl {
    public org.apache.cordova.PluginManager getPluginManager();
    public org.apache.cordova.ICordovaCookieManager getCookieManager();
}
-keepclassmembers class org.apache.cordova.ICordovaCookieManager {
    public java.lang.String getCookie(java.lang.String);
}
