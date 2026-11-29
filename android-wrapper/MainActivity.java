package com.yufa.finance;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import com.getcapacitor.BridgeActivity;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {
    private static final int REQUEST_CREATE_DOCUMENT = 7412;
    private String pendingContent;
    private String pendingMimeType;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new YufaNativeBridge(), "YufaNative");
        }
    }

    private boolean isTrustedAppOrigin() {
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null || webView.getUrl() == null) return false;
        Uri current = Uri.parse(webView.getUrl());
        String host = current.getHost();
        return "https".equalsIgnoreCase(current.getScheme())
                && ("localhost".equalsIgnoreCase(host)
                    || "yufa-finance.yufaofficial01.workers.dev".equalsIgnoreCase(host));
    }

    private final class YufaNativeBridge {
        @JavascriptInterface
        public boolean saveTextFile(String filename, String content, String mimeType) {
            if (!isTrustedAppOrigin() || content == null) return false;
            final String safeName = sanitizeFilename(filename);
            final String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                    ? "application/octet-stream" : mimeType.trim();
            runOnUiThread(() -> beginCreateDocument(safeName, content, safeMime));
            return true;
        }
    }

    private String sanitizeFilename(String filename) {
        String value = filename == null ? "YUFA_Finance_Backup" : filename;
        value = value.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (value.isEmpty()) value = "YUFA_Finance_Backup";
        return value.length() > 120 ? value.substring(0, 120) : value;
    }

    private void beginCreateDocument(String filename, String content, String mimeType) {
        pendingContent = content;
        pendingMimeType = mimeType;
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mimeType.split(";")[0].trim());
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            startActivityForResult(intent, REQUEST_CREATE_DOCUMENT);
        } catch (Exception error) {
            pendingContent = null;
            pendingMimeType = null;
            Toast.makeText(this, "Tidak dapat membuka penyimpanan file.", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_CREATE_DOCUMENT) return;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            pendingContent = null;
            pendingMimeType = null;
            Toast.makeText(this, "Penyimpanan file dibatalkan.", Toast.LENGTH_SHORT).show();
            return;
        }
        Uri destination = data.getData();
        String content = pendingContent;
        pendingContent = null;
        pendingMimeType = null;
        if (content == null) return;
        try (OutputStream output = getContentResolver().openOutputStream(destination)) {
            if (output == null) throw new IllegalStateException("Output stream unavailable");
            output.write(content.getBytes(StandardCharsets.UTF_8));
            output.flush();
            Toast.makeText(this, "File YUFA Finance berhasil disimpan.", Toast.LENGTH_LONG).show();
        } catch (Exception error) {
            Toast.makeText(this, "Gagal menyimpan file backup.", Toast.LENGTH_LONG).show();
        }
    }
}
