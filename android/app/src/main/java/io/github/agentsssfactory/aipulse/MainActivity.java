package io.github.agentsssfactory.aipulse;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * AI Pulse for Android: a full-screen WebView around the AI Pulse site.
 * Links to other sites (articles, WhatsApp, email) open in the matching app,
 * and Share uses Android's own share menu through the AIPulseNative bridge.
 */
public class MainActivity extends Activity {

    static final String HOST = "agentsssfactory.github.io";
    static final String BASE_PATH = "/ai-pulse";
    static final String HOME = "https://" + HOST + BASE_PATH + "/";
    private static final int PICK_FILE = 41;

    private WebView web;
    private ValueCallback<Uri[]> pendingPick;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0D0F14"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);           // saved stories, settings
        s.setDatabaseEnabled(true);
        s.setSupportMultipleWindows(true);      // target=_blank -> onCreateWindow
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setUserAgentString(s.getUserAgentString() + " AIPulseApp/1.0");

        web.addJavascriptInterface(new Bridge(), "AIPulseNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return routeOutside(req.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // Links opened in a new window: send them to the browser / matching app
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView probe = new WebView(MainActivity.this);
                probe.setWebViewClient(new WebViewClient() {
                    private boolean done;
                    private void go(Uri u) {
                        if (done || u == null) return;
                        done = true;
                        openOutside(u);
                        probe.destroy();
                    }
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { go(r.getUrl()); return true; }
                    @Override
                    public void onPageStarted(WebView v, String url, android.graphics.Bitmap f) { go(Uri.parse(url)); v.stopLoading(); }
                });
                ((WebView.WebViewTransport) resultMsg.obj).setWebView(probe);
                resultMsg.sendToTarget();
                return true;
            }

            // "Import" saved stories: let the user pick a backup file
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingPick != null) pendingPick.onReceiveValue(null);
                pendingPick = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(pick, "Choose AI Pulse backup"), PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    pendingPick = null;
                    return false;
                }
                return true;
            }
        });

        if (state != null) web.restoreState(state);
        else web.loadUrl(HOME);
    }

    /** True when the URL is not part of AI Pulse and was handed to another app. */
    private boolean routeOutside(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        boolean ours = scheme.equals("https") && HOST.equalsIgnoreCase(u.getHost())
                && u.getPath() != null && u.getPath().startsWith(BASE_PATH);
        if (ours && (u.getPath().endsWith(".apk") || u.getPath().endsWith(".exe"))) ours = false;
        if (ours) return false;
        openOutside(u);
        return true;
    }

    private void openOutside(Uri u) {
        try {
            Intent i;
            if ("intent".equals(u.getScheme())) i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
            else i = new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            i.setComponent(null);
            i.setSelector(null);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "No app found to open this link", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == PICK_FILE && pendingPick != null) {
            Uri[] result = (resultCode == RESULT_OK && data != null && data.getData() != null)
                    ? new Uri[]{data.getData()} : null;
            pendingPick.onReceiveValue(result);
            pendingPick = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        // Back closes the reader / share sheet first (the site keeps them in history)
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** Called from app.js as window.AIPulseNative. */
    final class Bridge {
        @JavascriptInterface
        public void share(String title, String text, String url) {
            runOnUiThread(() -> {
                String body = (text == null || text.isEmpty() ? title : text) + (url == null ? "" : "\n" + url);
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, title)
                        .putExtra(Intent.EXTRA_TEXT, body);
                startActivity(Intent.createChooser(send, "Share story"));
            });
        }

        @JavascriptInterface
        public void shareFile(String name, String content) {
            runOnUiThread(() -> {
                try {
                    String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
                    File dir = new File(getCacheDir(), BackupProvider.DIR);
                    if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("no cache dir");
                    try (FileOutputStream out = new FileOutputStream(new File(dir, safe))) {
                        out.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    Uri uri = Uri.parse("content://" + BackupProvider.AUTHORITY + "/" + safe);
                    Intent send = new Intent(Intent.ACTION_SEND)
                            .setType("application/json")
                            .putExtra(Intent.EXTRA_STREAM, uri)
                            .putExtra(Intent.EXTRA_SUBJECT, "AI Pulse saved stories")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, "Save backup to…"));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not export: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }
    }
}
