package xplorer.app;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.location.*;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.OutputStream;

/** The same Xplorer page, in a window that Android does not put to sleep. The page decides everything; js/phone.js is its side of this. */
public class Main extends Activity {
  private static final int WHERE = 1, CAMERA = 2, FILE = 3;
  private WebView page;
  private boolean walk, once;                                              // what waits for the permission
  private PermissionRequest camera;
  private ValueCallback<Uri[]> file;
  private final BroadcastReceiver screen = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { if (Walk.on) js("dark()"); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); getWindow().requestFeature(Window.FEATURE_NO_TITLE); build(); page.loadUrl(Home.PAGE); registerReceiver(screen, new IntentFilter(Intent.ACTION_SCREEN_OFF));
    Walk.ear = new Walk.Ear() {
      public void fix(Location l) { tell(l); }
      public void off() { js("fail(2)"); }
    };
  }
  private void build() {
    WebView.setWebContentsDebuggingEnabled(Home.TEST);
    page = new WebView(this); WebSettings s = page.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    page.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);      // as important with the screen off
    page.addJavascriptInterface(new Phone(), "XplorerPhone");
    page.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        String u = r.getUrl().toString(); if (u.startsWith(Home.PAGE)) return false;
        if (u.startsWith("https://")) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { }
        return true;                                                        // nothing but Xplorer opens in here
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;padding:15vh 24px'><p>Xplorer needs a connection the first time it opens.</p><p><a style='color:inherit' href='" + Home.PAGE + "'>Try again</a>", "text/html", "utf-8", null);
      }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
        boolean walking = Walk.on; end(); ((ViewGroup) v.getParent()).removeView(v); v.destroy(); build(); page.loadUrl(Home.PAGE); if (walking) Walk.lost(Main.this); return true;
      }
    });
    page.setWebChromeClient(new WebChromeClient() {
      @Override public Bitmap getDefaultVideoPoster() { return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888); }   // nothing, instead of Android's grey "play" picture, until the camera shows
      @Override public void onPermissionRequest(PermissionRequest r) {
        boolean ours = Uri.parse(Home.PAGE).getHost().equals(r.getOrigin().getHost()), video = false; for (String k : r.getResources()) video |= k.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        if (!ours || !video) { r.deny(); return; }
        camera = r; if (has(Manifest.permission.CAMERA)) camera(true); else requestPermissions(new String[]{ Manifest.permission.CAMERA }, CAMERA);
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> to, FileChooserParams p) {
        if (file != null) file.onReceiveValue(null); file = to;
        try { startActivityForResult(p.createIntent(), FILE); return true; } catch (ActivityNotFoundException e) { file = null; return false; }
      }
    });
    setContentView(page);
  }
  private boolean locked() { return getSystemService(android.app.KeyguardManager.class).isKeyguardLocked(); }
  @Override protected void onStop() { super.onStop(); if (getSystemService(PowerManager.class).isInteractive() && !locked()) js("left()"); }
  @Override protected void onDestroy() { unregisterReceiver(screen); boolean walking = Walk.on; Walk.ear = null; end(); if (walking && !isFinishing()) Walk.lost(this); page.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { if (page.canGoBack()) page.goBack(); else moveTaskToBack(true); }

  private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
  private void js(String call) { page.evaluateJavascript("window.xplorerPhone?." + call, null); }
  private void tell(Location l) { if (l == null) js("fail(2)"); else js("fix(" + l.getLatitude() + "," + l.getLongitude() + "," + l.getAccuracy() + "," + l.getTime() + ")"); }
  private void camera(boolean yes) { if (camera == null) return; if (yes) camera.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE }); else camera.deny(); camera = null; }
  private void end() { setShowWhenLocked(false); stopService(new Intent(this, Walk.class)); }

  private void go() {                                                       // allowed: what was waiting starts
    if (walk) { startForegroundService(new Intent(this, Walk.class)); setShowWhenLocked(true); }   // over the locked screen: the page shows only its glance there
    if (once && !walk) {
      LocationManager w = getSystemService(LocationManager.class); String by = Walk.provider(w);
      try {
        if (Build.VERSION.SDK_INT >= 30) w.getCurrentLocation(by, null, getMainExecutor(), this::tell);
        else w.requestSingleUpdate(by, new LocationListener() {
          public void onLocationChanged(Location l) { tell(l); } public void onProviderDisabled(String p) { js("fail(2)"); } public void onProviderEnabled(String p) { } public void onStatusChanged(String p, int s, Bundle b) { }
        }, Looper.getMainLooper());
      } catch (SecurityException | IllegalArgumentException e) { js("fail(2)"); }
    }
    walk = once = false;
  }
  private void ask() {
    if (has(Manifest.permission.ACCESS_FINE_LOCATION)) { go(); return; }
    requestPermissions(Build.VERSION.SDK_INT >= 33
      ? new String[]{ Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS }
      : new String[]{ Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, WHERE);
  }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] given) {
    if (code == CAMERA) camera(has(Manifest.permission.CAMERA));
    if (code == WHERE) { if (has(Manifest.permission.ACCESS_FINE_LOCATION)) go(); else { walk = once = false; js("fail(1)"); } }
  }
  @Override protected void onActivityResult(int code, int result, Intent data) { if (code == FILE && file != null) { file.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); file = null; } }

  /** What the page may ask of the phone. */
  class Phone {
    @JavascriptInterface public boolean allowed() { return has(Manifest.permission.ACCESS_FINE_LOCATION); }
    @JavascriptInterface public void follow() { runOnUiThread(() -> { walk = true; ask(); }); }
    @JavascriptInterface public void rest() { runOnUiThread(() -> { walk = false; end(); }); }
    @JavascriptInterface public void where() { runOnUiThread(() -> { if (!Walk.on) { once = true; ask(); } }); }   // during a walk the next position answers
    @JavascriptInterface public void stay(boolean yes) { runOnUiThread(() -> { if (yes) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
    @JavascriptInterface public void unlock() {
      runOnUiThread(() -> {
        if (!locked()) js("opened()");
        else getSystemService(android.app.KeyguardManager.class).requestDismissKeyguard(Main.this, new android.app.KeyguardManager.KeyguardDismissCallback() { @Override public void onDismissSucceeded() { js("opened()"); } });
      });
    }
    @JavascriptInterface public void words(String t, String d) { Walk.words(Main.this, t, d); }
    @JavascriptInterface public void touch(String pattern) {                // "180,160,180": on, off, on
      String[] p = pattern.split(","); long[] t = new long[p.length + 1]; for (int i = 0; i < p.length; i++) t[i + 1] = Math.max(0, Math.min(5000, Long.parseLong(p[i].trim())));
      Vibrator v = getSystemService(Vibrator.class); VibrationEffect e = VibrationEffect.createWaveform(t, -1);
      // As an alarm: Android drops other touches while the screen is off or the phone is silent.
      if (Build.VERSION.SDK_INT >= 33) v.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
      else v.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
    }
    @JavascriptInterface public void bars(String colour) {
      runOnUiThread(() -> {
        int c; try { c = Color.parseColor(colour); } catch (IllegalArgumentException e) { return; }
        Window w = getWindow(); w.setStatusBarColor(c); w.setNavigationBarColor(c); page.setBackgroundColor(c);
        int f = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; w.getDecorView().setSystemUiVisibility(Color.luminance(c) > .5 ? f : 0);
      });
    }
    /** A photo goes to Pictures, anything else to Downloads. Then it is shared, if asked. */
    @JavascriptInterface public void give(String name, String type, String data, boolean share) {
      boolean image = type.startsWith("image/"); ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); v.put(MediaStore.MediaColumns.MIME_TYPE, type); v.put(MediaStore.MediaColumns.RELATIVE_PATH, (image ? "Pictures" : "Download") + "/Xplorer");
      Uri u = null;
      try {
        u = getContentResolver().insert(image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(Base64.decode(data, Base64.DEFAULT)); }
      } catch (Exception e) { if (u != null) getContentResolver().delete(u, null, null); runOnUiThread(() -> Toast.makeText(Main.this, "It could not be saved.", Toast.LENGTH_LONG).show()); return; }
      Uri at = u; runOnUiThread(() -> {
        if (share) startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, at).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null));
        else Toast.makeText(Main.this, image ? "Saved in your pictures" : "Saved in your downloads", Toast.LENGTH_SHORT).show();
      });
    }
  }
}
