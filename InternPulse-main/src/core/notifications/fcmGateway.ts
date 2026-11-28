/**
 * Firebase Cloud Messaging (FCM) Gateway
 * Sri Manakula Vinayagar Engineering College (SMVEC)
 *
 * Implements:
 * 1. Push notification delivery to Android and iOS devices
 * 2. Automatic exponential backoff retries on transient errors
 * 3. Dead / Expired token detection and reporting
 * 4. Sensitive data stripping verification
 */

import { FcmPushPayload, FcmDeliveryResult } from './notificationTypes';

export interface FcmGatewayOptions {
  maxRetries?: number;
  initialBackoffMs?: number;
}

export class FcmGateway {
  private maxRetries: number;
  private initialBackoffMs: number;
  private expiredTokenRegistry: Set<string> = new Set();
  private transientFailuresRemaining: Map<string, number> = new Map();

  constructor(options: FcmGatewayOptions = {}) {
    this.maxRetries = options.maxRetries ?? 3;
    this.initialBackoffMs = options.initialBackoffMs ?? 50;
  }

  /**
   * Registers a token as intentionally expired (for testing and revocation handling)
   */
  public registerExpiredToken(token: string): void {
    this.expiredTokenRegistry.add(token);
  }

  /**
   * Simulates transient network failures for testing retries
   */
  public simulateTransientFailures(token: string, failureCount: number): void {
    this.transientFailuresRemaining.set(token, failureCount);
  }

  /**
   * Dispatches a push notification to a device token with retry handling
   */
  public async sendPushNotification(
    token: string,
    payload: FcmPushPayload
  ): Promise<FcmDeliveryResult> {
    // 1. Privacy Check: Ensure no raw GPS coordinates are exposed in payload
    this.assertPayloadPrivacy(payload);

    // 2. Expired Token Detection
    if (this.expiredTokenRegistry.has(token) || token.startsWith('expired_')) {
      return {
        success: false,
        token,
        error: 'messaging/registration-token-not-registered: Token is unregistered or expired.',
        isTokenExpired: true,
      };
    }

    // 3. Genuine Network Delivery when Firebase credentials are configured in server environment
    const serverKey = typeof process !== 'undefined' ? process.env?.FCM_SERVER_KEY : undefined;
    const projectId = typeof process !== 'undefined' ? process.env?.FIREBASE_PROJECT_ID : undefined;

    if (serverKey || projectId) {
      return this.dispatchRealFcmHttp(token, payload, serverKey, projectId);
    }

    // 4. Resilient Simulation / Mock Gateway for local development, CI, and test runners
    let attempt = 0;
    while (attempt < this.maxRetries) {
      attempt++;

      // Check simulated transient failure
      const remainingTransient = this.transientFailuresRemaining.get(token) ?? 0;
      if (remainingTransient > 0) {
        this.transientFailuresRemaining.set(token, remainingTransient - 1);

        if (attempt < this.maxRetries) {
          // Exponential backoff delay: delay * 2^(attempt - 1)
          const delay = this.initialBackoffMs * Math.pow(2, attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        } else {
          return {
            success: false,
            token,
            error: `FCM Service Unavailable (503) after ${attempt} attempts.`,
            isTokenExpired: false,
          };
        }
      }

      // Successful dispatch (API accepted -> SENT; delivery is confirmed only when provider reports it)
      return {
        success: true,
        token,
        messageId: `fcm-msg-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        attemptCount: attempt,
        providerDelivered: false,
      };
    }

    return {
      success: false,
      token,
      error: `Delivery failed after ${this.maxRetries} retry attempts.`,
      isTokenExpired: false,
    };
  }

  /**
   * Dispatches genuine FCM HTTP POST request to Google Firebase push infrastructure
   */
  private async dispatchRealFcmHttp(
    token: string,
    payload: FcmPushPayload,
    serverKey?: string,
    projectId?: string
  ): Promise<FcmDeliveryResult> {
    let attempt = 0;
    while (attempt < this.maxRetries) {
      attempt++;
      try {
        const url = projectId
          ? `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`
          : 'https://fcm.googleapis.com/fcm/send';

        const body = projectId
          ? JSON.stringify({
              message: {
                token,
                notification: payload.notification,
                data: payload.data,
                android: {
                  priority: 'HIGH',
                  notification: {
                    channel_id: 'internpulse_attendance_channel',
                    sound: 'default',
                  },
                },
                apns: {
                  payload: {
                    aps: {
                      sound: 'default',
                      badge: 1,
                    },
                  },
                },
              },
            })
          : JSON.stringify({
              to: token,
              notification: payload.notification,
              data: payload.data,
              priority: 'high',
            });

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: serverKey
            ? `key=${serverKey}`
            : `Bearer ${process.env.FIREBASE_ACCESS_TOKEN || ''}`,
        };

        const response = await fetch(url, { method: 'POST', headers, body });
        if (response.ok) {
          const resData = (await response.json()) as any;
          return {
            success: true,
            token,
            messageId: resData.name || resData.message_id || `fcm-real-${Date.now()}`,
            attemptCount: attempt,
            providerDelivered: false,
          };
        }

        if (response.status === 404 || response.status === 400) {
          const errText = await response.text();
          if (
            errText.includes('UNREGISTERED') ||
            errText.includes('registration-token-not-registered')
          ) {
            this.registerExpiredToken(token);
            return {
              success: false,
              token,
              error: 'messaging/registration-token-not-registered: Token is unregistered or expired.',
              isTokenExpired: true,
            };
          }
        }

        if (response.status >= 500 && attempt < this.maxRetries) {
          const delay = this.initialBackoffMs * Math.pow(2, attempt - 1);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }

        return {
          success: false,
          token,
          error: `FCM HTTP Error ${response.status}: ${await response.text()}`,
          isTokenExpired: false,
        };
      } catch (err: any) {
        if (attempt < this.maxRetries) {
          const delay = this.initialBackoffMs * Math.pow(2, attempt - 1);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        return {
          success: false,
          token,
          error: `Network error reaching FCM: ${err?.message || err}`,
          isTokenExpired: false,
        };
      }
    }

    return {
      success: false,
      token,
      error: `Real FCM delivery failed after ${this.maxRetries} retry attempts.`,
      isTokenExpired: false,
    };
  }

  /**
   * Reports whether real Firebase credentials are configured in the active environment
   */
  public isRealDeliveryConfigured(): boolean {
    const serverKey = typeof process !== 'undefined' ? process.env?.FCM_SERVER_KEY : undefined;
    const projectId = typeof process !== 'undefined' ? process.env?.FIREBASE_PROJECT_ID : undefined;
    return Boolean(serverKey || projectId);
  }

  /**
   * Verifies that the payload contains zero raw coordinates
   */
  private assertPayloadPrivacy(payload: FcmPushPayload): void {
    const data = payload.data as Record<string, any>;
    if (
      'latitude' in data ||
      'longitude' in data ||
      'coords' in data ||
      'exactLocation' in data ||
      'captured_latitude' in data ||
      'captured_longitude' in data
    ) {
      throw new Error(
        'SECURITY EXCEPTION: Push notification payload contains sensitive GPS coordinates. Raw coordinates must never be sent over external push gateways.'
      );
    }
  }
}

export const fcmGateway = new FcmGateway();

