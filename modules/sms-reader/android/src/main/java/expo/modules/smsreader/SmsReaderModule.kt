package expo.modules.smsreader

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Reads SMS from the phone's inbox (read-only). The app only uses messages
// that look like bank debit alerts; everything else is ignored on-device.
class SmsReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SmsReader")

    // Messages received after `sinceMs` (epoch millis), newest first, at most `limit`.
    AsyncFunction("getMessages") { sinceMs: Double, limit: Int ->
      val context = appContext.reactContext ?: throw CodedException("No Android context")
      if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
        throw CodedException("ERR_SMS_PERMISSION", "SMS permission not granted", null)
      }

      val result = mutableListOf<Map<String, Any?>>()
      val cursor = context.contentResolver.query(
        Uri.parse("content://sms/inbox"),
        arrayOf("_id", "address", "body", "date"),
        "date > ?",
        arrayOf(sinceMs.toLong().toString()),
        "date DESC"
      )
      cursor?.use { c ->
        val iId = c.getColumnIndexOrThrow("_id")
        val iAddr = c.getColumnIndexOrThrow("address")
        val iBody = c.getColumnIndexOrThrow("body")
        val iDate = c.getColumnIndexOrThrow("date")
        while (c.moveToNext() && result.size < limit) {
          result.add(
            mapOf(
              "id" to c.getString(iId),
              "address" to (c.getString(iAddr) ?: ""),
              "body" to (c.getString(iBody) ?: ""),
              "date" to c.getLong(iDate).toDouble()
            )
          )
        }
      }
      result
    }
  }
}
