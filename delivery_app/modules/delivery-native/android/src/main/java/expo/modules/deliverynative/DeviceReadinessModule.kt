package expo.modules.deliverynative

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Port of the Flutter `device_readiness` channel: battery optimisation and the
 * OEM autostart screen, the two things that stop aggressive ROMs from killing a
 * rider who is online.
 */
class DeviceReadinessModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context unavailable" }

  override fun definition() = ModuleDefinition {
    Name("DeviceReadiness")
    Function("manufacturer") { Build.MANUFACTURER ?: "" }
    Function("isIgnoringBatteryOptimizations") { isIgnoringBatteryOptimizations() }
    Function("requestIgnoreBatteryOptimizations") { requestIgnoreBatteryOptimizations() }
    Function("hasAutoStartSettings") { resolveAutoStartIntent() != null }
    Function("openAutoStartSettings") {
      val intent = resolveAutoStartIntent()
      intent != null && startSafely(appContext, intent)
    }
    Function("openAppSettings") {
      startSafely(appContext, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
      true
    }
  }

  private fun isIgnoringBatteryOptimizations(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    return pm.isIgnoringBatteryOptimizations(context.packageName)
  }

  private fun requestIgnoreBatteryOptimizations(): Boolean {
    if (isIgnoringBatteryOptimizations()) return true
    val pkg = Uri.parse("package:${context.packageName}")
    return startSafely(appContext, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)) ||
      startSafely(appContext, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) ||
      startSafely(appContext, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg))
  }

  /** Community-documented OEM component names; resolved before launching. */
  private fun resolveAutoStartIntent(): Intent? {
    val candidates = listOf(
            "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
            "com.letv.android.letvsafe" to "com.letv.android.letvsafe.AutobootManageActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.optimize.process.ProtectActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
            "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity",
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            "com.asus.mobilemanager" to "com.asus.mobilemanager.entry.FunctionActivity",
            "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
    )
    for ((pkg, cls) in candidates) {
      val intent = Intent().setComponent(ComponentName(pkg, cls))
      if (context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null) {
        return intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
    }
    return null
  }
}
