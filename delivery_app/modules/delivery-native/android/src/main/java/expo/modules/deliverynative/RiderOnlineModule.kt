package expo.modules.deliverynative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Port of the Flutter `rider_online` channel: keeps the rider online with the app closed. */
class RiderOnlineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RiderOnline")
    Function("start") {
      try {
        RiderOnlineService.start(requireNotNull(appContext.reactContext).applicationContext)
        true
      } catch (_: Exception) {
        false
      }
    }
    Function("stop") {
      try {
        RiderOnlineService.stop(requireNotNull(appContext.reactContext).applicationContext)
      } catch (_: Exception) {
      }
      true
    }
  }
}
