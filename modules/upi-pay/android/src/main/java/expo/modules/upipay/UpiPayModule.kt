package expo.modules.upipay

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Opens a UPI app (PhonePe or the system chooser) with a upi://pay link and returns
// the app's response, e.g. "txnId=...&responseCode=00&Status=SUCCESS&txnRef=...".
class UpiPayModule : Module() {
  private var pending: Promise? = null
  private val requestCode = 7341

  override fun definition() = ModuleDefinition {
    Name("UpiPay")

    Function("isAppInstalled") { pkg: String ->
      val ctx = appContext.reactContext
      if (ctx == null) {
        false
      } else {
        try {
          ctx.packageManager.getPackageInfo(pkg, 0)
          true
        } catch (e: Exception) {
          false
        }
      }
    }

    // Opens an app's home screen (e.g. PhonePe) so the user can pay by hand
    Function("openApp") { pkg: String ->
      val ctx = appContext.reactContext
      val launch = ctx?.packageManager?.getLaunchIntentForPackage(pkg)
      if (ctx == null || launch == null) {
        false
      } else {
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(launch)
        true
      }
    }

    AsyncFunction("pay") { url: String, pkg: String?, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("ERR_NO_ACTIVITY", "App is not ready", null))
        return@AsyncFunction
      }
      // finish any earlier unanswered request
      pending?.resolve("Status=CANCELLED")
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
      if (!pkg.isNullOrEmpty()) intent.setPackage(pkg)
      pending = promise
      try {
        activity.startActivityForResult(intent, requestCode)
      } catch (e: ActivityNotFoundException) {
        pending = null
        promise.reject(CodedException("ERR_NO_APP", "No UPI app found to make the payment", e))
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != requestCode) return@OnActivityResult
      val data = payload.data
      val response = data?.getStringExtra("response")
        ?: data?.getStringExtra("Status")?.let { "Status=$it" }
        ?: ""
      pending?.resolve(response)
      pending = null
    }
  }
}
