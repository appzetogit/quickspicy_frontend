import firebase from '@react-native-firebase/app';
import database, { type FirebaseDatabaseTypes } from '@react-native-firebase/database';
import { AppConstants } from '../../core/constants/app_constants';
import type { Stream, StreamSubscription } from '../../core/state/riverpod';
import { ActiveOrderRtdbModel } from '../models/active_order_rtdb_model';
import { ensureFirebaseInitialized } from '../../platform/notifications/push_service';

function _rtdbLog(message: string) {
  if (__DEV__) console.log(`[RTDB] ${message}`);
}

/**
 * Firebase Realtime Database Data Source for live order tracking.
 * Reads directly from `active_orders/{orderMongoId}` node.
 */
export class OrderRtdbDataSource {
  private static get _rtdbUrl(): string {
    return AppConstants.firebaseDatabaseUrl;
  }

  private _database: FirebaseDatabaseTypes.Module | null = null;

  private async _getDatabase(): Promise<FirebaseDatabaseTypes.Module> {
    if (this._database != null) return this._database;
    if (firebase.apps.length === 0) {
      try {
        await ensureFirebaseInitialized();
      } catch (e) {
        _rtdbLog(`Firebase.initializeApp() failed: ${e}`);
      }
    }
    try {
      this._database = firebase.app().database(OrderRtdbDataSource._rtdbUrl);
    } catch (e) {
      _rtdbLog(`instanceFor(${OrderRtdbDataSource._rtdbUrl}) failed, falling back to default instance: ${e}`);
      this._database = database();
    }
    return this._database!;
  }

  /**
   * Listens to single RTDB stream on node `active_orders/{orderMongoId}`.
   *
   * Dart `async*` stream: every `listen` opens its own subscription and
   * `cancel()` detaches the RTDB listener.
   */
  watchActiveOrder(orderMongoId: string): Stream<ActiveOrderRtdbModel | null> {
    return {
      listen: (onData, opts): StreamSubscription => {
        let cancelled = false;
        let detach: (() => void) | null = null;
        const emit = (v: ActiveOrderRtdbModel | null) => {
          if (!cancelled) onData(v);
        };
        const done = () => {
          if (!cancelled) opts?.onDone?.();
        };

        (async () => {
          if (orderMongoId.trim().length === 0) {
            _rtdbLog('watchActiveOrder called with empty orderMongoId — not subscribing');
            emit(null);
            done();
            return;
          }

          const path = `active_orders/${orderMongoId}`;
          _rtdbLog(`Subscribing to ${path}`);

          try {
            const db = await this._getDatabase();
            if (cancelled) return;
            const ref = db.ref(path);

            const onValue = (snapshot: FirebaseDatabaseTypes.DataSnapshot) => {
              const value = snapshot.val();
              if (!snapshot.exists() || value == null) {
                _rtdbLog(`${path} — snapshot empty (no node yet, or order not picked up)`);
                emit(null);
                return;
              }

              if (typeof value === 'object' && !Array.isArray(value)) {
                const model = ActiveOrderRtdbModel.fromMap(value);
                _rtdbLog(
                  `${path} — snapshot received: ` +
                    `polyline=${model.polyline == null ? 'null' : `${model.polyline.length} chars`}, ` +
                    `lat=${model.lat}, lng=${model.lng}, ` +
                    `restaurant=(${model.restaurantLat}, ${model.restaurantLng}), ` +
                    `customer=(${model.customerLat}, ${model.customerLng}), ` +
                    `status=${model.status}`,
                );
                emit(model);
              } else {
                _rtdbLog(`${path} — snapshot value is not a Map: ${Array.isArray(value) ? 'List' : typeof value}`);
                emit(null);
              }
            };
            const onError = (e: Error) => {
              _rtdbLog(`${path} — subscription error: ${e}\n${e?.stack ?? ''}`);
              emit(null);
              done();
            };

            ref.on('value', onValue, onError);
            detach = () => ref.off('value', onValue);
          } catch (e) {
            _rtdbLog(`${path} — subscription error: ${e}\n${(e as Error)?.stack ?? ''}`);
            emit(null);
            done();
          }
        })();

        return {
          cancel: () => {
            cancelled = true;
            detach?.();
            detach = null;
          },
        };
      },
    };
  }
}
