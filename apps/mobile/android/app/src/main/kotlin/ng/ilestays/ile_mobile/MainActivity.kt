package ng.ilestays.ile_mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentResolver
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ensureIleNotificationChannels()
    }

    /**
     * Android locks channel sound/importance after first create.
     * Migration strategy: new channel IDs for new sound/importance needs.
     * Keep ile_booking for booking chime; add sibling channels for other categories.
     */
    private fun ensureIleNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val soundUri = Uri.parse(
            ContentResolver.SCHEME_ANDROID_RESOURCE + "://" +
            packageName + "/" + R.raw.booking_chime
        )

        val audioAttributes = AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .build()

        // Booking channel with custom chime — recreate if sound drifted
        val bookingId = "ile_booking"
        val existingBooking = manager.getNotificationChannel(bookingId)
        if (existingBooking != null && existingBooking.sound != soundUri) {
            manager.deleteNotificationChannel(bookingId)
        }
        manager.createNotificationChannel(
            NotificationChannel(
                bookingId,
                "Ilé Booking Alerts",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Booking requests and reservation updates"
                enableVibration(true)
                setShowBadge(true)
                setSound(soundUri, audioAttributes)
            }
        )

        createDefaultChannel(manager, "ile_payment", "Ilé Payments", "Payment, refund, and payout updates", NotificationManager.IMPORTANCE_HIGH)
        createDefaultChannel(manager, "ile_messages", "Ilé Messages", "Support and messaging alerts", NotificationManager.IMPORTANCE_HIGH)
        createDefaultChannel(manager, "ile_reminders", "Ilé Reminders", "Check-in, check-out, and deadline reminders", NotificationManager.IMPORTANCE_DEFAULT)
        createDefaultChannel(manager, "ile_promotions", "Ilé Promotions", "Optional offers and announcements", NotificationManager.IMPORTANCE_DEFAULT)
        createDefaultChannel(manager, "ile_general", "Ilé General", "Account and general updates", NotificationManager.IMPORTANCE_DEFAULT)
    }

    private fun createDefaultChannel(
        manager: NotificationManager,
        id: String,
        name: String,
        descriptionText: String,
        importance: Int = NotificationManager.IMPORTANCE_DEFAULT,
    ) {
        if (manager.getNotificationChannel(id) != null) return
        manager.createNotificationChannel(
            NotificationChannel(id, name, importance).apply {
                description = descriptionText
                enableVibration(true)
                setShowBadge(true)
            }
        )
    }
}
