/// BEYU OS Mobile — Device Trust Service (X10THINK P0/P4)
///
/// Client for the Device Trust Registry endpoints:
///   POST /api/v1/devices/register              — pair THIS device (online only)
///   GET  /api/v1/devices/me                    — own devices + trust states
///   POST /api/v1/devices/revoke                — revoke a device
///   POST /api/v1/devices/offline-authorization — request a <=24h offline window
///   POST /api/v1/offline/sync                  — preflight the provisional queue
///
/// SECURITY PROPERTIES (the server enforces them; this client mirrors them):
/// - Registration/revocation/issuance are ONLINE, authenticated acts.
///   DEVICE_REGISTRATION_CHANGE is prohibited offline; this service never
///   queues any of these calls.
/// - The raw fingerprint material is generated on-device, kept ONLY in
///   platform secure storage, and the server stores a SHA-256 hash of it.
/// - A revoked device is refused by the server on reconnect; the caller
///   should treat any DEVICE_* denial as a signal to wipe local provisional
///   data and re-pair online.
/// - Trust confers no permission. Accepted preflight verdicts still require
///   each envelope to be presented to its domain's own endpoint.

import 'dart:convert';
import 'dart:math';

import 'api_client.dart';
import 'secure_storage_service.dart';

class DeviceTrustService {
  final BeyuApiClient _api;
  final SecureStorageService _storage;

  DeviceTrustService(this._api, this._storage);

  /// Stable per-install fingerprint material. Created once, stored only in
  /// platform secure storage (Keystore/Keychain), never logged, and sent
  /// exclusively to the registration endpoint (which hashes it).
  Future<String> _fingerprint() async {
    final existing = await _storage.getDeviceFingerprint();
    if (existing != null && existing.length >= 32) return existing;
    final random = Random.secure();
    final bytes = List<int>.generate(32, (_) => random.nextInt(256));
    final material = base64UrlEncode(bytes);
    await _storage.saveDeviceFingerprint(material);
    return material;
  }

  /// Pair this device with the signed-in user's one canonical GlobalUserID.
  /// Idempotent: re-presenting a known fingerprint refreshes last-seen.
  Future<Map<String, dynamic>> registerThisDevice({
    required String deviceName,
  }) async {
    final response = await _api.registerDevice({
      'deviceName': deviceName,
      'platform': 'ANDROID',
      'fingerprint': await _fingerprint(),
    });
    final device = (response['device'] as Map?) ?? const {};
    final id = device['id'] as String?;
    if (id != null) await _storage.savePairedDeviceId(id);
    return Map<String, dynamic>.from(device);
  }

  Future<String?> pairedDeviceId() => _storage.getPairedDeviceId();

  Future<List<dynamic>> listOwnDevices() async {
    final response = await _api.listOwnDevices();
    return (response['devices'] as List<dynamic>?) ?? const [];
  }

  Future<Map<String, dynamic>> revokeDevice({
    required String deviceId,
    required String reason,
  }) async {
    final response = await _api.revokeDevice({
      'deviceId': deviceId,
      'reason': reason,
    });
    return Map<String, dynamic>.from((response['device'] as Map?) ?? const {});
  }

  /// Request a <=24h offline window scoped to OFFLINE_SAFE actions only.
  /// The server clamps the duration and refuses non-OFFLINE_SAFE scope.
  Future<Map<String, dynamic>> requestOfflineAuthorization({
    required List<String> actionIds,
    int? requestedDurationMs,
  }) async {
    final deviceId = await pairedDeviceId();
    if (deviceId == null) {
      throw StateError('Device is not paired; register it online first.');
    }
    final response = await _api.requestOfflineAuthorization({
      'deviceId': deviceId,
      'actionIds': actionIds,
      if (requestedDurationMs != null)
        'requestedDurationMs': requestedDurationMs,
    });
    return Map<String, dynamic>.from(
      (response['authorization'] as Map?) ?? const {},
    );
  }

  /// Preflight the provisional queue. COMMITS NOTHING: each accepted envelope
  /// must still be presented to its domain's own authenticated endpoint.
  Future<Map<String, dynamic>> preflightSync({
    required List<Map<String, dynamic>> mutations,
  }) async {
    final deviceId = await pairedDeviceId();
    if (deviceId == null) {
      throw StateError('Device is not paired; register it online first.');
    }
    return _api.preflightOfflineSync({
      'deviceId': deviceId,
      'mutations': mutations,
    });
  }

  /// On revocation or logout: forget pairing material so the next use is an
  /// explicit online re-pairing ceremony.
  Future<void> forgetPairing() => _storage.forgetDevicePairing();
}
