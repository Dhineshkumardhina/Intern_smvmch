# Phase 31: Reliable Notification Delivery & Randomized Attendance Verification

## 1. Notification Channels Validated
- **Android FCM:** `fcmGateway.ts` (`android.priority = HIGH`, `channel_id = internpulse_attendance_channel`) + `PushNotificationService` (`lib/core/network/push_notification_service.dart`).
- **iOS APNs / FCM:** `fcmGateway.ts` (`apns.payload.aps`) + `PushNotificationService` (`setForegroundNotificationPresentationOptions`, `getAPNSToken()`, `onTokenRefresh`, `onMessage`, `onBackgroundMessage`) + `ios/Runner/Runner.entitlements` (`aps-environment`).
- **Web Notifications:** `FcmDeviceToken.platform = 'web'` supported in `NotificationService`.

## 2. Delivery Lifecycle & Non-Overclaiming (`notificationTypes.ts`, `fcmGateway.ts`, `notificationService.ts`)
- **Sent (`SENT`):** Recorded when FCM/APNs API accepts the request (`providerMessageId`, `sentAt`, `providerConfirmedDelivery = false`). API submission alone no longer claims device delivery.
- **Delivered (`DELIVERED`):** Recorded via `confirmProviderDelivery(notificationId, providerMessageId)` when the provider reports delivery (`providerConfirmedDelivery = true`, `deliveredAt`).
- **Failed (`FAILED`):** Recorded with `failedAt` and `retryCount` when exponential-backoff retries are exhausted.
- **Retried (`RETRIED`):** Recorded in `deliveryTimeline` with `retriedAt` and attempt number during transient-error backoff or `retryFailedNotification(...)`.
- **Expired (`EXPIRED`):** Recorded with `expiredAt` when an unregistered/expired token is detected or `markNotificationExpired(...)` is called.

## 3. Randomized Attendance Verification (`randomWindowGenerator.ts`, `verificationSchedulerEngine.ts`)
- **Scheduling & Timezone:** Generates 5 stratified, non-overlapping 15-minute windows/day within authorized monitoring hours using explicit timezone offset conversion (`Asia/Kolkata`, `+05:30`).
- **Idempotency & Anti-Prediction:** `generateDailySchedules` is idempotent per `(assignmentId, targetDate)`; `getStudentVisibleSchedules` excludes future `SCHEDULED` windows.
- **Safety:** GPS disabled, network unavailability, permission revocation, and notification failures map to `TECHNICAL_FAILURE` / `LOCATION_UNAVAILABLE` with in-window retries — never `OUTSIDE_GEOFENCE` or misconduct.
- **Notification Types:** Verified `upcoming_verification`, `verification_request`, `missed_verification`, `confirmed_outside_geofence` (HOD/mentor alerts), and `gps_disabled` / `student_device_offline` / `location_permission_revoked`.
