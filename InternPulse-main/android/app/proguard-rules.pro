# Flutter Engine & Plugin Keep Rules
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.** { *; }
-keep class io.flutter.plugins.** { *; }
-keep class com.smvec.internpulse.** { *; }

# Keep JNI / Dart FFI bridge classes (used by jni / jni_flutter)
-keep class com.github.dart_lang.jni.** { *; }

# Keep Workmanager & AndroidX WorkManager background workers
-keep class androidx.work.** { *; }
-keep class dev.fluttercommunity.workmanager.** { *; }

# Keep Geolocator & SafeDevice
-keep class com.baseflow.geolocator.** { *; }
-keep class com.xamdesign.safe_device.** { *; }

# Keep Firebase Messaging & Core
-keep class com.google.firebase.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Optional Play Core deferred components referenced by Flutter engine
-dontwarn com.google.android.play.core.**
