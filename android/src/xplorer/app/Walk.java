package xplorer.app;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.os.*;

/** A walk while the phone is locked: Android lets it go on because it shows a notification. It reads the position and hands it to the page. */
public class Walk extends Service implements LocationListener {
  interface Ear { void fix(Location l); void off(); }
  static Ear ear;                                                          // the page, while it lives
  static volatile boolean on;
  private static String title = "", text = "";
  private PowerManager.WakeLock awake;
  private LocationManager where;

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int flags, int id) {
    if (on) return START_NOT_STICKY;
    title = "Xplorer"; text = "Finding you…";
    try { startForeground(1, note(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
    where = getSystemService(LocationManager.class); String by = provider(where);
    try {
      if (Build.VERSION.SDK_INT >= 31) where.requestLocationUpdates(by, new LocationRequest.Builder(1000).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build(), getMainExecutor(), this);
      else where.requestLocationUpdates(by, 1000, 0, this, Looper.getMainLooper());
    } catch (SecurityException | IllegalArgumentException e) { stopSelf(); return START_NOT_STICKY; }
    awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "xplorer:walk"); awake.acquire(12 * 3600_000L);
    on = true; return START_NOT_STICKY;
  }
  static String provider(LocationManager w) { return Build.VERSION.SDK_INT >= 31 && w.hasProvider(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER; }

  @Override public void onLocationChanged(Location l) { if (ear != null) ear.fix(l); }
  @Override public void onProviderDisabled(String p) { if (ear != null) ear.off(); }
  @Override public void onProviderEnabled(String p) { }
  @Override public void onStatusChanged(String p, int s, Bundle b) { }

  @Override public void onTaskRemoved(Intent i) { stopSelf(); }              // swiped away: the page is gone, and the walk is kept for "Continue"
  @Override public void onDestroy() {
    on = false; if (where != null) where.removeUpdates(this); if (awake != null && awake.isHeld()) awake.release(); super.onDestroy();
  }

  /** The words at the top of the map, on the locked screen too. */
  static void words(Context c, String t, String d) {
    if (!on || t.equals(title) && d.equals(text)) return; title = t; text = d;
    c.getSystemService(NotificationManager.class).notify(1, note(c));
  }
  private static Notification note(Context c) {
    NotificationManager n = c.getSystemService(NotificationManager.class); n.deleteNotificationChannel("walk");
    NotificationChannel k = new NotificationChannel("walking", "During a walk", NotificationManager.IMPORTANCE_DEFAULT); k.setSound(null, null); k.enableVibration(false); n.createNotificationChannel(k);   // makes no noise, but is not put away under "Silent"
    return new Notification.Builder(c, "walking").setSmallIcon(R.drawable.note).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
      .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open(c)).build();
  }
  /** Said when the page was closed by Android in the middle of a walk: never silent. */
  static void lost(Context c) {
    NotificationManager n = c.getSystemService(NotificationManager.class);
    n.createNotificationChannel(new NotificationChannel("lost", "When a walk stops by itself", NotificationManager.IMPORTANCE_HIGH));
    n.notify(2, new Notification.Builder(c, "lost").setSmallIcon(R.drawable.note).setContentTitle("Xplorer stopped following you").setContentText("Tap, then Continue. Your walk is kept.").setAutoCancel(true).setContentIntent(open(c)).build());
  }
  private static PendingIntent open(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, Main.class), PendingIntent.FLAG_IMMUTABLE); }
}
